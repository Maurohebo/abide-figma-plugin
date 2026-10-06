import type { Inventory } from '../shared/inventory/schema';
import { fnv1a } from './text';

/** Words that identify brand assets (logos) in component and layer names. Teams can override them in their profile. */
export const DEFAULT_BRAND_PATTERNS = ['logo', 'logotipo', 'logotype', 'isotipo', 'imagotipo', 'isologo'];

/** Lowercase, accent-free words of a name ("Logo Seguros Bolívar" → ["logo", "seguros", "bolivar"]). */
export function nameTokens(name: string): string[] {
  return name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Whole word or its plural: "logos" counts, "logout" does not. */
function isBrandToken(token: string, patterns: readonly string[]): boolean {
  return patterns.some((p) => token === p || token === `${p}s`);
}

/**
 * Whether a name contains a brand word ("logo-sb.png", "Isotipo", "Logos/Header", "logoBolivar").
 * For variants, pass the component set's name: a variant like "Tipo=Logo" of an alert is not a logo.
 */
export function isBrandName(name: string, patterns: readonly string[] = DEFAULT_BRAND_PATTERNS): boolean {
  return nameTokens(name).some((token) => isBrandToken(token, patterns));
}

/** Vector paths with fewer points are too generic (circles, rectangles) to identify a logo. */
const MIN_POINTS = 12;

/**
 * Scale- and position-independent fingerprint of an SVG path (Figma vectorPaths
 * data): coordinates are normalized to the path's own bounding box. Returns null
 * for simple shapes that would match unrelated artwork.
 */
export function pathFingerprint(data: string): string | null {
  const tokens = data.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const numbers = tokens.filter((t) => !/^[A-Za-z]$/.test(t)).map(Number);
  if (numbers.length < MIN_POINTS * 2 || numbers.some((n) => !Number.isFinite(n))) return null;

  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
  if (span <= 0) return null;

  let index = 0;
  const normalized = tokens.map((t) => {
    if (/^[A-Za-z]$/.test(t)) return t.toUpperCase();
    const value = Number(t);
    const origin = index % 2 === 0 ? minX : minY;
    index += 1;
    return String(Math.round(((value - origin) / span) * 500));
  });
  return `${numbers.length / 2}:${fnv1a(normalized.join(' '))}`;
}

export interface BrandCandidate {
  key: string;
  /** Display name, e.g. "Logo Seguros Bolívar · Tipo=Color en positivo, Estilo=Horizontal". */
  name: string;
  /** width / height, when known. */
  aspect?: number;
}

/**
 * Library logos ordered by how likely they are the right replacement for a layer:
 * the one its vectors were identified as, then shared name words (brand names),
 * then the closest proportions (horizontal, vertical, symbol).
 */
export function rankBrandCandidates<T extends BrandCandidate>(
  layerName: string,
  aspect: number | null,
  candidates: T[],
  identifiedKey?: string,
  patterns: readonly string[] = DEFAULT_BRAND_PATTERNS,
): T[] {
  const words = new Set(nameTokens(layerName).filter((t) => !isBrandToken(t, patterns)));
  const score = (c: T) => {
    const shared = nameTokens(c.name).filter((t) => words.has(t)).length;
    const shape = aspect && c.aspect ? Math.abs(Math.log(aspect / c.aspect)) : 10;
    return { identified: c.key === identifiedKey ? 1 : 0, shared, shape };
  };
  return candidates
    .map((c) => ({ c, s: score(c) }))
    .sort((a, b) => b.s.identified - a.s.identified || b.s.shared - a.s.shared || a.s.shape - b.s.shape)
    .map(({ c }) => c);
}

export interface BrandLogo extends BrandCandidate {
  /** Can be suggested to consumer files (published, or the inventory includes unpublished assets). */
  suggestible: boolean;
}

/** Logo lookups built once per audit. */
export interface BrandIndex {
  /** Instantiable logo components of the system. */
  logos: BrandLogo[];
  /** Logo components and their sets: instances of these are the correct usage. */
  keys: Set<string>;
  /** Path fingerprint → logo components containing it. */
  byPath: Map<string, string[]>;
  /** Image hash → logo components using it. */
  byImage: Map<string, string[]>;
}

function addTo(map: Map<string, string[]>, entries: readonly string[], key: string): void {
  for (const entry of new Set(entries)) map.set(entry, [...(map.get(entry) ?? []), key]);
}

/**
 * Logos of a system: components marked as brand assets at registration. Inventories
 * registered before logo detection fall back to detecting them by name.
 */
export function buildBrandIndex(inventory: Inventory): BrandIndex {
  const byKey = new Map(inventory.components.map((c) => [c.key, c]));
  const scanned = inventory.components.some((c) => c.brand !== undefined);
  const index: BrandIndex = { logos: [], keys: new Set(), byPath: new Map(), byImage: new Map() };
  for (const c of inventory.components) {
    if (c.kind !== 'COMPONENT') continue;
    const set = c.setKey ? byKey.get(c.setKey) : undefined;
    const isLogo = scanned ? Boolean(c.brand && !c.brand.excluded) : isBrandName(set ? set.name : c.name);
    if (!isLogo) continue;
    index.logos.push({
      key: c.key,
      name: set ? `${set.name} · ${c.name}` : c.name,
      aspect: c.brand?.aspect || undefined,
      suggestible: c.published || inventory.includesUnpublished,
    });
    index.keys.add(c.key);
    if (set) index.keys.add(set.key);
    if (c.brand && !c.brand.excluded) {
      addTo(index.byPath, c.brand.paths, c.key);
      addTo(index.byImage, c.brand.images, c.key);
    }
  }
  return index;
}

/**
 * Logo a copied artwork comes from: the component sharing most of its vector
 * paths and images, closest proportions on a tie. undefined when nothing matches.
 */
export function identifyLogo(index: BrandIndex, paths: readonly string[], images: readonly string[], aspect: number | null): string | undefined {
  const votes = new Map<string, number>();
  const vote = (keys: string[] | undefined) => keys?.forEach((k) => votes.set(k, (votes.get(k) ?? 0) + 1));
  for (const p of new Set(paths)) vote(index.byPath.get(p));
  for (const i of new Set(images)) vote(index.byImage.get(i));
  if (votes.size === 0) return undefined;
  const top = Math.max(...votes.values());
  const tied = index.logos.filter((l) => votes.get(l.key) === top);
  return rankBrandCandidates('', aspect, tied)[0]?.key;
}
