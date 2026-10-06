import { describe, expect, it } from 'vitest';
import { overrideFieldsOf, overrideGroups } from '../src/core/overrides';
import { fieldKind } from '../src/core/scopes';
import { matchTextStyle, sameTextProps, type TextProps } from '../src/core/typography';
import type { InvStyle } from '../src/shared/inventory/schema';
import { translate } from '../src/ui/i18n';

const text = (p: Partial<TextProps>): TextProps => ({
  fontFamily: 'Source Code Pro',
  fontStyle: 'Regular',
  fontSize: 16,
  lineHeight: { unit: 'PIXELS', value: 24 },
  letterSpacing: { unit: 'PERCENT', value: 0 },
  ...p,
});
const style = (name: string, p: Partial<TextProps>): InvStyle => ({ key: name, name, type: 'TEXT', published: true, summary: { kind: 'text', ...text(p) } });

describe('text style matching', () => {
  const styles = [style('Body/Regular Sm', {}), style('Body/Bold Sm', { fontStyle: 'Bold' }), style('Body/Regular Md', { fontSize: 18, lineHeight: { unit: 'PIXELS', value: 28 } })];

  it('treats equivalent line heights as equal', () => {
    expect(sameTextProps(text({ lineHeight: { unit: 'PERCENT', value: 150 } }), text({}))).toBe(true);
    expect(sameTextProps(text({ letterSpacing: { unit: 'PIXELS', value: 0 } }), text({}))).toBe(true);
  });

  it('finds the exact style', () => {
    expect(matchTextStyle(text({ fontStyle: 'Bold' }), styles, 4)).toMatchObject({ match: 'exact', candidate: { name: 'Body/Bold Sm' } });
  });

  it('suggests the nearest size in the same family', () => {
    const r = matchTextStyle(text({ fontSize: 17, lineHeight: { unit: 'PIXELS', value: 26 } }), styles, 4);
    expect(r?.match).toBe('nearest');
    expect(['Body/Regular Sm', 'Body/Regular Md']).toContain(r?.candidate.name);
  });

  it('never suggests another family', () => {
    expect(matchTextStyle(text({ fontFamily: 'Arial' }), styles, 10)).toBeNull();
  });
});

describe('overrides', () => {
  it('groups visual overrides and ignores content, size and visibility', () => {
    expect(overrideGroups(['characters', 'width', 'visible', 'topLeftRadius', 'fills', 'fontSize'])).toEqual(['fill', 'radius', 'typography']);
    expect(overrideGroups(['characters', 'name'])).toEqual([]);
  });

  it('maps bindable fields to override fields', () => {
    expect(overrideFieldsOf('fontWeight')).toContain('fontName');
    expect(overrideFieldsOf('strokeTopWeight')).toContain('stokeTopWeight');
  });
});

describe('field kinds', () => {
  it('classifies bound fields for scope checks', () => {
    expect(fieldKind('fills', 'TEXT')).toBe('text-fill');
    expect(fieldKind('paddingLeft', 'FRAME')).toBe('gap');
    expect(fieldKind('effect.color', 'FRAME')).toBe('effect-color');
    expect(fieldKind('visible', 'FRAME')).toBeNull();
  });
});

describe('translated list params', () => {
  it('expands t: params and falls back to the last key segment', () => {
    expect(translate('es', 'finding.component/override.root', { component: 'Boton', groups: 't:group.radius,group.fill' })).toBe(
      '«Boton» modificado: radio, relleno',
    );
    expect(translate('en', 'finding.effects/raw', { effects: 't:effect.DROP_SHADOW,effect.NOISE' })).toBe('Drop shadow, NOISE without effect style');
  });
});
