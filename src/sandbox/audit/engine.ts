import { buildInventoryIndex, type InventoryIndex } from '../../core/inventory-index';
import { VISUAL_OVERRIDE_FIELDS } from '../../core/overrides';
import { complianceScore } from '../../core/score';
import { findingSeverity, resolveProfile, type AuditSettings, type EffectiveProfile } from '../../shared/config';
import type { AuditNotice, AuditScope, AuditSummary, Finding, NodeRef } from '../../shared/findings';
import type { Inventory } from '../../shared/inventory/schema';
import type { LibraryStatus } from '../../shared/messages';
import { isIgnorable, type RuleId } from '../../shared/rules';
import { emit, progressReporter } from '../bridge';
import { AbideError } from '../errors';
import { Slicer } from '../scheduler';
import { readIgnores, type Ignores } from '../storage/ignores';
import { readDocumentProfile } from '../storage/profile';
import { differs, referenceNode } from './reference';
import { AuditResolver } from './resolver';
import { ALL_RULES } from './rules';
import type { Rule, RuleContext } from './rules/types';

/** Beyond this, findings are counted but not sent to the UI. */
const MAX_FINDINGS = 20_000;

interface OverrideEntry {
  fields: Set<string>;
  /** Instance whose override list holds the entry (the outermost one). */
  owner: InstanceNode;
}

type Overrides = Map<string, OverrideEntry>;

interface Frame {
  node: SceneNode;
  /** Overrides by node id, merged from every enclosing instance; null outside instances. */
  overrides: Overrides | null;
  /** Nearest enclosing instance, null outside instances. */
  instance: InstanceNode | null;
}

/** Everything shared by the checks of one audit (or one re-check). */
interface Session {
  index: InventoryIndex | null;
  profile: EffectiveProfile;
  rules: Rule[];
  skipped: RuleId[];
  disabled: RuleId[];
  resolver: AuditResolver;
  memo: Map<string, unknown>;
  settings: AuditSettings;
  libraries: Map<string, string> | null;
  ignores: Ignores;
}

export interface AuditOptions {
  scope: AuditScope;
  inventory: Inventory | null;
  libraryStatus: LibraryStatus | null;
  referenceModes: Record<string, string>;
  skipHidden?: boolean;
}

let running: { cancelled: boolean } | null = null;

export function cancelAudit(): void {
  if (running) running.cancelled = true;
}

function mergeOverrides(parent: Overrides | null, instance: InstanceNode): Overrides {
  const merged: Overrides = new Map(parent ?? []);
  for (const { id, overriddenFields } of instance.overrides) {
    const previous = merged.get(id);
    const fields = new Set(previous?.fields ?? []);
    for (const f of overriddenFields) fields.add(f);
    merged.set(id, { fields, owner: previous?.owner ?? instance });
  }
  return merged;
}

/**
 * Overridden fields whose value really differs from the component. Figma can keep a
 * field marked as overridden after it is set back to the component's value (e.g.
 * after a reset), which must not be reported.
 */
async function effectiveOverrides(node: SceneNode, entry: OverrideEntry, resolver: AuditResolver): Promise<Set<string>> {
  if (![...entry.fields].some((f) => VISUAL_OVERRIDE_FIELDS.has(f))) return entry.fields;
  const ref = await referenceNode(node, entry.owner, resolver);
  if (!ref) return entry.fields;
  return new Set([...entry.fields].filter((f) => !VISUAL_OVERRIDE_FIELDS.has(f) || differs(node, ref, f)));
}

/** Instance context for a node selected inside one or more instances. */
function ancestorContext(node: SceneNode): Frame {
  const instances: InstanceNode[] = [];
  for (let p = node.parent; p && p.type !== 'PAGE'; p = p.parent) {
    if (p.type === 'INSTANCE') instances.unshift(p);
  }
  return {
    node,
    overrides: instances.reduce<Overrides | null>((acc, inst) => mergeOverrides(acc, inst), null),
    instance: instances[instances.length - 1] ?? null,
  };
}

function pageOf(node: BaseNode): PageNode | null {
  let p: BaseNode | null = node;
  while (p && p.type !== 'PAGE') p = p.parent;
  return p as PageNode | null;
}

function rulesFor(
  index: InventoryIndex | null,
  profile: EffectiveProfile,
  only?: RuleId[],
): { run: Rule[]; skipped: RuleId[]; disabled: RuleId[] } {
  const run: Rule[] = [];
  const skipped: RuleId[] = [];
  const disabled: RuleId[] = [];
  for (const rule of ALL_RULES) {
    if (only && !only.includes(rule.meta.id)) continue;
    if (!profile.rules[rule.meta.id].enabled) {
      disabled.push(rule.meta.id);
      continue;
    }
    const ok = rule.meta.needs.every((need) => {
      if (!index) return false;
      if (need === 'layers') return index.hasLayers;
      return index.inventory.coverage[need];
    });
    if (ok) run.push(rule);
    else skipped.push(rule.meta.id);
  }
  return { run, skipped, disabled };
}

async function enabledLibraries(): Promise<Map<string, string> | null> {
  try {
    const collections = await figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync();
    return new Map(collections.map((c) => [c.key, c.libraryName]));
  } catch {
    return null;
  }
}

async function createSession(inventory: Inventory | null, referenceModes: Record<string, string>, only?: RuleId[]): Promise<Session> {
  const index = inventory ? buildInventoryIndex(inventory) : null;
  const profile = resolveProfile(inventory?.profile, readDocumentProfile());
  const { run, skipped, disabled } = rulesFor(index, profile, only);
  return {
    index,
    profile,
    rules: run,
    skipped,
    disabled,
    resolver: new AuditResolver(),
    memo: new Map(),
    settings: { thresholds: profile.thresholds, referenceModes },
    libraries: await enabledLibraries(),
    ignores: readIgnores(),
  };
}

/** Progress in thousandths: pages (units) split evenly, each split by its top-level roots. */
function permille(unit: number, rootsDone: number, rootsTotal: number, units: number): number {
  return Math.round(((unit + rootsDone / Math.max(rootsTotal, 1)) / units) * 1000);
}

function propertyKey(f: Pick<Finding, 'property'>): string {
  const p = f.property;
  return [p.field, p.index ?? '', p.stop ?? '', p.range?.join('-') ?? ''].join(':');
}

interface NodeResult {
  findings: Finding[];
  checked: { rule: Rule; count: number }[];
  /** Instance context for the node's children. */
  childFrame: Omit<Frame, 'node'>;
}

/** Runs every rule of the session on one node. */
async function checkNode(session: Session, frame: Frame, page: PageNode): Promise<NodeResult> {
  const node = frame.node;
  const nested = frame.instance !== null;
  let overrides = frame.overrides;
  let instance = frame.instance;
  if (node.type === 'INSTANCE') {
    overrides = mergeOverrides(overrides, node);
    instance = node;
  }
  const entry = overrides?.get(node.id);
  const ctx: RuleContext = {
    index: session.index,
    resolver: session.resolver,
    overridden: overrides ? (entry ? await effectiveOverrides(node, entry, session.resolver) : new Set()) : null,
    instance,
    nested,
    settings: session.settings,
    memo: session.memo,
    nodeCache: new Map(),
    libraries: session.libraries ?? new Map(),
  };

  const nodeRef: NodeRef = { id: node.id, name: node.name, type: node.type, pageId: page.id, pageName: page.name };
  const findings: Finding[] = [];
  const checked: NodeResult['checked'] = [];
  for (const rule of session.rules) {
    const out = await rule.check(node, ctx);
    if (out.checked > 0) checked.push({ rule, count: out.checked });
    for (const draft of out.findings) {
      const severity = findingSeverity(rule.meta.id, session.profile.rules[rule.meta.id], draft.severity);
      // Only warnings (and a few deliberate exceptions, see IGNORABLE_ERRORS) can be ignored.
      const ignored = isIgnorable(rule.meta.id, severity) && (session.ignores.get(node.id)?.has(rule.meta.id) ?? false);
      findings.push({
        id: `${rule.meta.id}|${node.id}|${propertyKey(draft)}`,
        ruleId: rule.meta.id,
        category: rule.meta.category,
        severity,
        node: nodeRef,
        property: draft.property,
        current: draft.current,
        suggestion: draft.suggestion,
        message: draft.message,
        ignored: ignored || undefined,
        request: draft.request,
      });
    }
  }
  return { findings, checked, childFrame: { overrides, instance } };
}

function count(summary: AuditSummary, finding: Finding): void {
  if (finding.ignored) {
    summary.ignored += 1;
    return;
  }
  const key = finding.severity === 'error' ? 'errors' : 'warnings';
  summary[key] += 1;
  (summary.byRule[finding.ruleId] ??= { errors: 0, warnings: 0 })[key] += 1;
  (summary.byCategory[finding.category] ??= { errors: 0, warnings: 0 })[key] += 1;
}

/** Re-runs some rules on a single layer (after an action changed it), with its real instance context. */
export async function auditNode(
  nodeId: string,
  ruleIds: RuleId[],
  inventory: Inventory | null,
  referenceModes: Record<string, string>,
): Promise<Finding[]> {
  const node = await figma.getNodeByIdAsync(nodeId);
  const page = node ? pageOf(node) : null;
  if (!node || !page || node.type === 'PAGE' || node.type === 'DOCUMENT') return [];
  const session = await createSession(inventory, referenceModes, ruleIds);
  return (await checkNode(session, ancestorContext(node as SceneNode), page)).findings;
}

export async function runAudit(opts: AuditOptions): Promise<AuditSummary> {
  if (running) throw new AbideError('audit/busy');
  const run = { cancelled: false };
  running = run;
  try {
    return await audit(opts, run);
  } finally {
    running = null;
  }
}

async function audit(opts: AuditOptions, run: { cancelled: boolean }): Promise<AuditSummary> {
  const started = Date.now();
  const session = await createSession(opts.inventory, opts.referenceModes);
  const { index } = session;
  const skipHidden = opts.skipHidden ?? true;
  const progress = progressReporter('audit');
  const slicer = new Slicer();

  const notices: AuditNotice[] = [];
  if (!index) notices.push({ code: 'no-inventory', level: 'warning' });
  else {
    const missing = (['variables', 'styles', 'components'] as const).filter((k) => !index.inventory.coverage[k]);
    if (missing.length > 0) {
      notices.push({ code: 'inventory-partial', level: 'info', params: { missing: `t:${missing.map((m) => `coverage.${m}`).join(',')}` } });
    }
    if (opts.libraryStatus === 'not-enabled') notices.push({ code: 'library-not-enabled', level: 'warning' });
    if (index.inventory.coverage.styles && !index.inventory.styles.some((s) => s.type === 'EFFECT')) {
      notices.push({ code: 'no-effect-styles', level: 'info' });
    }
  }
  if (!session.libraries) notices.push({ code: 'libraries-unavailable', level: 'info' });
  if (session.skipped.length > 0) {
    notices.push({ code: 'rules-skipped', level: 'info', params: { rules: `t:${session.skipped.map((r) => `rule.${r}`).join(',')}` } });
  }
  if (session.disabled.length > 0) {
    notices.push({ code: 'rules-disabled', level: 'info', params: { rules: `t:${session.disabled.map((r) => `rule.${r}`).join(',')}` } });
  }

  const summary: AuditSummary = {
    scope: opts.scope,
    checked: 0,
    checkedByRule: {},
    errors: 0,
    warnings: 0,
    ignored: 0,
    score: null,
    byRule: {},
    byCategory: {},
    nodesVisited: 0,
    pagesVisited: 0,
    durationMs: 0,
    cancelled: false,
    rulesRun: session.rules.map((r) => r.meta.id),
    rulesSkipped: session.skipped,
    rulesDisabled: session.disabled,
  };

  // Units of work: [page, roots] pairs. Pages other than the current one load lazily.
  let units: { page: PageNode; roots: () => Promise<Frame[]> }[];
  if (opts.scope === 'selection') {
    const selection = figma.currentPage.selection;
    if (selection.length === 0) notices.push({ code: 'empty-selection', level: 'warning' });
    units = [{ page: figma.currentPage, roots: async () => selection.map(ancestorContext) }];
  } else {
    const pages = opts.scope === 'page' ? [figma.currentPage] : [...figma.root.children];
    units = pages.map((page) => ({
      page,
      roots: async () => {
        await page.loadAsync();
        return page.children.map((node) => ({ node, overrides: null, instance: null }));
      },
    }));
  }
  emit({ type: 'audit/notices', notices });

  let sent = 0;
  let batch: Finding[] = [];
  const flush = () => {
    if (batch.length === 0) return;
    emit({ type: 'audit/findings', findings: batch });
    batch = [];
  };

  for (let u = 0; u < units.length && !run.cancelled; u++) {
    const { page } = units[u]!;
    const roots = await units[u]!.roots();
    summary.pagesVisited += 1;

    for (let r = 0; r < roots.length && !run.cancelled; r++) {
      const stack: Frame[] = [roots[r]!];
      while (stack.length > 0) {
        const frame = stack.pop()!;
        const node = frame.node;
        if (skipHidden && !node.visible) continue;
        summary.nodesVisited += 1;

        const result = await checkNode(session, frame, page);
        for (const { rule, count: n } of result.checked) {
          summary.checked += n;
          summary.checkedByRule[rule.meta.id] = (summary.checkedByRule[rule.meta.id] ?? 0) + n;
        }
        for (const finding of result.findings) {
          count(summary, finding);
          if (sent >= MAX_FINDINGS) continue;
          sent += 1;
          batch.push(finding);
        }

        if ('children' in node) {
          for (let i = node.children.length - 1; i >= 0; i--) stack.push({ node: node.children[i]!, ...result.childFrame });
        }

        if (await slicer.maybeYield()) {
          flush();
          progress(permille(u, r, roots.length, units.length), 1000, String(summary.nodesVisited));
          if (run.cancelled) break;
        }
      }
      progress(permille(u, r + 1, roots.length, units.length), 1000, String(summary.nodesVisited));
    }
  }

  flush();
  if (sent < summary.errors + summary.warnings + summary.ignored) {
    emit({ type: 'audit/notices', notices: [{ code: 'findings-capped', level: 'warning', params: { max: MAX_FINDINGS } }] });
  }
  progress(1000, 1000, String(summary.nodesVisited), true);
  summary.cancelled = run.cancelled;
  summary.score = complianceScore(summary.checked, summary.errors, summary.warnings);
  summary.durationMs = Date.now() - started;
  return summary;
}
