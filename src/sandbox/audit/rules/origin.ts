import type { FindingDraft, Rule, RuleOutput } from './types';
import { RULES } from '../../../shared/rules';
import { nodeBindings } from './bindings-cache';
import { hasStyle, isChecked } from './helpers';

/** Variables applied that are not part of the system: local, from another library, or unknown. */
export const foreignVariableRule: Rule = {
  meta: RULES['origin/foreign-variable'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    const index = ctx.index;
    if (!index) return out;
    const reported = new Set<string>();

    for (const binding of await nodeBindings(node, ctx)) {
      out.checked += 1;
      const variable = await ctx.resolver.variable(binding.aliasId);
      if (!variable || index.variablesByKey.has(variable.key) || reported.has(variable.key)) continue;
      reported.add(variable.key);

      const current = { kind: 'variable' as const, key: variable.key, name: variable.name };
      let draft: FindingDraft;
      if (!variable.remote) {
        draft = { property: binding.property, current, message: { key: 'finding.origin/foreign-variable.local', params: { name: variable.name } } };
      } else {
        const collection = await ctx.resolver.collection(variable.variableCollectionId);
        const library = collection ? ctx.libraries.get(collection.key) : undefined;
        if (collection && index.collectionsByKey.has(collection.key)) {
          draft = {
            severity: 'warning',
            property: binding.property,
            current,
            message: { key: 'finding.origin/foreign-variable.stale', params: { name: variable.name } },
          };
        } else if (library) {
          draft = {
            property: binding.property,
            current,
            message: { key: 'finding.origin/foreign-variable.library', params: { name: variable.name, library } },
          };
        } else {
          draft = {
            severity: 'warning',
            property: binding.property,
            current,
            message: { key: 'finding.origin/foreign-variable.unknown', params: { name: variable.name } },
          };
        }
      }
      out.findings.push(draft);
    }
    return out;
  },
};

const STYLE_FIELDS = ['fillStyleId', 'strokeStyleId', 'effectStyleId', 'gridStyleId', 'textStyleId'] as const;

/** Styles applied that are not part of the system (local or from another library). */
export const foreignStyleRule: Rule = {
  meta: RULES['origin/foreign-style'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    const index = ctx.index;
    if (!index) return out;

    const ids: { field: string; id: string; range?: [number, number] }[] = [];
    for (const field of STYLE_FIELDS) {
      if (!(field in node) || !isChecked(ctx, field)) continue;
      const value = (node as unknown as Record<string, unknown>)[field];
      if (hasStyle(value)) ids.push({ field, id: value as string });
      else if (value === figma.mixed && node.type === 'TEXT') {
        const segmentField = field === 'textStyleId' ? 'textStyleId' : 'fillStyleId';
        for (const s of node.getStyledTextSegments([segmentField])) {
          const id = (s as unknown as Record<string, unknown>)[segmentField];
          if (typeof id === 'string' && hasStyle(id)) ids.push({ field, id, range: [s.start, s.end] });
        }
      }
    }

    const reported = new Set<string>();
    for (const { field, id, range } of ids) {
      out.checked += 1;
      const style = await ctx.resolver.style(id);
      if (!style || index.stylesByKey.has(style.key) || reported.has(style.key)) continue;
      reported.add(style.key);
      out.findings.push({
        severity: style.remote ? 'warning' : undefined,
        property: { field, range },
        current: { kind: 'style', key: style.key, name: style.name },
        message: {
          key: style.remote ? 'finding.origin/foreign-style.remote' : 'finding.origin/foreign-style.local',
          params: { name: style.name },
        },
      });
    }
    return out;
  },
};
