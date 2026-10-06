import type { InventoryIndex } from '../../core/inventory-index';
import { ValueResolver } from '../variables';

/** Per-audit caches over the async Plugin API lookups. */
export class AuditResolver extends ValueResolver {
  private readonly styles = new Map<string, Promise<BaseStyle | null>>();
  private readonly mainComponents = new Map<string, Promise<ComponentNode | null>>();

  mainComponent(instance: InstanceNode): Promise<ComponentNode | null> {
    let cached = this.mainComponents.get(instance.id);
    if (!cached) {
      cached = instance.getMainComponentAsync().catch(() => null);
      this.mainComponents.set(instance.id, cached);
    }
    return cached;
  }

  style(id: string): Promise<BaseStyle | null> {
    let cached = this.styles.get(id);
    if (!cached) {
      cached = figma.getStyleByIdAsync(id).catch(() => null);
      this.styles.set(id, cached);
    }
    return cached;
  }

  /**
   * Inventory mode id the node uses for each inventory collection (keyed by
   * collection key). Mode ids are matched first, then mode names, because remote
   * collections may expose different mode ids than the source file.
   */
  async modesFor(node: SceneNode, index: InventoryIndex): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    let resolved: Record<string, string>;
    try {
      resolved = node.resolvedVariableModes;
    } catch {
      return out;
    }
    for (const [collectionId, modeId] of Object.entries(resolved)) {
      const collection = await this.collection(collectionId);
      if (!collection) continue;
      const invCollection = index.collectionsByKey.get(collection.key);
      if (!invCollection) continue;
      if (invCollection.modes.some((m) => m.id === modeId)) {
        out.set(collection.key, modeId);
        continue;
      }
      const name = collection.modes.find((m) => m.modeId === modeId)?.name;
      const byName = invCollection.modes.find((m) => m.name === name);
      if (byName) out.set(collection.key, byName.id);
    }
    return out;
  }
}
