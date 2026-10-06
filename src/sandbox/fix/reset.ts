import { isOverrideGroup, type OverrideGroup } from '../../core/overrides';
import { isReadOnly } from '../env';
import { AbideError } from '../errors';
import { overrideOwner, referenceNode } from '../audit/reference';
import { AuditResolver } from '../audit/resolver';

// Restores groups of overridden properties of an instance layer to the values of
// the component it comes from. Figma's removeOverrides() would also revert text
// content and every other change, so values (and their variables/styles) are
// copied from the equivalent layer of the main component instead.

const BINDABLE = new Set([
  'cornerRadius',
  'topLeftRadius',
  'topRightRadius',
  'bottomLeftRadius',
  'bottomRightRadius',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'itemSpacing',
  'counterAxisSpacing',
  'strokeWeight',
  'strokeTopWeight',
  'strokeRightWeight',
  'strokeBottomWeight',
  'strokeLeftWeight',
  'opacity',
]);
const TEXT_BINDABLE = ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'letterSpacing', 'lineHeight', 'paragraphSpacing', 'paragraphIndent'];

type Writable = Record<string, unknown> & { setBoundVariable?: (field: string, variable: Variable | null) => void };

const read = (node: BaseNode, field: string) => (node as unknown as Record<string, unknown>)[field];
const hasStyle = (id: unknown) => typeof id === 'string' && id !== '';
const clone = <T>(value: T): T => (typeof value === 'object' && value !== null ? (JSON.parse(JSON.stringify(value)) as T) : value);

async function copyBinding(node: Writable, ref: BaseNode, field: string): Promise<void> {
  const alias = (ref as { boundVariables?: Record<string, { id: string } | { id: string }[]> }).boundVariables?.[field];
  const id = Array.isArray(alias) ? alias[0]?.id : alias?.id;
  const current = (node as { boundVariables?: Record<string, unknown> }).boundVariables?.[field];
  if (id) {
    const variable = await figma.variables.getVariableByIdAsync(id);
    if (variable) node.setBoundVariable?.(field, variable);
  } else if (current) {
    node.setBoundVariable?.(field, null);
  }
}

async function copyFields(node: SceneNode, ref: BaseNode, fields: string[]): Promise<void> {
  const target = node as unknown as Writable;
  for (const field of fields) {
    if (!(field in node)) continue;
    const value = read(ref, field);
    if (value === undefined || value === figma.mixed) continue;
    target[field] = clone(value);
    if (BINDABLE.has(field)) await copyBinding(target, ref, field);
  }
}

/** Paints or effects with their style: re-apply the component's style, or its raw values without style. */
async function copyStyled(
  node: SceneNode,
  ref: BaseNode,
  valueField: 'fills' | 'strokes' | 'effects',
  styleField: 'fillStyleId' | 'strokeStyleId' | 'effectStyleId',
  setStyle: (id: string) => Promise<void>,
): Promise<void> {
  if (!(valueField in node)) return;
  const refStyle = read(ref, styleField);
  if (hasStyle(refStyle)) {
    await setStyle(refStyle as string);
    return;
  }
  const value = read(ref, valueField);
  if (value === figma.mixed) throw new AbideError('fix/unsupported');
  if (hasStyle(read(node, styleField))) await setStyle('');
  (node as unknown as Writable)[valueField] = clone(value);
}

async function loadFonts(node: TextNode, extra?: FontName): Promise<void> {
  try {
    const fonts = node.characters.length > 0 ? node.getRangeAllFontNames(0, node.characters.length) : [];
    await Promise.all([...fonts, ...(extra ? [extra] : [])].map((f) => figma.loadFontAsync(f)));
  } catch {
    throw new AbideError('fix/missing-font');
  }
}

async function resetTypography(node: SceneNode, ref: BaseNode): Promise<void> {
  if (node.type !== 'TEXT' || ref.type !== 'TEXT') return;
  const refStyle = ref.textStyleId;
  if (hasStyle(refStyle)) {
    await loadFonts(node);
    await node.setTextStyleIdAsync(refStyle as string);
    return;
  }
  if (ref.fontName === figma.mixed) throw new AbideError('fix/unsupported');
  await loadFonts(node, ref.fontName);
  if (hasStyle(node.textStyleId)) await node.setTextStyleIdAsync('');
  await copyFields(node, ref, ['fontName', 'fontSize', 'lineHeight', 'letterSpacing', 'paragraphSpacing', 'paragraphIndent', 'textCase', 'textDecoration']);
  for (const field of TEXT_BINDABLE) await copyBinding(node as unknown as Writable, ref, field);
}

const RADIUS = ['cornerRadius', 'topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius', 'cornerSmoothing'];
const SPACING = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'itemSpacing', 'counterAxisSpacing'];
const STROKE_SHAPE = ['strokeWeight', 'strokeTopWeight', 'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight', 'strokeAlign', 'dashPattern'];

type StyleSetters = {
  setFillStyleIdAsync(id: string): Promise<void>;
  setStrokeStyleIdAsync(id: string): Promise<void>;
  setEffectStyleIdAsync(id: string): Promise<void>;
};

async function resetGroup(node: SceneNode, ref: BaseNode, group: OverrideGroup): Promise<void> {
  const styled = node as SceneNode & StyleSetters;
  switch (group) {
    case 'radius':
      return copyFields(node, ref, RADIUS);
    case 'spacing':
      return copyFields(node, ref, SPACING);
    case 'opacity':
      return copyFields(node, ref, ['opacity']);
    case 'fill':
      if (node.type === 'TEXT') await loadFonts(node);
      return copyStyled(node, ref, 'fills', 'fillStyleId', (id) => styled.setFillStyleIdAsync(id));
    case 'stroke':
      await copyStyled(node, ref, 'strokes', 'strokeStyleId', (id) => styled.setStrokeStyleIdAsync(id));
      return copyFields(node, ref, STROKE_SHAPE);
    case 'effects':
      return copyStyled(node, ref, 'effects', 'effectStyleId', (id) => styled.setEffectStyleIdAsync(id));
    case 'typography':
      return resetTypography(node, ref);
  }
}

/** Restores the given override groups of an instance layer to its component's values. One undo step. */
export async function resetOverrides(nodeId: string, groups: string[]): Promise<void> {
  if (isReadOnly()) throw new AbideError('fix/read-only');
  const node = await figma.getNodeByIdAsync(nodeId);
  if (!node || node.type === 'DOCUMENT' || node.type === 'PAGE') throw new AbideError('fix/node-missing');
  const scene = node as SceneNode;
  const owner = overrideOwner(scene);
  const ref = owner ? await referenceNode(scene, owner, new AuditResolver()) : null;
  if (!ref) throw new AbideError('fix/reset-unavailable');
  for (const group of groups) if (isOverrideGroup(group)) await resetGroup(scene, ref, group);
  figma.commitUndo();
}
