import { overrideGroups } from '../../../core/overrides';
import { RULES } from '../../../shared/rules';
import { readRequest } from '../../fix/detached';
import { componentName, isLogoComponent, isSystemComponent, tList } from './helpers';
import type { Rule, RuleOutput } from './types';

/** Instances (not nested in another component) whose main component is not part of the system. */
export const foreignInstanceRule: Rule = {
  meta: RULES['component/foreign-instance'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    if (node.type !== 'INSTANCE' || ctx.nested) return out;
    out.checked += 1;
    const main = await ctx.resolver.mainComponent(node);
    if (!main) {
      out.findings.push({
        severity: 'warning',
        property: { field: 'mainComponent' },
        current: { kind: 'text', value: node.name },
        message: { key: 'finding.component/foreign-instance.missing' },
      });
      return out;
    }
    if (isSystemComponent(ctx, main)) return out;
    // Logo components are judged by the logo rule, which suggests the library logo.
    if (ctx.index?.brand.logos.length && isLogoComponent(main)) return out;
    const name = componentName(ctx, main);
    out.findings.push({
      severity: main.remote ? 'warning' : undefined,
      property: { field: 'mainComponent' },
      current: { kind: 'component', key: main.key, name },
      message: {
        key: main.remote ? 'finding.component/foreign-instance.remote' : 'finding.component/foreign-instance.local',
        params: { name },
      },
    });
    return out;
  },
};

/** Frames that used to be instances (detached), using Figma's detachedInfo. */
export const detachedRule: Rule = {
  meta: RULES['component/detached'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    if (node.type !== 'FRAME' || ctx.nested || !node.detachedInfo) return out;
    out.checked += 1;
    const info = node.detachedInfo;
    const index = ctx.index;
    const request = readRequest(node) ?? undefined;
    if (info.type === 'library') {
      const known = index?.componentsByKey.get(info.componentKey);
      const set = known?.setKey ? index?.componentsByKey.get(known.setKey) : undefined;
      const name = known ? (set ? `${set.name} · ${known.name}` : known.name) : undefined;
      out.findings.push({
        // A pending request makes the detachment a known, tracked exception.
        severity: name && !request ? undefined : 'warning',
        property: { field: 'detachedInfo' },
        current: { kind: 'component', key: info.componentKey, name: name ?? node.name },
        request,
        message: request
          ? { key: 'finding.component/detached.requested', params: { name: name ?? node.name } }
          : name
            ? { key: 'finding.component/detached.system', params: { name } }
            : { key: 'finding.component/detached.library' },
      });
    } else {
      out.findings.push({
        severity: 'warning',
        property: { field: 'detachedInfo' },
        current: { kind: 'text', value: node.name },
        request,
        message: request
          ? { key: 'finding.component/detached.requested', params: { name: node.name } }
          : { key: 'finding.component/detached.local' },
      });
    }
    return out;
  },
};

/**
 * Local changes to visual properties of a system component instance (radius,
 * fills, strokes, spacing, typography, effects, opacity). Variants and component
 * properties are the supported way to change them; content, size and visibility
 * changes are normal usage.
 */
export const overrideRule: Rule = {
  meta: RULES['component/override'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    const instance = ctx.instance;
    if (!instance) return out;
    // One check per component usage; findings per changed layer.
    if (node === instance && !ctx.nested) out.checked += 1;
    if (!ctx.overridden || ctx.overridden.size === 0) return out;
    const groups = overrideGroups(ctx.overridden);
    if (groups.length === 0) return out;

    const main = await ctx.resolver.mainComponent(instance);
    if (!main || !isSystemComponent(ctx, main)) return out;
    const name = componentName(ctx, main);
    out.findings.push({
      property: { field: 'overrides', groups },
      current: { kind: 'component', key: main.key, name },
      message: {
        key: node === instance ? 'finding.component/override.root' : 'finding.component/override.layer',
        params: { groups: tList('group', groups), component: name },
      },
    });
    return out;
  },
};
