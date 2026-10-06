import type { PropertyRef } from '../../shared/findings';
import type { FixRequest, FixResult } from '../../shared/messages';
import { isReadOnly } from '../env';
import { AbideError } from '../errors';
import { Slicer } from '../scheduler';

const BINDABLE_FIELDS = new Set<string>([
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'itemSpacing',
  'counterAxisSpacing',
  'gridRowGap',
  'gridColumnGap',
  'cornerRadius',
  'topLeftRadius',
  'topRightRadius',
  'bottomLeftRadius',
  'bottomRightRadius',
  'strokeWeight',
  'strokeTopWeight',
  'strokeRightWeight',
  'strokeBottomWeight',
  'strokeLeftWeight',
  'opacity',
]);
const CORNERS = ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius'] as const;

class Library {
  private readonly variables = new Map<string, Promise<Variable>>();
  private readonly styles = new Map<string, Promise<BaseStyle>>();

  /** Library variables are imported by key; local ones (auditing the system file itself) are found by key. */
  variable(key: string): Promise<Variable> {
    let cached = this.variables.get(key);
    if (!cached) {
      cached = figma.variables.importVariableByKeyAsync(key).catch(async () => {
        const local = (await figma.variables.getLocalVariablesAsync()).find((v) => v.key === key);
        if (!local) throw new AbideError('fix/import-failed');
        return local;
      });
      this.variables.set(key, cached);
    }
    return cached;
  }

  style(key: string): Promise<BaseStyle> {
    let cached = this.styles.get(key);
    if (!cached) {
      cached = figma.importStyleByKeyAsync(key).catch(async () => {
        const local = (await figma.getLocalTextStylesAsync()).find((s) => s.key === key);
        if (!local) throw new AbideError('fix/import-failed');
        return local;
      });
      this.styles.set(key, cached);
    }
    return cached;
  }
}

async function loadFonts(node: TextNode, range?: [number, number]): Promise<void> {
  const [start, end] = range ?? [0, node.characters.length];
  if (end <= start) return;
  try {
    await Promise.all(node.getRangeAllFontNames(start, end).map((font) => figma.loadFontAsync(font)));
  } catch {
    throw new AbideError('fix/missing-font');
  }
}

/** Returns a copy of `paints` with the paint (or gradient stop) at the finding's position bound to `variable`. */
function rebindPaints(paints: readonly Paint[], property: PropertyRef, variable: Variable): Paint[] {
  const copy = [...paints];
  const paint = property.index !== undefined ? copy[property.index] : undefined;
  if (!paint) throw new AbideError('fix/changed');
  if (property.stop === undefined) {
    if (paint.type !== 'SOLID') throw new AbideError('fix/changed');
    copy[property.index!] = figma.variables.setBoundVariableForPaint(paint, 'color', variable);
  } else {
    if (!('gradientStops' in paint) || !paint.gradientStops[property.stop]) throw new AbideError('fix/changed');
    const alias = figma.variables.createVariableAlias(variable);
    const gradientStops = paint.gradientStops.map((s, i) => (i === property.stop ? { ...s, boundVariables: { color: alias } } : s));
    copy[property.index!] = { ...paint, gradientStops };
  }
  return copy;
}

async function applyPaint(node: SceneNode, property: PropertyRef, variable: Variable): Promise<void> {
  const field = property.field as 'fills' | 'strokes';
  if (!(field in node)) throw new AbideError('fix/changed');
  if (node.type === 'TEXT') await loadFonts(node, property.range);
  if (property.range && node.type === 'TEXT') {
    const [start, end] = property.range;
    const paints = node.getRangeFills(start, end);
    if (paints === figma.mixed) throw new AbideError('fix/changed');
    node.setRangeFills(start, end, rebindPaints(paints, property, variable));
    return;
  }
  const target = node as SceneNode & Record<'fills' | 'strokes', readonly Paint[] | PluginAPI['mixed']>;
  const paints = target[field];
  if (paints === figma.mixed) throw new AbideError('fix/changed');
  target[field] = rebindPaints(paints, property, variable);
}

async function applyOne(item: FixRequest, library: Library): Promise<void> {
  const node = await figma.getNodeByIdAsync(item.nodeId);
  if (!node || node.type === 'DOCUMENT' || node.type === 'PAGE') throw new AbideError('fix/node-missing');
  const scene = node as SceneNode;
  const { property, target } = item;

  if (target.kind === 'style') {
    if (scene.type !== 'TEXT' || property.field !== 'textStyleId') throw new AbideError('fix/unsupported');
    const style = await library.style(target.key);
    if (style.type !== 'TEXT') throw new AbideError('fix/unsupported');
    await loadFonts(scene, property.range);
    try {
      await figma.loadFontAsync((style as TextStyle).fontName);
    } catch {
      throw new AbideError('fix/missing-font');
    }
    if (property.range) await scene.setRangeTextStyleIdAsync(property.range[0], property.range[1], style.id);
    else await scene.setTextStyleIdAsync(style.id);
    return;
  }

  const variable = await library.variable(target.key);
  if (property.field === 'fills' || property.field === 'strokes') {
    await applyPaint(scene, property, variable);
    return;
  }
  if (!BINDABLE_FIELDS.has(property.field) || !('setBoundVariable' in scene)) throw new AbideError('fix/unsupported');
  // A uniform radius is bound on the four corners, as Figma's UI does.
  const fields = property.field === 'cornerRadius' && 'topLeftRadius' in scene ? CORNERS : [property.field];
  for (const field of fields) scene.setBoundVariable(field as VariableBindableNodeField, variable);
}

/** Applies suggestions; each call is one undo step (⌘Z reverts it in Figma). */
export async function applyFixes(items: FixRequest[]): Promise<FixResult> {
  if (isReadOnly()) throw new AbideError('fix/read-only');
  const library = new Library();
  const slicer = new Slicer();
  const result: FixResult = { applied: [], failed: [] };
  for (const item of items) {
    try {
      await applyOne(item, library);
      result.applied.push(item.findingId);
    } catch (error) {
      console.warn('[abide] fix failed', item, error);
      result.failed.push({ findingId: item.findingId, code: error instanceof AbideError ? error.code : 'fix/failed' });
    }
    await slicer.maybeYield();
  }
  if (result.applied.length > 0) figma.commitUndo();
  return result;
}
