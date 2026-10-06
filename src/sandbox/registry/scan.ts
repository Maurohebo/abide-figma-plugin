import { detectLayers } from '../../core/layers';
import { fnv1a, randomId } from '../../core/text';
import type { MessageRef } from '../../shared/findings';
import {
  INVENTORY_FORMAT,
  INVENTORY_SCHEMA_VERSION,
  type InvComponent,
  type Inventory,
  type InvStyle,
  type StyleSummary,
} from '../../shared/inventory/schema';
import type { RegistryScanResult, RegistryStats } from '../../shared/messages';
import { progressReporter } from '../bridge';
import { mapLimit, Slicer } from '../scheduler';
import { findPrevious, getFromCatalog } from '../storage/catalog';
import { serializeCollection, serializeVariables, ValueResolver } from '../variables';
import { PLUGIN_VERSION } from '../version';
import { brandShapeOf } from './brand';

type Status = PublishStatus | 'UNKNOWN';

async function publishStatus(asset: { getPublishStatusAsync(): Promise<PublishStatus> }): Promise<Status> {
  try {
    return await asset.getPublishStatusAsync();
  } catch {
    // Not available in every context (e.g. some read-only sessions): assume published.
    return 'UNKNOWN';
  }
}

/** Figma does not publish assets whose name starts with "." or "_". */
function isPrivateName(name: string): boolean {
  return name.startsWith('.') || name.startsWith('_');
}

/** variantProperties throws when the component set has errors (e.g. duplicated variants). */
function variantOf(node: ComponentNode): Record<string, string> | undefined {
  try {
    return node.variantProperties ?? undefined;
  } catch {
    return undefined;
  }
}

function styleSummary(style: BaseStyle): StyleSummary | undefined {
  if (style.type === 'PAINT') {
    const colors = (style as PaintStyle).paints
      .filter((p): p is SolidPaint => p.type === 'SOLID' && p.visible !== false)
      .map((p) => [p.color.r, p.color.g, p.color.b, p.opacity ?? 1] as [number, number, number, number]);
    return { kind: 'paint', colors };
  }
  if (style.type === 'TEXT') {
    const t = style as TextStyle;
    return {
      kind: 'text',
      fontFamily: t.fontName.family,
      fontStyle: t.fontName.style,
      fontSize: t.fontSize,
      lineHeight: t.lineHeight.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: t.lineHeight.unit, value: t.lineHeight.value },
      letterSpacing: { unit: t.letterSpacing.unit, value: t.letterSpacing.value },
    };
  }
  if (style.type === 'EFFECT') return { kind: 'effect', effects: (style as EffectStyle).effects.map((e) => e.type) };
  return undefined;
}

/** Scans the current file (a design system file) and builds a draft inventory. Read-only: works in Dev Mode. */
export async function scanRegistry(): Promise<RegistryScanResult> {
  const progress = progressReporter('registry');
  const slicer = new Slicer();
  const warnings: MessageRef[] = [];

  // Variables
  progress(0, 1, 'variables', true);
  const localCollections = await figma.variables.getLocalVariableCollectionsAsync();
  const localVariables = await figma.variables.getLocalVariablesAsync();
  const collectionStatus = new Map<string, Status>();
  for (const c of localCollections) collectionStatus.set(c.id, await publishStatus(c));

  const { variables, skipped } = await serializeVariables(localVariables, {
    resolver: new ValueResolver({ variables: localVariables, collections: localCollections }),
    collectionsById: new Map(localCollections.map((c) => [c.id, c])),
    published: (_v, c) => collectionStatus.get(c.id) !== 'UNPUBLISHED',
    onProgress: (done, total) => progress(done, total, 'variables'),
  });
  const collections = localCollections.map(serializeCollection);
  if (skipped > 0) warnings.push({ key: 'registry.warn.skippedVariables', params: { count: skipped } });

  // Styles
  progress(0, 1, 'styles', true);
  const allStyles: BaseStyle[] = [
    ...(await figma.getLocalPaintStylesAsync()),
    ...(await figma.getLocalTextStylesAsync()),
    ...(await figma.getLocalEffectStylesAsync()),
    ...(await figma.getLocalGridStylesAsync()),
  ];
  const styleStatuses = await mapLimit(allStyles, 20, (s) => publishStatus(s));
  const styles: InvStyle[] = allStyles.map((style, i) => ({
    key: style.key,
    name: style.name,
    type: style.type as InvStyle['type'],
    published: styleStatuses[i] !== 'UNPUBLISHED' && !isPrivateName(style.name),
    summary: styleSummary(style),
  }));

  // Components (all pages must be loaded first under dynamic-page)
  const components: InvComponent[] = [];
  const componentStatus: Status[] = [];
  const pages = figma.root.children;
  for (let p = 0; p < pages.length; p++) {
    const page = pages[p]!;
    progress(p, pages.length, page.name, true);
    await page.loadAsync();
    const found = page.findAllWithCriteria({ types: ['COMPONENT_SET', 'COMPONENT'] });
    const owners = found.filter((n) => n.type === 'COMPONENT_SET' || n.parent?.type !== 'COMPONENT_SET');
    const statuses = new Map<string, Status>();
    await mapLimit(owners, 20, async (n) => {
      statuses.set(n.id, await publishStatus(n));
    });

    for (const node of found) {
      if (node.type === 'COMPONENT_SET') {
        const status = statuses.get(node.id) ?? 'UNKNOWN';
        componentStatus.push(status);
        components.push({
          key: node.key,
          name: node.name,
          kind: 'COMPONENT_SET',
          published: status !== 'UNPUBLISHED' && !isPrivateName(node.name),
        });
      } else if (node.parent?.type === 'COMPONENT_SET') {
        const set = node.parent;
        const status = statuses.get(set.id) ?? 'UNKNOWN';
        components.push({
          key: node.key,
          name: node.name,
          kind: 'COMPONENT',
          published: status !== 'UNPUBLISHED' && !isPrivateName(set.name),
          setKey: set.key,
          variant: variantOf(node),
          brand: brandShapeOf(node, set.name),
        });
      } else {
        const status = statuses.get(node.id) ?? 'UNKNOWN';
        componentStatus.push(status);
        components.push({
          key: node.key,
          name: node.name,
          kind: 'COMPONENT',
          published: status !== 'UNPUBLISHED' && !isPrivateName(node.name),
          brand: brandShapeOf(node),
        });
      }
      await slicer.maybeYield();
    }
  }
  progress(pages.length, pages.length, undefined, true);

  // Token layers
  const layers = detectLayers(collections, variables);
  for (const c of collections) c.layer = layers[c.key] ?? 'unknown';

  // Re-registration: keep id, bump revision, preserve user decisions
  const signature = collections.length > 0 ? fnv1a(collections.map((c) => c.key).sort().join('|')) : '';
  const previousSummary = await findPrevious('registry', signature, figma.root.name);
  let previous: Inventory | undefined;
  if (previousSummary) {
    try {
      previous = await getFromCatalog(previousSummary.id);
    } catch {
      previous = undefined;
    }
  }
  if (previous) {
    for (const c of collections) {
      const old = previous.collections.find((o) => o.key === c.key);
      if (old?.layerSource === 'user') {
        c.layer = old.layer;
        c.layerSource = 'user';
      }
    }
    const excluded = new Set(previous.components.filter((c) => c.brand?.excluded).map((c) => c.key));
    for (const c of components) if (c.brand && excluded.has(c.key)) c.brand.excluded = true;
  }

  const stats: RegistryStats = {
    collections: collections.length,
    variables: { total: variables.length, hidden: variables.filter((v) => v.hidden).length },
    styles: {
      total: styles.length,
      unpublished: styles.filter((s) => !s.published).length,
      changed: styleStatuses.filter((s) => s === 'CHANGED').length,
    },
    components: {
      sets: components.filter((c) => c.kind === 'COMPONENT_SET').length,
      variants: components.filter((c) => c.setKey).length,
      standalone: components.filter((c) => c.kind === 'COMPONENT' && !c.setKey).length,
      unpublished: components.filter((c) => !c.published).length,
      changed: componentStatus.filter((s) => s === 'CHANGED').length,
    },
    logos: components.filter((c) => c.brand).length,
  };

  const changed = stats.styles.changed + stats.components.changed;
  if (changed > 0) warnings.push({ key: 'registry.warn.unpublishedChanges', params: { count: changed } });
  const publishedCount =
    variables.filter((v) => v.published).length +
    styles.filter((s) => s.published).length +
    components.filter((c) => c.published).length;
  if (publishedCount === 0 && variables.length + styles.length + components.length > 0) {
    warnings.push({ key: 'registry.warn.nothingPublished' });
  }

  const now = new Date().toISOString();
  const draft: Inventory = {
    format: INVENTORY_FORMAT,
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    id: previous?.id ?? randomId(),
    name: previous?.name ?? figma.root.name,
    revision: (previous?.revision ?? 0) + 1,
    versionLabel: previous?.versionLabel,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    origin: 'registry',
    source: { fileName: figma.root.name, signature, pluginVersion: PLUGIN_VERSION },
    coverage: { variables: true, styles: true, components: true },
    includesUnpublished: false,
    collections,
    variables,
    styles,
    components,
    profile: previous?.profile,
  };

  return { draft, previousRevision: previous?.revision, stats, warnings };
}
