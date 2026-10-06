import { identifyLogo, isBrandName, rankBrandCandidates } from '../../../core/brand';
import type { Suggestion, SuggestionTarget } from '../../../shared/findings';
import { RULES } from '../../../shared/rules';
import { ownArtwork } from '../../registry/brand';
import { componentName, isLogoComponent, isSystemComponent } from './helpers';
import type { FindingDraft, Rule, RuleContext, RuleOutput } from './types';

// Logos must be instances of the system's logo components. Copies are found by
// their artwork (vector paths and images identical to a library logo, at any
// scale) or, failing that, by their name ("logo", "isotipo"...). Logo
// components from outside the system are reported too.

/** Layers a pasted or copied logo is made of. Text and instances are not artwork. */
const ARTWORK = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'POLYGON', 'ELLIPSE', 'LINE', 'RECTANGLE', 'GROUP', 'FRAME', 'COMPONENT']);
const MAX_OPTIONS = 30;

/** A layer to report: the logo copy, identified as a library logo or only named like one. */
interface LogoHit {
  identified?: string;
}

interface BrandState {
  /** Layers already examined as part of an artwork group. */
  scanned: Set<string>;
  hits: Map<string, LogoHit>;
}

function state(ctx: RuleContext): BrandState {
  let s = ctx.memo.get('brand') as BrandState | undefined;
  if (!s) {
    s = { scanned: new Set(), hits: new Map() };
    ctx.memo.set('brand', s);
  }
  return s;
}

function isSystemMain(node: BaseNode, ctx: RuleContext): boolean {
  return (node.type === 'COMPONENT' || node.type === 'COMPONENT_SET') && Boolean(ctx.index?.componentsByKey.has(node.key));
}

/** Whether a layer is made only of shapes, images and groups of them (memoized per audit). */
function isArtwork(node: SceneNode, ctx: RuleContext): boolean {
  const key = `artwork|${node.id}`;
  const known = ctx.memo.get(key);
  if (known !== undefined) return known as boolean;
  let result = ARTWORK.has(node.type) && !isSystemMain(node, ctx);
  if (result && 'children' in node) result = node.children.every((c) => isArtwork(c, ctx));
  ctx.memo.set(key, result);
  return result;
}

/** Inside a system component definition (auditing the system file itself): its artwork is the reference. */
function insideSystemComponent(node: SceneNode, ctx: RuleContext): boolean {
  for (let p = node.parent; p && p.type !== 'PAGE' && p.type !== 'DOCUMENT'; p = p.parent) {
    const key = `sys|${p.id}`;
    if (ctx.memo.has(key)) return ctx.memo.get(key) as boolean;
    if (isSystemMain(p, ctx)) {
      ctx.memo.set(key, true);
      return true;
    }
  }
  return false;
}

function aspectOf(node: SceneNode): number | null {
  return 'width' in node && node.height > 0 ? node.width / node.height : null;
}

function ancestors(node: SceneNode, root: SceneNode): SceneNode[] {
  const chain: SceneNode[] = [];
  for (let n: BaseNode | null = node; n; n = n.parent) {
    chain.unshift(n as SceneNode);
    if (n === root) break;
  }
  return chain;
}

function commonAncestor(nodes: SceneNode[], root: SceneNode): SceneNode {
  const chains = nodes.map((n) => ancestors(n, root));
  let common = root;
  for (let i = 0; chains.every((c) => c[i] && c[i] === chains[0]![i]); i++) common = chains[0]![i]!;
  return common;
}

/**
 * Examines a group of artwork once (from its topmost layer) and records which
 * layers in it are logo copies, to be reported when the audit reaches them.
 */
function scanArtwork(root: SceneNode, ctx: RuleContext, s: BrandState): void {
  const brand = ctx.index!.brand;
  const skip = insideSystemComponent(root, ctx);
  const matched: SceneNode[] = [];
  const paths: string[] = [];
  const images: string[] = [];
  const named: SceneNode[] = [];

  const visit = (node: SceneNode, underNamed: boolean) => {
    s.scanned.add(node.id);
    if (skip) return 'children' in node && node.children.forEach((c) => visit(c, true));
    const isNamed = !underNamed && isBrandName(node.name);
    if (isNamed) named.push(node);
    const own = ownArtwork(node);
    const pathHits = own.paths.filter((p) => brand.byPath.has(p));
    const imageHits = own.images.filter((i) => brand.byImage.has(i));
    if (pathHits.length + imageHits.length > 0) {
      matched.push(node);
      paths.push(...pathHits);
      images.push(...imageHits);
    }
    if ('children' in node) for (const child of node.children) visit(child, underNamed || isNamed);
  };
  visit(root, false);
  if (skip) return;

  let copy: SceneNode | undefined;
  if (matched.length > 0) {
    copy = commonAncestor(matched, root);
    // A single matched shape is usually part of a logo group (symbol + wordmark).
    const parent = copy.parent;
    if (copy !== root && !('children' in copy) && parent && (parent.type === 'GROUP' || parent.type === 'BOOLEAN_OPERATION')) {
      copy = parent;
    }
    // A wrapper named like a logo is the logo layer.
    const namedIds = new Set(named.map((n) => n.id));
    copy = ancestors(copy, root).find((n) => namedIds.has(n.id)) ?? copy;
    s.hits.set(copy.id, { identified: identifyLogo(brand, paths, images, aspectOf(copy)) });
  }
  for (const n of named) {
    const related = copy && (ancestors(n, root).includes(copy) || ancestors(copy, root).includes(n));
    if (!related) s.hits.set(n.id, {});
  }
}

function logoSuggestion(ctx: RuleContext, layerName: string, aspect: number | null, identified?: string): Suggestion | undefined {
  const logos = ctx.index!.brand.logos.filter((l) => l.suggestible || l.key === identified);
  const ranked = rankBrandCandidates(layerName, aspect, logos, identified).slice(0, MAX_OPTIONS);
  if (ranked.length === 0) return undefined;
  const options: SuggestionTarget[] = ranked.map((l) => ({ kind: 'component', key: l.key, name: l.name }));
  const target = options[0]!;
  return {
    match: identified ? 'exact' : 'nearest',
    target,
    options: options.length > 1 ? options : undefined,
    value: { kind: 'component', key: target.key, name: target.name },
    distance: 0,
    alternatives: 0,
  };
}

async function checkInstance(node: InstanceNode, ctx: RuleContext, out: RuleOutput): Promise<void> {
  const main = await ctx.resolver.mainComponent(node);
  if (!main) return;
  const brand = ctx.index!.brand;
  const set = main.parent?.type === 'COMPONENT_SET' ? main.parent : null;
  if (brand.keys.has(main.key) || (set && brand.keys.has(set.key))) {
    out.checked += 1;
    return;
  }
  if (!isLogoComponent(main) || isSystemComponent(ctx, main)) return;
  out.checked += 1;
  const name = componentName(ctx, main);
  out.findings.push({
    severity: main.remote ? 'warning' : 'error',
    property: { field: 'logo' },
    current: { kind: 'component', key: main.key, name },
    suggestion: logoSuggestion(ctx, name, aspectOf(node)),
    message: { key: main.remote ? 'finding.brand/logo.remote' : 'finding.brand/logo.local', params: { name } },
  });
}

export const logoRule: Rule = {
  meta: RULES['brand/logo'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    if (!ctx.index || ctx.index.brand.logos.length === 0) return out;
    // Inside an instance everything comes from the component.
    if (ctx.instance) {
      if (node.type === 'INSTANCE' && !ctx.nested) await checkInstance(node, ctx, out);
      return out;
    }

    const s = state(ctx);
    if (!s.scanned.has(node.id) && isArtwork(node, ctx)) scanArtwork(node, ctx, s);
    const hit = s.hits.get(node.id);
    if (!hit) return out;
    out.checked += 1;
    const finding: FindingDraft = {
      severity: hit.identified ? 'error' : 'warning',
      property: { field: 'logo' },
      current: { kind: 'text', value: node.name },
      suggestion: logoSuggestion(ctx, node.name, aspectOf(node), hit.identified),
      message: hit.identified
        ? { key: 'finding.brand/logo.copy', params: { name: ctx.index.brand.logos.find((l) => l.key === hit.identified)!.name } }
        : { key: 'finding.brand/logo.named' },
    };
    out.findings.push(finding);
    return out;
  },
};
