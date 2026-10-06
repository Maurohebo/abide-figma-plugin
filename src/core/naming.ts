import { fieldKind, type PropertyKind } from './scopes';
import { nameTokens } from './text';

// Tie-break between equally good variables by what their names say they are for:
// for a padding, "Padding/xs" before "Gap/2xs" (same value, same scope). Words in
// English and Spanish; names that mention a rival use count against them
// ("Alertas/En contenedor error" is content on a container, not a container fill).

export type NameFamily = 'padding' | 'gap' | 'radius' | 'stroke-width' | 'text' | 'fill' | 'stroke' | 'shadow';

const WORDS: Record<NameFamily, string[]> = {
  padding: ['padding', 'pad', 'inset'],
  gap: ['gap', 'gutter', 'separacion', 'separation'],
  radius: ['radius', 'radio', 'corner', 'rounded', 'redondeo', 'redondo'],
  'stroke-width': ['border', 'borde', 'stroke', 'outline', 'trazo', 'divider', 'divisor'],
  text: ['text', 'texto', 'fg', 'foreground', 'content', 'contenido', 'on', 'en'],
  fill: ['bg', 'background', 'fondo', 'surface', 'superficie', 'fill', 'container', 'contenedor'],
  stroke: ['border', 'borde', 'stroke', 'outline', 'divider', 'divisor', 'line', 'linea'],
  shadow: ['shadow', 'sombra', 'elevation', 'elevacion'],
};

const RIVALS: Record<NameFamily, NameFamily[]> = {
  padding: ['gap'],
  gap: ['padding'],
  radius: [],
  'stroke-width': [],
  text: ['fill', 'stroke'],
  fill: ['text', 'stroke'],
  stroke: ['text', 'fill'],
  shadow: [],
};

const PADDINGS = new Set(['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']);

/** What a property's variable is expected to be named after, or null when names don't help. */
export function nameFamily(field: string, kind: PropertyKind | null = fieldKind(field, 'FRAME')): NameFamily | null {
  if (PADDINGS.has(field)) return 'padding';
  switch (kind) {
    case 'gap':
      return 'gap';
    case 'corner-radius':
      return 'radius';
    case 'stroke-width':
      return 'stroke-width';
    case 'text-fill':
      return 'text';
    case 'frame-fill':
    case 'shape-fill':
      return 'fill';
    case 'stroke-color':
      return 'stroke';
    case 'effect-color':
      return 'shadow';
    default:
      return null;
  }
}

function hits(tokens: string[], family: NameFamily): number {
  return tokens.filter((t) => WORDS[family].some((w) => t === w || t === `${w}s` || t === `${w}es`)).length > 0 ? 1 : 0;
}

/** How well a name fits a family: +1 if it mentions it, -1 per rival use it mentions. */
export function nameAffinity(name: string, family: NameFamily | null): number {
  if (!family) return 0;
  const tokens = nameTokens(name);
  return hits(tokens, family) - RIVALS[family].reduce((sum, rival) => sum + hits(tokens, rival), 0);
}

/** Stable sort by name affinity: the best-named first, original order otherwise. */
export function byNameAffinity<T>(items: T[], name: (item: T) => string, family: NameFamily | null): T[] {
  if (!family || items.length < 2) return items;
  return items
    .map((item, i) => ({ item, i, score: nameAffinity(name(item), family) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ item }) => item);
}
