import type { RuleId } from '../../shared/rules';
import { isReadOnly } from '../env';
import { AbideError } from '../errors';

// Ignored warnings, per layer and rule, stored in the audited file so the whole
// team sees the same exceptions. A central map (rather than pluginData on each
// layer) also works for layers inside instances.

const KEY = 'ignore:v1';

export type Ignores = Map<string, Set<RuleId>>;

export function readIgnores(): Ignores {
  try {
    const raw = JSON.parse(figma.root.getPluginData(KEY) || '{}') as Record<string, RuleId[]>;
    return new Map(Object.entries(raw).map(([nodeId, rules]) => [nodeId, new Set(rules)]));
  } catch {
    return new Map();
  }
}

export function setIgnored(items: { nodeId: string; ruleId: RuleId }[], ignored: boolean): { count: number } {
  if (isReadOnly()) throw new AbideError('ignore/read-only');
  const map = readIgnores();
  for (const { nodeId, ruleId } of items) {
    const rules = map.get(nodeId) ?? new Set<RuleId>();
    if (ignored) rules.add(ruleId);
    else rules.delete(ruleId);
    if (rules.size > 0) map.set(nodeId, rules);
    else map.delete(nodeId);
  }
  const json: Record<string, RuleId[]> = {};
  for (const [nodeId, rules] of map) json[nodeId] = [...rules];
  figma.root.setPluginData(KEY, map.size > 0 ? JSON.stringify(json) : '');
  return { count: items.length };
}
