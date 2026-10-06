import type { InstanceRequest } from '../../shared/findings';
import { isReadOnly } from '../env';
import { AbideError } from '../errors';

// Actions on detached instances: replace them by a fresh instance of the variant
// they came from, or keep them on purpose while the missing instance is requested
// from the system team (stored as pluginData + a visible annotation).

const REQUEST_KEY = 'abide:request';
const CATEGORY_LABEL = 'Abide';

export function readRequest(node: BaseNode): InstanceRequest | null {
  try {
    const raw = node.getPluginData(REQUEST_KEY);
    return raw ? (JSON.parse(raw) as InstanceRequest) : null;
  } catch {
    return null;
  }
}

async function detachedFrame(nodeId: string): Promise<FrameNode> {
  if (isReadOnly()) throw new AbideError('fix/read-only');
  const node = await figma.getNodeByIdAsync(nodeId);
  if (!node) throw new AbideError('fix/node-missing');
  if (node.type !== 'FRAME' || !node.detachedInfo) throw new AbideError('fix/changed');
  return node;
}

async function abideCategoryId(): Promise<string | undefined> {
  try {
    const categories = await figma.annotations.getAnnotationCategoriesAsync();
    const existing = categories.find((c) => c.label === CATEGORY_LABEL);
    return (existing ?? (await figma.annotations.addAnnotationCategoryAsync({ label: CATEGORY_LABEL, color: 'orange' }))).id;
  } catch {
    return undefined;
  }
}

function withoutOurAnnotations(node: FrameNode, categoryId: string | undefined): Annotation[] {
  return node.annotations.filter((a) => !categoryId || a.categoryId !== categoryId);
}

export async function requestInstance(nodeId: string, note: string, annotation: string): Promise<{ annotated: boolean }> {
  const frame = await detachedFrame(nodeId);
  const request: InstanceRequest = { note: note.trim(), at: new Date().toISOString() };
  frame.setPluginData(REQUEST_KEY, JSON.stringify(request));
  let annotated = false;
  try {
    const categoryId = await abideCategoryId();
    frame.annotations = [...withoutOurAnnotations(frame, categoryId), { labelMarkdown: annotation, ...(categoryId ? { categoryId } : {}) }];
    annotated = true;
  } catch (error) {
    console.warn('[abide] could not annotate the layer', error);
  }
  figma.commitUndo();
  return { annotated };
}

export async function cancelRequest(nodeId: string): Promise<void> {
  const frame = await detachedFrame(nodeId);
  frame.setPluginData(REQUEST_KEY, '');
  try {
    const categoryId = await abideCategoryId();
    if (categoryId) frame.annotations = withoutOurAnnotations(frame, categoryId);
  } catch (error) {
    console.warn('[abide] could not remove the annotation', error);
  }
  figma.commitUndo();
}

/** Path of layer names from `root` (exclusive) down to `node`. */
function namePath(node: BaseNode, root: BaseNode): string {
  const names: string[] = [];
  for (let n: BaseNode | null = node; n && n !== root; n = n.parent) names.unshift(n.name);
  return names.join('/');
}

/** Copies text content from the detached layer to text layers at the same name path in the instance. */
async function copyTexts(from: FrameNode, to: InstanceNode): Promise<number> {
  const sources = new Map<string, string[]>();
  for (const text of from.findAll((n) => n.type === 'TEXT') as TextNode[]) {
    const path = namePath(text, from);
    sources.set(path, [...(sources.get(path) ?? []), text.characters]);
  }
  let copied = 0;
  for (const target of to.findAll((n) => n.type === 'TEXT') as TextNode[]) {
    const queue = sources.get(namePath(target, to));
    const characters = queue?.shift();
    if (characters === undefined || characters === target.characters) continue;
    try {
      const fonts = target.getRangeAllFontNames(0, target.characters.length);
      await Promise.all(fonts.map((f) => figma.loadFontAsync(f)));
      target.characters = characters;
      copied += 1;
    } catch (error) {
      console.warn('[abide] could not copy text', target.name, error);
    }
  }
  return copied;
}

/** Copies layout properties that apply in the target's context, skipping the rest. */
export function copyProps(from: SceneNode, to: SceneNode, props: string[]): void {
  for (const prop of props) {
    try {
      (to as unknown as Record<string, unknown>)[prop] = (from as unknown as Record<string, unknown>)[prop];
    } catch {
      // Not applicable in this context (e.g. FILL outside auto layout).
    }
  }
}

function copyLayout(from: FrameNode, to: InstanceNode): void {
  copyProps(from, to, ['layoutPositioning', 'layoutAlign', 'layoutGrow', 'constraints', 'layoutSizingHorizontal', 'layoutSizingVertical']);
  const fixedW = from.layoutSizingHorizontal === 'FIXED';
  const fixedH = from.layoutSizingVertical === 'FIXED';
  if (fixedW || fixedH) {
    try {
      to.resize(fixedW ? from.width : to.width, fixedH ? from.height : to.height);
    } catch {
      // Some components cannot be resized on an axis; keep their size.
    }
  }
}

/** Replaces a detached layer with a new instance of the variant it was detached from. One undo step. */
export async function replaceWithInstance(nodeId: string): Promise<{ instanceId: string; texts: number }> {
  const frame = await detachedFrame(nodeId);
  const info = frame.detachedInfo!;
  let component: ComponentNode;
  if (info.type === 'library') {
    try {
      component = await figma.importComponentByKeyAsync(info.componentKey);
    } catch {
      throw new AbideError('fix/import-failed');
    }
  } else {
    const local = await figma.getNodeByIdAsync(info.componentId);
    if (!local || local.type !== 'COMPONENT') throw new AbideError('fix/component-missing');
    component = local;
  }

  const parent = frame.parent;
  if (!parent || !('insertChild' in parent)) throw new AbideError('fix/changed');
  const instance = component.createInstance();
  parent.insertChild(parent.children.indexOf(frame), instance);
  instance.x = frame.x;
  instance.y = frame.y;
  instance.name = frame.name;
  copyLayout(frame, instance);
  const texts = await copyTexts(frame, instance);
  frame.remove();
  try {
    figma.currentPage.selection = [instance];
  } catch {
    // Selection may be restricted; the replacement is done anyway.
  }
  figma.commitUndo();
  return { instanceId: instance.id, texts };
}
