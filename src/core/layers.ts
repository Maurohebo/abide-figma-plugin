import type { InvCollection, InvVariable, Layer } from '../shared/inventory/schema';

/**
 * Guesses which collections hold primitive tokens and which hold semantic ones,
 * looking at per-mode values (semantic collections often mix aliases and raw
 * values, e.g. light mode raw and dark mode aliased):
 * - semantic: at least half of its values are aliases, or it aliases into other
 *   collections for at least a quarter of its values;
 * - primitive: otherwise, when other collections alias into it (or it is hidden
 *   from publishing while a semantic collection exists);
 * - unknown: anything else. The user can correct the result in the registry screen.
 */
export function detectLayers(
  collections: Pick<InvCollection, 'key' | 'hidden'>[],
  variables: Pick<InvVariable, 'key' | 'collectionKey' | 'values'>[],
): Record<string, Layer> {
  const collectionOf = new Map(variables.map((v) => [v.key, v.collectionKey]));
  const stats = new Map(
    collections.map((c) => [c.key, { values: 0, aliases: 0, crossAliases: 0, referencedFromOthers: false }]),
  );

  for (const v of variables) {
    const s = stats.get(v.collectionKey);
    if (!s) continue;
    for (const val of Object.values(v.values)) {
      s.values += 1;
      if (val.kind !== 'alias') continue;
      s.aliases += 1;
      const targetCollection = collectionOf.get(val.targetKey);
      // Unknown targets live in another library: still a reference to another collection.
      if (targetCollection !== v.collectionKey) s.crossAliases += 1;
      const target = targetCollection ? stats.get(targetCollection) : undefined;
      if (target && targetCollection !== v.collectionKey) target.referencedFromOthers = true;
    }
  }

  const result: Record<string, Layer> = {};
  for (const c of collections) {
    const s = stats.get(c.key)!;
    const aliasRatio = s.values > 0 ? s.aliases / s.values : 0;
    const crossRatio = s.values > 0 ? s.crossAliases / s.values : 0;
    result[c.key] = aliasRatio >= 0.5 || crossRatio >= 0.25 ? 'semantic' : 'unknown';
  }
  const anySemantic = Object.values(result).includes('semantic');
  for (const c of collections) {
    if (result[c.key] === 'semantic') continue;
    const s = stats.get(c.key)!;
    if (s.values > 0 && (s.referencedFromOthers || (c.hidden && anySemantic))) result[c.key] = 'primitive';
  }
  return result;
}

/** Layer rules only make sense when the system has both layers. */
export function hasTokenLayers(collections: Pick<InvCollection, 'layer'>[]): boolean {
  return collections.some((c) => c.layer === 'primitive') && collections.some((c) => c.layer === 'semantic');
}
