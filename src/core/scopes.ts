import type { VariableScopeName } from '../shared/scopes';

/** Kind of property a variable is (or would be) bound to, as far as scopes are concerned. */
export type PropertyKind =
  | 'frame-fill'
  | 'shape-fill'
  | 'text-fill'
  | 'stroke-color'
  | 'effect-color'
  | 'gap'
  | 'corner-radius'
  | 'stroke-width'
  | 'width-height'
  | 'opacity'
  | 'effect-float'
  | 'font-family'
  | 'font-style'
  | 'font-weight'
  | 'font-size'
  | 'line-height'
  | 'letter-spacing'
  | 'paragraph-spacing'
  | 'paragraph-indent'
  | 'text-content';

/** Scopes that make a variable eligible for each property kind (ALL_SCOPES covers everything). */
const SCOPES_FOR: Record<PropertyKind, VariableScopeName[]> = {
  'frame-fill': ['ALL_SCOPES', 'ALL_FILLS', 'FRAME_FILL'],
  'shape-fill': ['ALL_SCOPES', 'ALL_FILLS', 'SHAPE_FILL'],
  'text-fill': ['ALL_SCOPES', 'ALL_FILLS', 'TEXT_FILL'],
  'stroke-color': ['ALL_SCOPES', 'STROKE_COLOR'],
  'effect-color': ['ALL_SCOPES', 'EFFECT_COLOR'],
  gap: ['ALL_SCOPES', 'GAP'],
  'corner-radius': ['ALL_SCOPES', 'CORNER_RADIUS'],
  'stroke-width': ['ALL_SCOPES', 'STROKE_FLOAT'],
  'width-height': ['ALL_SCOPES', 'WIDTH_HEIGHT'],
  opacity: ['ALL_SCOPES', 'OPACITY'],
  'effect-float': ['ALL_SCOPES', 'EFFECT_FLOAT'],
  'font-family': ['ALL_SCOPES', 'FONT_FAMILY'],
  'font-style': ['ALL_SCOPES', 'FONT_STYLE'],
  'font-weight': ['ALL_SCOPES', 'FONT_WEIGHT'],
  'font-size': ['ALL_SCOPES', 'FONT_SIZE'],
  'line-height': ['ALL_SCOPES', 'LINE_HEIGHT'],
  'letter-spacing': ['ALL_SCOPES', 'LETTER_SPACING'],
  'paragraph-spacing': ['ALL_SCOPES', 'PARAGRAPH_SPACING'],
  'paragraph-indent': ['ALL_SCOPES', 'PARAGRAPH_INDENT'],
  'text-content': ['ALL_SCOPES', 'TEXT_CONTENT'],
};

export function scopeAllows(scopes: readonly string[], kind: PropertyKind): boolean {
  const allowed = SCOPES_FOR[kind];
  return scopes.some((s) => (allowed as string[]).includes(s));
}

const FRAME_LIKE = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'SECTION']);

/** Figma distinguishes frame, shape and text fills when filtering variables by scope. */
export function fillKindForNodeType(nodeType: string): PropertyKind {
  if (nodeType === 'TEXT') return 'text-fill';
  if (FRAME_LIKE.has(nodeType)) return 'frame-fill';
  return 'shape-fill';
}

const FIELD_KIND: Record<string, PropertyKind> = {
  strokes: 'stroke-color',
  paddingLeft: 'gap',
  paddingRight: 'gap',
  paddingTop: 'gap',
  paddingBottom: 'gap',
  itemSpacing: 'gap',
  counterAxisSpacing: 'gap',
  gridRowGap: 'gap',
  gridColumnGap: 'gap',
  cornerRadius: 'corner-radius',
  topLeftRadius: 'corner-radius',
  topRightRadius: 'corner-radius',
  bottomLeftRadius: 'corner-radius',
  bottomRightRadius: 'corner-radius',
  strokeWeight: 'stroke-width',
  strokeTopWeight: 'stroke-width',
  strokeRightWeight: 'stroke-width',
  strokeBottomWeight: 'stroke-width',
  strokeLeftWeight: 'stroke-width',
  width: 'width-height',
  height: 'width-height',
  minWidth: 'width-height',
  maxWidth: 'width-height',
  minHeight: 'width-height',
  maxHeight: 'width-height',
  opacity: 'opacity',
  fontFamily: 'font-family',
  fontStyle: 'font-style',
  fontWeight: 'font-weight',
  fontSize: 'font-size',
  lineHeight: 'line-height',
  letterSpacing: 'letter-spacing',
  paragraphSpacing: 'paragraph-spacing',
  paragraphIndent: 'paragraph-indent',
  characters: 'text-content',
  'effect.color': 'effect-color',
  'effect.radius': 'effect-float',
  'effect.spread': 'effect-float',
  'effect.offsetX': 'effect-float',
  'effect.offsetY': 'effect-float',
};

/** Property kind of a bound field, for scope checks; null for fields scopes don't govern (visibility, grids...). */
export function fieldKind(field: string, nodeType: string): PropertyKind | null {
  if (field === 'fills') return fillKindForNodeType(nodeType);
  return FIELD_KIND[field] ?? null;
}
