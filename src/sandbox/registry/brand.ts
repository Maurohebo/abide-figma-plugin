import { isBrandName, pathFingerprint } from '../../core/brand';
import type { BrandShape } from '../../shared/inventory/schema';

/** Enough to identify a copy; complex logos can have hundreds of paths. */
const MAX_PATHS = 60;

export interface Artwork {
  paths: string[];
  images: string[];
}

/** Path fingerprints and image hashes of one layer (not its children). */
export function ownArtwork(node: SceneNode): Artwork {
  const paths: string[] = [];
  const images: string[] = [];
  if ('fills' in node && Array.isArray(node.fills)) {
    for (const paint of node.fills as Paint[]) if (paint.type === 'IMAGE' && paint.imageHash) images.push(paint.imageHash);
  }
  if (node.type === 'VECTOR') {
    try {
      for (const path of node.vectorPaths) {
        const fingerprint = pathFingerprint(path.data);
        if (fingerprint) paths.push(fingerprint);
      }
    } catch {
      // vectorPaths can be unavailable on some layers; the name still identifies them.
    }
  }
  return { paths, images };
}

/** Artwork of a layer and everything under it (nested instances included). */
export function collectArtwork(root: SceneNode): Artwork {
  const paths = new Set<string>();
  const images = new Set<string>();
  const visit = (node: SceneNode) => {
    const own = ownArtwork(node);
    own.paths.forEach((p) => paths.add(p));
    own.images.forEach((i) => images.add(i));
    if ('children' in node) for (const child of node.children) visit(child);
  };
  visit(root);
  return { paths: [...paths].slice(0, MAX_PATHS), images: [...images] };
}

/**
 * Logo data of an instantiable component named as a brand asset (variants: by
 * their set's name), or undefined if it is not one.
 */
export function brandShapeOf(component: ComponentNode, setName?: string): BrandShape | undefined {
  if (!isBrandName(setName ?? component.name)) return undefined;
  const aspect = component.height > 0 ? Math.round((component.width / component.height) * 1000) / 1000 : 0;
  return { aspect, ...collectArtwork(component) };
}
