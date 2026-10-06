import { isReadOnly } from '../env';
import { AbideError } from '../errors';
import { copyProps } from './detached';

/**
 * Replaces a logo copy (or a logo from outside the system) with an instance of
 * the chosen library logo, fitted inside the same box and centred. One undo step.
 */
export async function replaceWithLogo(nodeId: string, componentKey: string): Promise<{ instanceId: string }> {
  if (isReadOnly()) throw new AbideError('fix/read-only');
  const node = await figma.getNodeByIdAsync(nodeId);
  if (!node) throw new AbideError('fix/node-missing');
  const parent = node.parent;
  if (!('width' in node) || !parent || !('insertChild' in parent)) {
    throw new AbideError('fix/changed');
  }
  const target = node as SceneNode & LayoutMixin;

  let component: ComponentNode;
  try {
    component = await figma.importComponentByKeyAsync(componentKey);
  } catch {
    throw new AbideError('fix/import-failed');
  }

  const instance = component.createInstance();
  parent.insertChild(parent.children.indexOf(target), instance);
  const scale = Math.min(target.width / instance.width, target.height / instance.height);
  if (Number.isFinite(scale) && scale > 0 && Math.abs(scale - 1) > 0.001) {
    try {
      instance.rescale(Math.max(scale, 0.01));
    } catch {
      // Keep the component's size if it cannot be scaled.
    }
  }
  instance.x = target.x + (target.width - instance.width) / 2;
  instance.y = target.y + (target.height - instance.height) / 2;
  copyProps(target, instance, ['layoutPositioning', 'layoutAlign', 'layoutGrow', 'constraints']);
  target.remove();
  try {
    figma.currentPage.selection = [instance];
  } catch {
    // Selection may be restricted; the replacement is done anyway.
  }
  figma.commitUndo();
  return { instanceId: instance.id };
}
