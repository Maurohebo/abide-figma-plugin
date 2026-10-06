/**
 * Groups of visual properties that should not be changed locally on an
 * instance of a design system component (variants and component properties
 * are the supported way to change them). Content, size, position and
 * visibility changes are normal instance usage and are not listed.
 */
export type OverrideGroup = 'radius' | 'spacing' | 'fill' | 'stroke' | 'effects' | 'typography' | 'opacity';

export const OVERRIDE_GROUPS: OverrideGroup[] = ['fill', 'stroke', 'radius', 'spacing', 'typography', 'effects', 'opacity'];

const GROUP_OF: Record<string, OverrideGroup> = {
  cornerRadius: 'radius',
  topLeftRadius: 'radius',
  topRightRadius: 'radius',
  bottomLeftRadius: 'radius',
  bottomRightRadius: 'radius',
  cornerSmoothing: 'radius',
  paddingLeft: 'spacing',
  paddingRight: 'spacing',
  paddingTop: 'spacing',
  paddingBottom: 'spacing',
  itemSpacing: 'spacing',
  counterAxisSpacing: 'spacing',
  fills: 'fill',
  fillStyleId: 'fill',
  backgrounds: 'fill',
  backgroundStyleId: 'fill',
  strokes: 'stroke',
  strokeStyleId: 'stroke',
  strokeWeight: 'stroke',
  strokeTopWeight: 'stroke',
  stokeTopWeight: 'stroke', // sic: Figma's NodeChangeProperty spelling
  strokeBottomWeight: 'stroke',
  strokeLeftWeight: 'stroke',
  strokeRightWeight: 'stroke',
  strokeAlign: 'stroke',
  dashPattern: 'stroke',
  effects: 'effects',
  effectStyleId: 'effects',
  fontName: 'typography',
  fontSize: 'typography',
  lineHeight: 'typography',
  letterSpacing: 'typography',
  paragraphSpacing: 'typography',
  paragraphIndent: 'typography',
  textStyleId: 'typography',
  textCase: 'typography',
  textDecoration: 'typography',
  opacity: 'opacity',
};

/** Override fields that change how a component looks (the keys of the groups). */
export const VISUAL_OVERRIDE_FIELDS: ReadonlySet<string> = new Set(Object.keys(GROUP_OF));

export function isOverrideGroup(value: string): value is OverrideGroup {
  return (OVERRIDE_GROUPS as string[]).includes(value);
}

/** Visual groups touched by a set of overridden fields, in display order. */
export function overrideGroups(fields: Iterable<string>): OverrideGroup[] {
  const found = new Set<OverrideGroup>();
  for (const field of fields) {
    const group = GROUP_OF[field];
    if (group) found.add(group);
  }
  return OVERRIDE_GROUPS.filter((g) => found.has(g));
}

/** Override fields Figma may report for a bindable field (font family/style/weight all live in fontName). */
export function overrideFieldsOf(field: string): string[] {
  if (field === 'fontFamily' || field === 'fontStyle' || field === 'fontWeight') return ['fontName', field];
  if (field === 'strokeTopWeight') return ['stokeTopWeight', 'strokeTopWeight'];
  if (field.endsWith('Radius')) return [field, 'cornerRadius'];
  return [field];
}
