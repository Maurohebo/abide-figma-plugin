import { fieldKind, type PropertyKind } from '../../core/scopes';
import type { PropertyRef } from '../../shared/findings';

/** One variable bound to one property of a node. */
export interface Binding {
  /** Bindable field ('fills', 'paddingLeft', 'fontSize', 'effect.radius'...). */
  field: string;
  /** Field reported in instance overrides. */
  overrideField: string;
  kind: PropertyKind | null;
  aliasId: string;
  property: PropertyRef;
}

type AliasLike = { id?: string } | undefined;
type WithBindings = { boundVariables?: Record<string, AliasLike | AliasLike[]> };

const HANDLED_SEPARATELY = new Set(['fills', 'strokes', 'effects', 'layoutGrids', 'textRangeFills', 'componentProperties']);
const TEXT_FIELDS = new Set(['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'letterSpacing', 'lineHeight', 'paragraphSpacing', 'paragraphIndent']);

const hasStyle = (id: unknown) => typeof id === 'string' && id !== '';

function textFieldBinding(node: SceneNode, field: string, id: string, range?: [number, number]): Binding {
  const overrideField = field === 'fontFamily' || field === 'fontStyle' || field === 'fontWeight' ? 'fontName' : field;
  return { field, overrideField, kind: fieldKind(field, node.type), aliasId: id, property: { field, range } };
}

/** Typography bindings of ranges without a text style (a text style owns the variables it uses). */
function textBindings(node: TextNode, out: Binding[]): void {
  if (hasStyle(node.textStyleId)) return;
  const segments = node.getStyledTextSegments(['textStyleId', 'boundVariables']);
  const whole = segments.length === 1;
  for (const segment of segments) {
    if (hasStyle(segment.textStyleId)) continue;
    for (const [field, alias] of Object.entries((segment.boundVariables ?? {}) as Record<string, AliasLike>)) {
      if (TEXT_FIELDS.has(field) && alias?.id) {
        out.push(textFieldBinding(node, field, alias.id, whole ? undefined : [segment.start, segment.end]));
      }
    }
  }
}

function paintBindings(node: SceneNode, field: 'fills' | 'strokes', out: Binding[]): void {
  if (!(field in node)) return;
  // A colour style owns its paints' variables.
  const styleId = (node as unknown as Record<string, unknown>)[field === 'fills' ? 'fillStyleId' : 'strokeStyleId'];
  if (hasStyle(styleId)) return;
  const kind = fieldKind(field, node.type);
  const push = (paints: readonly Paint[], range?: [number, number]) =>
    paints.forEach((paint, index) => {
      const solid = (paint as SolidPaint).boundVariables?.color;
      if (solid?.id) out.push({ field, overrideField: field, kind, aliasId: solid.id, property: { field, index, range } });
      if ('gradientStops' in paint) {
        paint.gradientStops.forEach((s, stop) => {
          const alias = s.boundVariables?.color;
          if (alias?.id) out.push({ field, overrideField: field, kind, aliasId: alias.id, property: { field, index, stop, range } });
        });
      }
    });
  const paints = (node as unknown as Record<typeof field, readonly Paint[] | PluginAPI['mixed']>)[field];
  if (paints !== figma.mixed) push(paints);
  else if (node.type === 'TEXT' && field === 'fills') {
    for (const segment of node.getStyledTextSegments(['fills', 'fillStyleId'])) {
      if (!hasStyle(segment.fillStyleId)) push(segment.fills, [segment.start, segment.end]);
    }
  }
}

/**
 * Variables bound by the layer itself: node fields, paints (incl. gradient stops and
 * text ranges), typography and effects. Variables that come from an applied style
 * are left out: the style is what the layer uses, and it is checked as a style.
 */
export function collectBindings(node: SceneNode): Binding[] {
  const out: Binding[] = [];
  const bound = (node as WithBindings).boundVariables ?? {};
  for (const [field, value] of Object.entries(bound)) {
    if (HANDLED_SEPARATELY.has(field) || (node.type === 'TEXT' && TEXT_FIELDS.has(field))) continue;
    const aliases = Array.isArray(value) ? value : [value];
    const seen = new Set<string>();
    for (const alias of aliases) {
      if (!alias?.id || seen.has(alias.id)) continue;
      seen.add(alias.id);
      out.push({ field, overrideField: field, kind: fieldKind(field, node.type), aliasId: alias.id, property: { field } });
    }
  }
  if (node.type === 'TEXT') textBindings(node, out);
  paintBindings(node, 'fills', out);
  paintBindings(node, 'strokes', out);
  if ('effects' in node && !hasStyle(node.effectStyleId)) {
    node.effects.forEach((effect, index) => {
      const bv = (effect as WithBindings).boundVariables ?? {};
      for (const [field, alias] of Object.entries(bv)) {
        const id = Array.isArray(alias) ? alias[0]?.id : alias?.id;
        if (id) {
          out.push({
            field: 'effects',
            overrideField: 'effects',
            kind: fieldKind(`effect.${field}`, node.type),
            aliasId: id,
            property: { field: 'effects', index },
          });
        }
      }
    });
  }
  return out;
}
