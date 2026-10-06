import { compactProfile, type Profile } from '../../shared/config';
import { InventoryFormatError, parseInventory } from '../../shared/inventory/migrate';
import type { AuditScope, Finding } from '../../shared/findings';
import type { Inventory } from '../../shared/inventory/schema';
import type { Locale } from '../../shared/messages';
import { isIgnorable, type Category, type RuleId, type Severity } from '../../shared/rules';
import { bridge, BridgeError } from '../bridge';
import { DEFAULT_LOCALE, hasKey, translate, type Params } from '../i18n';
import { copyText, downloadFile, downloadText, slug } from '../lib/files';
import { reportJson, reportName, reportText, type ReportInput } from '../lib/report';
import { reportPdf } from '../lib/report-pdf';
import { shiftSummary } from '../lib/summary';
import { getState, initialRegistry, setState, updateAudit, updateRegistry, type Tab, type Toast } from './store';

const t = (key: string, params?: Params) => translate(getState().locale, key, params);

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(tone: Toast['tone'], text: string): void {
  clearTimeout(toastTimer);
  setState({ toast: { tone, text } });
  toastTimer = setTimeout(() => setState({ toast: null }), 4000);
}

export function errorText(error: unknown): string {
  if (error instanceof BridgeError || error instanceof InventoryFormatError) {
    const code = error instanceof InventoryFormatError ? `inventory/${error.code}` : error.code;
    const key = `error.${code}`;
    if (hasKey(getState().locale, key)) return t(key, { message: error.message });
  }
  return t('error.unexpected', { message: error instanceof Error ? error.message : String(error) });
}

async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (error) {
    console.error(error);
    showToast('danger', errorText(error));
    return undefined;
  }
}

export function setTab(tab: Tab): void {
  setState({ tab });
}

export async function setLocale(locale: Locale): Promise<void> {
  setState({ locale });
  document.documentElement.lang = locale;
  await attempt(() => bridge.request('prefs/set', { locale }));
}

export async function refreshCatalog(): Promise<void> {
  const catalog = await attempt(() => bridge.request('catalog/list'));
  if (catalog) setState({ catalog });
}

export async function refreshActive(): Promise<void> {
  const active = await attempt(() => bridge.request('system/get-active'));
  if (active !== undefined) setState({ active });
}

export async function refreshProfiles(): Promise<void> {
  const profiles = await attempt(() => bridge.request('profile/get'));
  if (profiles) setState({ profiles });
}

/** Saves this file's rule settings; a finished audit is marked as out of date. */
export async function setDocumentProfile(profile: Profile | null): Promise<void> {
  const profiles = await attempt(() => bridge.request('profile/set', { profile: compactProfile(profile) }));
  if (!profiles) return;
  setState({ profiles });
  updateAudit((a) => ({ stale: a.summary !== null }));
}

export function setRegistryProfile(profile: Profile | null): void {
  updateRegistry({ profile: compactProfile(profile) });
}

export async function loadLibraries(): Promise<void> {
  try {
    setState({ libraries: await bridge.request('library/list') });
  } catch (error) {
    console.error(error);
    setState({ libraries: [] });
  }
}

export async function init(): Promise<void> {
  bridge.on('selection', ({ count, pageName }) => setState({ selection: { count, pageName } }));
  bridge.on('audit/findings', ({ findings }) => updateAudit((a) => ({ findings: a.findings.concat(findings) })));
  bridge.on('audit/notices', ({ notices }) => updateAudit((a) => ({ notices: a.notices.concat(notices) })));
  bridge.on('progress', (event) => {
    const progress = { done: event.done, total: event.total, detail: event.detail };
    if (event.task === 'audit') updateAudit({ progress });
    else if (event.task === 'registry') updateRegistry({ progress });
    else setState((s) => ({ libraryImport: s.libraryImport && { ...s.libraryImport, progress } }));
  });

  const fallback = <T,>(promise: Promise<T>, value: T) =>
    promise.catch((error: unknown) => {
      console.error(error);
      return value;
    });
  const [env, prefs, active, catalog, profiles] = await Promise.all([
    bridge.request('env/get'),
    fallback(bridge.request('prefs/get'), { locale: null }),
    fallback(bridge.request('system/get-active'), null),
    fallback(bridge.request('catalog/list'), []),
    fallback(bridge.request('profile/get'), null),
  ]);
  const locale = prefs.locale ?? DEFAULT_LOCALE;
  document.documentElement.lang = locale;
  setState({
    ready: true,
    env,
    locale,
    active,
    catalog,
    profiles,
    selection: { count: env.selectionCount, pageName: env.currentPageName },
    tab: active ? 'audit' : 'systems',
    audit: { ...getState().audit, scope: env.readOnly || env.selectionCount > 0 ? 'selection' : 'page' },
  });
  void loadLibraries();
}

// Systems

export async function activateSystem(id: string | null): Promise<void> {
  const active = await attempt(() => bridge.request('system/set-active', { id }));
  if (active !== undefined) {
    setState({ active });
    updateAudit({ status: 'idle', findings: [], notices: [], summary: null, progress: null, stale: false });
    // The system's profile comes with it.
    await refreshProfiles();
  }
}

export async function setReferenceMode(collectionKey: string, modeId: string | null): Promise<void> {
  const active = await attempt(() => bridge.request('system/set-reference-mode', { collectionKey, modeId }));
  if (active !== undefined) setState({ active });
}

export async function deleteSystem(id: string): Promise<void> {
  await attempt(() => bridge.request('catalog/delete', { id }));
  await refreshCatalog();
}

function exportName(inv: Inventory): string {
  return `${slug(inv.name)}-rev${inv.revision}.abide.json`;
}

export async function exportSystem(id: string): Promise<void> {
  const inv = await attempt(() => bridge.request('catalog/get', { id }));
  if (inv) downloadText(exportName(inv), JSON.stringify(inv, null, 2));
}

export async function copySystem(id: string): Promise<void> {
  const inv = await attempt(() => bridge.request('catalog/get', { id }));
  if (inv && (await copyText(JSON.stringify(inv)))) showToast('success', t('systems.catalog.copied'));
}

export async function importSystemFile(file: File): Promise<void> {
  let inventory: Inventory;
  try {
    const text = await file.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      showToast('danger', t('error.not-json'));
      return;
    }
    inventory = parseInventory(json);
  } catch (error) {
    showToast('danger', errorText(error));
    return;
  }
  const saved = await attempt(() => bridge.request('catalog/save', { inventory }));
  if (!saved) return;
  await refreshCatalog();
  showToast('success', t('systems.import.done', { name: saved.name }));
}

export async function importFromLibrary(libraryName: string, collectionKeys: string[]): Promise<void> {
  setState({ libraryImport: { libraryName, progress: null } });
  try {
    const inventory = await attempt(() => bridge.request('library/import', { libraryName, collectionKeys }));
    if (!inventory) return;
    const saved = await attempt(() => bridge.request('catalog/save', { inventory }));
    if (!saved) return;
    await refreshCatalog();
    showToast('success', t('systems.libraries.created', { name: saved.name, count: saved.counts.variables }));
  } finally {
    setState({ libraryImport: null });
  }
}

// Registry

export async function scanRegistry(): Promise<void> {
  updateRegistry({ ...initialRegistry, status: 'scanning' });
  const result = await attempt(() => bridge.request('registry/scan'));
  if (!result) {
    updateRegistry({ status: 'idle', progress: null });
    return;
  }
  updateRegistry({
    status: 'ready',
    progress: null,
    result,
    name: result.draft.name,
    versionLabel: result.draft.versionLabel ?? '',
    includeUnpublished: result.draft.includesUnpublished,
    layers: Object.fromEntries(result.draft.collections.map((c) => [c.key, c.layer])),
    logosExcluded: Object.fromEntries(
      result.draft.components.filter((c) => c.brand).map((c) => [c.setKey ?? c.key, Boolean(c.brand!.excluded)]),
    ),
    profile: result.draft.profile ?? null,
  });
}

/** Draft plus the user's edits (name, label, layer corrections, logos marked as not logos, rule settings). */
export function registryInventory(): Inventory | null {
  const r = getState().registry;
  if (!r.result) return null;
  const draft = r.result.draft;
  return {
    ...draft,
    name: r.name.trim() || draft.name,
    versionLabel: r.versionLabel.trim() || undefined,
    includesUnpublished: r.includeUnpublished,
    collections: draft.collections.map((c) => {
      const layer = r.layers[c.key] ?? c.layer;
      return layer === c.layer ? c : { ...c, layer, layerSource: 'user' as const };
    }),
    components: draft.components.map((c) => {
      if (!c.brand) return c;
      const { excluded: _, ...shape } = c.brand;
      return { ...c, brand: r.logosExcluded[c.setKey ?? c.key] ? { ...shape, excluded: true } : shape };
    }),
    profile: r.profile ?? undefined,
  };
}

export async function saveRegistry(): Promise<void> {
  const inventory = registryInventory();
  if (!inventory) return;
  updateRegistry({ status: 'saving' });
  const saved = await attempt(() => bridge.request('catalog/save', { inventory }));
  updateRegistry({ status: 'ready', savedId: saved?.id ?? null });
  if (saved) {
    showToast('success', t('registry.saved'));
    await refreshCatalog();
  }
}

export function exportRegistry(): void {
  const inventory = registryInventory();
  if (inventory) downloadText(exportName(inventory), JSON.stringify(inventory, null, 2));
}

// Audit

export async function startAudit(scope: AuditScope): Promise<void> {
  updateAudit({ status: 'running', scope, findings: [], notices: [], summary: null, progress: { done: 0, total: 1000 }, fixed: 0, stale: false });
  try {
    const summary = await bridge.request('audit/start', { scope });
    updateAudit({ status: 'done', summary, progress: null });
  } catch (error) {
    updateAudit({ status: 'error', progress: null });
    showToast('danger', errorText(error));
  }
}

export async function cancelAudit(): Promise<void> {
  await attempt(() => bridge.request('audit/cancel'));
}

export function setAuditScope(scope: AuditScope): void {
  updateAudit({ scope });
}

export async function focusNode(nodeId: string): Promise<void> {
  await attempt(() => bridge.request('node/focus', { nodeId }));
}

/**
 * Binds the suggested variable/style of each finding (or the option chosen for it)
 * and drops the fixed findings from the list. One undo step per call.
 */
export async function applyFixes(findings: Finding[], choices: Record<string, string> = {}): Promise<void> {
  const items = findings.flatMap((f) => {
    const s = f.suggestion;
    if (!s || s.target.kind === 'component') return [];
    const kind = s.target.kind;
    const key = choices[f.id] ?? s.target.key;
    return [{ findingId: f.id, nodeId: f.node.id, property: f.property, target: { kind, key } }];
  });
  if (items.length === 0) return;
  updateAudit({ applying: true });
  try {
    const result = await bridge.request('fix/apply', { items });
    const applied = new Set(result.applied);
    updateAudit((a) => ({
      findings: a.findings.filter((f) => !applied.has(f.id)),
      fixed: a.fixed + applied.size,
      summary: a.summary && shiftSummary(a.summary, findings.filter((f) => applied.has(f.id) && !f.ignored), -1),
    }));
    if (result.failed.length > 0) {
      const code = result.failed[0]!.code;
      const reason = hasKey(getState().locale, `error.${code}`) ? t(`error.${code}`) : code;
      showToast('danger', t('fix.failed', { count: result.failed.length, reason }));
    } else {
      showToast('success', t('fix.applied', { count: applied.size }));
    }
  } catch (error) {
    showToast('danger', errorText(error));
  } finally {
    updateAudit({ applying: false });
  }
}

/** Ignores (or restores) findings for their layer and rule, in this file. Only warnings and IGNORABLE_ERRORS. */
export async function setIgnored(findings: Finding[], ignored: boolean): Promise<void> {
  const targets = findings.filter((f) => isIgnorable(f.ruleId, f.severity) && Boolean(f.ignored) !== ignored);
  if (targets.length === 0) return;
  updateAudit({ applying: true });
  try {
    await bridge.request('ignore/set', {
      items: targets.map((f) => ({ nodeId: f.node.id, ruleId: f.ruleId })),
      ignored,
    });
    // The setting is per layer and rule: every finding of that pair changes.
    const pairs = new Set(targets.map((f) => `${f.node.id}|${f.ruleId}`));
    updateAudit((a) => {
      const changed = a.findings.filter(
        (f) => isIgnorable(f.ruleId, f.severity) && pairs.has(`${f.node.id}|${f.ruleId}`) && Boolean(f.ignored) !== ignored,
      );
      const ids = new Set(changed.map((f) => f.id));
      return {
        findings: a.findings.map((f) => (ids.has(f.id) ? { ...f, ignored: ignored || undefined } : f)),
        summary: a.summary && shiftSummary(a.summary, changed, ignored ? -1 : 1, ignored ? changed.length : -changed.length),
      };
    });
    showToast('success', t(ignored ? 'ignore.done' : 'ignore.undone', { count: targets.length }));
  } catch (error) {
    showToast('danger', errorText(error));
  } finally {
    updateAudit({ applying: false });
  }
}

function reportInput(): ReportInput | null {
  const { audit, env, active, selection } = getState();
  if (!audit.summary) return null;
  return {
    generatedAt: new Date(),
    fileName: env?.fileName ?? '',
    scope: audit.scope,
    pageName: selection.pageName,
    system: active ? { name: active.summary.name, revision: active.summary.revision, versionLabel: active.summary.versionLabel } : null,
    summary: audit.summary,
    notices: audit.notices,
    findings: audit.findings,
  };
}

/** Downloads the last audit as PDF or plain text (for people) or JSON (for tools). */
export function exportReport(format: 'pdf' | 'json' | 'text'): void {
  const input = reportInput();
  if (!input) return;
  const name = reportName(input, slug);
  const locale = getState().locale;
  try {
    if (format === 'pdf') downloadFile(`${name}.pdf`, reportPdf(input, t, locale) as Uint8Array<ArrayBuffer>, 'application/pdf');
    else if (format === 'json') downloadText(`${name}.json`, reportJson(input, t));
    else downloadText(`${name}.txt`, reportText(input, t, locale), 'text/plain;charset=utf-8');
  } catch (error) {
    console.error(error);
    showToast('danger', errorText(error));
  }
}

export async function copyReport(): Promise<void> {
  const input = reportInput();
  if (input && (await copyText(reportText(input, t, getState().locale)))) showToast('success', t('report.copied'));
}

export function toggleShowIgnored(): void {
  updateAudit((a) => ({ showIgnored: !a.showIgnored }));
}

export function setSeverityFilter(severityFilter: Severity | 'all'): void {
  updateAudit({ severityFilter });
}

/** Shows only one category; picking it again shows all. */
export function toggleCategoryFilter(category: Category): void {
  updateAudit((a) => ({ categoryFilter: a.categoryFilter === category ? null : category }));
}

export function clearFilters(): void {
  updateAudit({ severityFilter: 'all', categoryFilter: null });
}

export function toggleGroup(ruleId: RuleId): void {
  updateAudit((a) => ({ collapsed: a.collapsed.includes(ruleId) ? a.collapsed.filter((r) => r !== ruleId) : [...a.collapsed, ruleId] }));
}

/** Folds the given groups, or unfolds everything when passed an empty list. */
export function setCollapsed(collapsed: RuleId[]): void {
  updateAudit({ collapsed });
}

/** Swaps a layer's findings (for one rule, or all) with re-checked ones, keeping list order and the summary in sync. */
function replaceRuleFindings(nodeId: string, ruleId: Finding['ruleId'] | null, fresh: Finding[]): void {
  const matches = (f: Finding) => f.node.id === nodeId && (ruleId === null || f.ruleId === ruleId);
  updateAudit((a) => {
    const old = a.findings.filter(matches);
    const at = a.findings.findIndex(matches);
    const rest = a.findings.filter((f) => !matches(f));
    const findings = at < 0 ? [...rest, ...fresh] : [...rest.slice(0, at), ...fresh, ...rest.slice(at)];
    let summary = a.summary;
    if (summary) {
      summary = shiftSummary(summary, old.filter((f) => !f.ignored), -1);
      summary = shiftSummary(summary, fresh.filter((f) => !f.ignored), 1);
    }
    return { findings, summary };
  });
}

function componentLabel(finding: Finding): string {
  return finding.current.kind === 'component' || finding.current.kind === 'text'
    ? finding.current.kind === 'component'
      ? finding.current.name
      : finding.current.value
    : finding.node.name;
}

/** Drops every finding of a layer that no longer exists (replaced by an instance). */
function dropNode(nodeId: string): void {
  updateAudit((a) => {
    const gone = a.findings.filter((f) => f.node.id === nodeId);
    return {
      findings: a.findings.filter((f) => f.node.id !== nodeId),
      fixed: a.fixed + 1,
      summary: a.summary && shiftSummary(a.summary, gone.filter((f) => !f.ignored), -1),
    };
  });
}

/** Replaces a logo copy (or a non-system logo) with the chosen library logo, fitted in the same box. */
export async function replaceLogo(finding: Finding, componentKey: string): Promise<void> {
  const option = finding.suggestion?.options?.find((o) => o.key === componentKey) ?? finding.suggestion?.target;
  updateAudit({ applying: true });
  try {
    await bridge.request('brand/replace', { nodeId: finding.node.id, componentKey });
    dropNode(finding.node.id);
    showToast('success', t('brand.replaced', { name: option?.name ?? '' }));
  } catch (error) {
    showToast('danger', errorText(error));
  } finally {
    updateAudit({ applying: false });
  }
}

/** Replaces a detached layer by a new instance of the variant it came from (one undo step). */
export async function replaceDetached(finding: Finding): Promise<void> {
  updateAudit({ applying: true });
  try {
    const { texts } = await bridge.request('detached/replace', { nodeId: finding.node.id });
    dropNode(finding.node.id);
    showToast('success', t('detached.replaced', { name: componentLabel(finding), count: texts }));
  } catch (error) {
    showToast('danger', errorText(error));
  } finally {
    updateAudit({ applying: false });
  }
}

/** Keeps the detached layer on purpose and records (and annotates) the request for the missing instance. */
export async function requestInstance(finding: Finding, note: string): Promise<void> {
  updateAudit({ applying: true });
  try {
    const annotation = t('detached.annotation', { component: componentLabel(finding), note: note.trim() || t('detached.noNote') });
    const result = await bridge.request('detached/request', { nodeId: finding.node.id, note, annotation });
    replaceRuleFindings(finding.node.id, 'component/detached', result.findings);
    showToast('success', t(result.annotated ? 'detached.requested' : 'detached.requestedNoAnnotation'));
  } catch (error) {
    showToast('danger', errorText(error));
  } finally {
    updateAudit({ applying: false });
  }
}

export async function cancelInstanceRequest(finding: Finding): Promise<void> {
  updateAudit({ applying: true });
  try {
    const result = await bridge.request('detached/cancel-request', { nodeId: finding.node.id });
    replaceRuleFindings(finding.node.id, 'component/detached', result.findings);
    showToast('success', t('detached.requestRemoved'));
  } catch (error) {
    showToast('danger', errorText(error));
  } finally {
    updateAudit({ applying: false });
  }
}

/** Restores the modified property groups of a component layer to the component's values (one undo step). */
export async function resetOverride(finding: Finding): Promise<void> {
  updateAudit({ applying: true });
  try {
    const result = await bridge.request('override/reset', { nodeId: finding.node.id, groups: finding.property.groups ?? [] });
    replaceRuleFindings(finding.node.id, null, result.findings);
    updateAudit((a) => ({ fixed: a.fixed + 1 }));
    showToast('success', t('override.resetDone'));
  } catch (error) {
    showToast('danger', errorText(error));
  } finally {
    updateAudit({ applying: false });
  }
}
