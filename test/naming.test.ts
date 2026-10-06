import { describe, expect, it } from 'vitest';
import { matchNumber } from '../src/core/match';
import { byNameAffinity, nameAffinity, nameFamily } from '../src/core/naming';

describe('name tie-break', () => {
  it('knows what each property is expected to be named after', () => {
    expect(nameFamily('paddingLeft')).toBe('padding');
    expect(nameFamily('itemSpacing')).toBe('gap');
    expect(nameFamily('topLeftRadius')).toBe('radius');
    expect(nameFamily('fills', 'text-fill')).toBe('text');
    expect(nameFamily('fills', 'frame-fill')).toBe('fill');
    expect(nameFamily('strokes', 'stroke-color')).toBe('stroke');
    expect(nameFamily('opacity')).toBeNull();
  });

  it('prefers names of the property and penalises names of a rival use', () => {
    expect(nameAffinity('Padding/xs', 'padding')).toBe(1);
    expect(nameAffinity('Gap/2xs', 'padding')).toBe(-1);
    expect(nameAffinity('Space/8', 'padding')).toBe(0);
    // DS-Campo colours: content on a container vs the container itself.
    expect(nameAffinity('Alertas/Contenedor error', 'fill')).toBe(1);
    expect(nameAffinity('Alertas/En contenedor error', 'fill')).toBe(0);
    expect(nameAffinity('Alertas/En contenedor error', 'text')).toBe(0);
    expect(nameAffinity('Alertas/Contenedor error', 'text')).toBe(-1);
    expect(nameAffinity('Texto/En fondo', 'text')).toBe(0);
    expect(nameAffinity('Superficie/Fondo', 'text')).toBe(-1);
  });

  it('only reorders, keeping the original order among equals', () => {
    const names = ['Gap/2xs', 'Space/8', 'Padding/xs', 'Inset/8'];
    expect(byNameAffinity(names, (n) => n, 'padding')).toEqual(['Padding/xs', 'Inset/8', 'Space/8', 'Gap/2xs']);
    expect(byNameAffinity(names, (n) => n, null)).toEqual(names);
  });

  it('breaks ties in matching, never beating a closer value', () => {
    const c = (name: string, value: number) => ({ name, value, layer: 'semantic' as const });
    const candidates = [c('Gap/2xs', 8), c('Padding/xs', 8), c('Padding/sm', 12)];
    const order = (list: typeof candidates) => byNameAffinity(list, (x) => x.name, 'padding');
    const exact = matchNumber(8, candidates, { maxDistance: 4, order })!;
    expect(exact.candidate.name).toBe('Padding/xs');
    expect(exact.alternatives.map((a) => a.name)).toEqual(['Gap/2xs']);
    // 9 is closer to 8 than to 12: the gap token still wins over a farther padding.
    expect(matchNumber(9, [c('Gap/2xs', 8), c('Padding/sm', 12)], { maxDistance: 4, order })!.candidate.name).toBe('Gap/2xs');
  });
});
