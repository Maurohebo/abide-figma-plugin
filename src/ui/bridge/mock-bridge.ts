import { complianceScore } from '../../core/score';
import { compactProfile, findingSeverity, resolveProfile, type Profile } from '../../shared/config';
import { RULE_IDS } from '../../shared/rules';
import type { AuditSummary, CountBySeverity, Finding } from '../../shared/findings';
import { summarizeInventory, type Inventory } from '../../shared/inventory/schema';
import type {
  ActiveSystem,
  Prefs,
  RequestPayload,
  RequestResult,
  RequestType,
  SandboxEvent,
  SandboxEventBody,
} from '../../shared/messages';
import { DEMO_LIBRARIES, demoFindings, demoInventory, demoScan } from './fixtures';
import { BridgeError, EventHub, type Bridge, type RequestArgs } from './types';

// In-browser stand-in for the sandbox: same requests and events, fake data.
// Query params: ?dev (Dev Mode, read-only), ?empty (empty catalog), ?theme=dark, ?findings=N.

const params = new URLSearchParams(location.search);

function count<K extends string>(findings: Finding[], key: (f: Finding) => K): Partial<Record<K, CountBySeverity>> {
  const out: Partial<Record<K, CountBySeverity>> = {};
  for (const f of findings) {
    const c = (out[key(f)] ??= { errors: 0, warnings: 0 });
    if (f.severity === 'error') c.errors += 1;
    else c.warnings += 1;
  }
  return out;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createMockBridge(): Bridge {
  const hub = new EventHub();
  const emit = (event: SandboxEventBody) => hub.dispatch({ kind: 'event', ...event } as SandboxEvent);
  const catalog = new Map<string, Inventory>();
  if (!params.has('empty')) catalog.set('demo-ds', demoInventory());
  let active: Inventory | null = params.has('empty') ? null : demoInventory();
  let prefs: Prefs = { locale: null };
  let cancelled = false;
  const readOnly = params.has('dev');

  let referenceModes: Record<string, string> = {};
  let documentProfile: Profile | null = null;
  let lastFindings: Finding[] = [];
  const describe = (inv: Inventory | null): ActiveSystem | null =>
    inv
      ? {
          summary: summarizeInventory(inv),
          multiModeCollections: inv.collections
            .filter((c) => c.modes.length > 1)
            .map((c) => ({ key: c.key, name: c.name, modes: c.modes, defaultModeId: c.defaultModeId })),
          referenceModes,
          storedIn: readOnly ? 'session' : 'document',
          libraryStatus: 'enabled',
        }
      : null;

  async function progress(task: 'registry' | 'library-import', steps: number) {
    for (let i = 0; i <= steps; i++) {
      emit({ type: 'progress', task, done: i, total: steps, detail: task === 'registry' ? 'variables' : 'import' });
      await sleep(80);
    }
  }

  const handlers: { [T in RequestType]: (payload: RequestPayload<T>) => Promise<RequestResult<T>> } = {
    'env/get': async () => ({
      editorType: readOnly ? 'dev' : 'figma',
      mode: readOnly ? 'inspect' : 'default',
      readOnly,
      fileName: 'Mock file',
      currentPageName: 'Checkout',
      selectionCount: 3,
      local: { variableCollections: 2, variables: 17, styles: 3 },
    }),
    'prefs/get': async () => prefs,
    'prefs/set': async (patch) => (prefs = { ...prefs, ...patch }),
    'registry/scan': async () => {
      await progress('registry', 10);
      return demoScan();
    },
    'catalog/list': async () => [...catalog.values()].map(summarizeInventory),
    'catalog/get': async ({ id }) => {
      const inv = catalog.get(id);
      if (!inv) throw new BridgeError('catalog/not-found', id);
      return inv;
    },
    'catalog/save': async ({ inventory }) => {
      catalog.set(inventory.id, inventory);
      return summarizeInventory(inventory);
    },
    'catalog/delete': async ({ id }) => {
      catalog.delete(id);
    },
    'library/list': async () => DEMO_LIBRARIES,
    'library/import': async ({ libraryName }) => {
      if (readOnly) throw new BridgeError('library/read-only', 'Dev Mode');
      await progress('library-import', 12);
      return demoInventory({
        id: `lib-${libraryName}`,
        name: libraryName,
        origin: 'library-import',
        coverage: { variables: true, styles: false, components: false },
        styles: [],
        components: [],
        source: { fileName: libraryName, libraryName, signature: libraryName, pluginVersion: '0.1.0' },
      });
    },
    'system/get-active': async () => describe(active),
    'system/set-active': async ({ id }) => {
      active = id ? (catalog.get(id) ?? null) : null;
      return describe(active);
    },
    'system/set-reference-mode': async ({ collectionKey, modeId }) => {
      referenceModes = { ...referenceModes };
      if (modeId) referenceModes[collectionKey] = modeId;
      else delete referenceModes[collectionKey];
      return describe(active);
    },
    'profile/get': async () => ({ system: active?.profile ?? null, document: documentProfile }),
    'profile/set': async ({ profile }) => {
      if (readOnly) throw new BridgeError('profile/read-only', 'Dev Mode');
      documentProfile = compactProfile(profile);
      return { system: active?.profile ?? null, document: documentProfile };
    },
    'audit/start': async ({ scope }) => {
      cancelled = false;
      const started = Date.now();
      const total = Number(params.get('findings') ?? 640);
      const profile = resolveProfile(active?.profile, documentProfile);
      const disabled = RULE_IDS.filter((id) => !profile.rules[id].enabled);
      emit({
        type: 'audit/notices',
        notices: [
          ...(active
            ? [{ code: 'rules-skipped' as const, level: 'info' as const, params: { rules: 't:rule.effects/raw,rule.tokens/primitive-direct' } }]
            : [{ code: 'no-inventory' as const, level: 'warning' as const }]),
          ...(disabled.length > 0
            ? [{ code: 'rules-disabled' as const, level: 'info' as const, params: { rules: `t:${disabled.map((r) => `rule.${r}`).join(',')}` } }]
            : []),
        ],
      });
      const findings = demoFindings(total)
        .filter((f) => profile.rules[f.ruleId].enabled)
        .map((f) => ({ ...f, severity: findingSeverity(f.ruleId, profile.rules[f.ruleId], f.severity) }));
      lastFindings = findings;
      const batches = 20;
      let sent = 0;
      for (let b = 0; b < batches && !cancelled; b++) {
        await sleep(60);
        const slice = findings.slice(Math.floor((b * findings.length) / batches), Math.floor(((b + 1) * findings.length) / batches));
        sent += slice.length;
        emit({ type: 'audit/findings', findings: slice });
        emit({ type: 'progress', task: 'audit', done: Math.round(((b + 1) / batches) * 1000), total: 1000, detail: String((b + 1) * 150) });
      }
      const checked = sent * 3;
      const sample = findings.slice(0, sent);
      const errors = sample.filter((f) => f.severity === 'error').length;
      const summary: AuditSummary = {
        scope,
        checked,
        errors,
        warnings: sent - errors,
        ignored: 0,
        checkedByRule: Object.fromEntries([...new Set(sample.map((f) => f.ruleId))].map((r) => [r, 24])),
        score: complianceScore(checked, errors, sent - errors),
        byRule: count(sample, (f) => f.ruleId),
        byCategory: count(sample, (f) => f.category),
        nodesVisited: sent * 4,
        pagesVisited: scope === 'document' ? 3 : 1,
        durationMs: Date.now() - started,
        cancelled,
        rulesRun: [...new Set(sample.map((f) => f.ruleId))],
        rulesSkipped: [],
        rulesDisabled: disabled,
      };
      return summary;
    },
    'audit/cancel': async () => {
      cancelled = true;
    },
    'fix/apply': async ({ items }) => {
      if (readOnly) throw new BridgeError('fix/read-only', 'Dev Mode');
      await sleep(150);
      return { applied: items.map((i) => i.findingId), failed: [] };
    },
    'detached/replace': async () => {
      if (readOnly) throw new BridgeError('fix/read-only', 'Dev Mode');
      await sleep(200);
      return { instanceId: 'new-instance', texts: 1 };
    },
    'detached/request': async ({ nodeId, note }) => {
      await sleep(150);
      const base = lastFindings.find((f) => f.node.id === nodeId && f.ruleId === 'component/detached');
      const name = base?.current.kind === 'component' ? base.current.name : '';
      return {
        annotated: true,
        findings: base
          ? [{ ...base, severity: 'warning' as const, request: { note, at: new Date().toISOString() }, message: { key: 'finding.component/detached.requested', params: { name } } }]
          : [],
      };
    },
    'detached/cancel-request': async ({ nodeId }) => {
      await sleep(150);
      const base = lastFindings.find((f) => f.node.id === nodeId && f.ruleId === 'component/detached');
      return { findings: base ? [base] : [] };
    },
    'override/reset': async ({ nodeId }) => {
      if (readOnly) throw new BridgeError('fix/read-only', 'Dev Mode');
      await sleep(150);
      return { findings: lastFindings.filter((f) => f.node.id === nodeId && f.ruleId !== 'component/override' && f.ruleId !== 'radius/raw') };
    },
    'brand/replace': async () => {
      if (readOnly) throw new BridgeError('fix/read-only', 'Dev Mode');
      await sleep(200);
      return { instanceId: 'new-logo' };
    },
    'ignore/set': async ({ items }) => {
      if (readOnly) throw new BridgeError('ignore/read-only', 'Dev Mode');
      await sleep(100);
      return { count: items.length };
    },
    'node/focus': async ({ nodeId }) => {
      console.info('[mock] focus node', nodeId);
      return { found: true };
    },
  };

  return {
    kind: 'mock',
    async request<T extends RequestType>(type: T, ...args: RequestArgs<T>) {
      await sleep(30);
      const handler = handlers[type] as (payload: unknown) => Promise<RequestResult<T>>;
      return handler(args[0]);
    },
    on: (type, listener) => hub.on(type, listener),
  } as Bridge;
}
