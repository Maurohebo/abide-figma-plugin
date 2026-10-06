import { describe, expect, it } from 'vitest';
import { buildBrandIndex, identifyLogo, isBrandName, nameTokens, pathFingerprint, rankBrandCandidates } from '../src/core/brand';
import type { InvComponent, Inventory } from '../src/shared/inventory/schema';

// A wavy shape with enough points to be identifiable.
const shape = (scale: number, dx: number, dy: number) => {
  const pts = Array.from({ length: 16 }, (_, i) => [i * 10 * scale + dx, ((i % 3) * 7 + (i % 5)) * scale + dy]);
  return `M ${pts[0]!.join(' ')} ` + pts.slice(1).map((p) => `L ${p.join(' ')}`).join(' ') + ' Z';
};

describe('brand names', () => {
  it('detects brand words regardless of case, accents and separators', () => {
    expect(isBrandName('Logo Seguros Bolívar')).toBe(true);
    expect(isBrandName('logo-sb.png')).toBe(true);
    expect(isBrandName('Isotipo')).toBe(true);
    expect(isBrandName('Tipo=Marca, Tamaño=xs')).toBe(false);
    expect(isBrandName('Catalog')).toBe(false);
    expect(isBrandName('Icon/logout')).toBe(false);
    expect(isBrandName('logoBolivar')).toBe(true);
  });

  it('tokenizes without accents', () => {
    expect(nameTokens('Logo Seguros Bolívar')).toEqual(['logo', 'seguros', 'bolivar']);
  });
});

describe('pathFingerprint', () => {
  it('is the same for a scaled and moved copy of a path', () => {
    expect(pathFingerprint(shape(1, 0, 0))).toBe(pathFingerprint(shape(3.5, 120, -40)));
  });

  it('differs for different shapes', () => {
    expect(pathFingerprint(shape(1, 0, 0))).not.toBe(pathFingerprint(shape(1, 0, 0).replace('L 50', 'L 52')));
  });

  it('ignores simple shapes that would match unrelated artwork', () => {
    expect(pathFingerprint('M 0 0 L 10 0 L 10 10 L 0 10 Z')).toBeNull();
  });
});

describe('rankBrandCandidates', () => {
  const logos = [
    { key: 'a', name: 'Logo Jelpit · Estilo=Horizontal', aspect: 4 },
    { key: 'b', name: 'Logo Seguros Bolívar · Estilo=Horizontal', aspect: 3.5 },
    { key: 'c', name: 'Logo Seguros Bolívar · Estilo=Isotipo', aspect: 1 },
  ];

  it('prefers the identified logo', () => {
    expect(rankBrandCandidates('Group 12', 1, logos, 'a')[0]!.key).toBe('a');
  });

  it('uses brand words, then proportions', () => {
    expect(rankBrandCandidates('logo-seguros-bolivar.png', 1.1, logos).map((l) => l.key)).toEqual(['c', 'b', 'a']);
    expect(rankBrandCandidates('logo bolivar', 3.4, logos).map((l) => l.key)).toEqual(['b', 'c', 'a']);
  });
});

describe('buildBrandIndex', () => {
  const inventory = (components: InvComponent[]) => ({ components, includesUnpublished: false }) as unknown as Inventory;
  const set: InvComponent = { key: 'set', name: 'Logo Marca', kind: 'COMPONENT_SET', published: true };
  const variant = (key: string, brand?: InvComponent['brand']): InvComponent => ({
    key, name: `Estilo=${key}`, kind: 'COMPONENT', published: true, setKey: 'set', brand,
  });

  it('uses the logos marked at registration, without the excluded ones', () => {
    const index = buildBrandIndex(inventory([
      set,
      variant('h', { aspect: 3, paths: ['p1', 'p2'], images: [] }),
      variant('iso', { aspect: 1, paths: ['p1'], images: [] }),
      variant('x', { aspect: 1, paths: ['p3'], images: [], excluded: true }),
    ]));
    expect(index.logos.map((l) => l.name)).toEqual(['Logo Marca · Estilo=h', 'Logo Marca · Estilo=iso']);
    expect([...index.keys].sort()).toEqual(['h', 'iso', 'set']);
    // Most shared paths wins; on a tie, the closest proportions.
    expect(identifyLogo(index, ['p1', 'p2'], [], 1)).toBe('h');
    expect(identifyLogo(index, ['p1'], [], 1)).toBe('iso');
    expect(identifyLogo(index, ['p3'], [], 1)).toBeUndefined();
  });

  it('falls back to names for inventories registered before logo detection', () => {
    const alert: InvComponent = { key: 'alert', name: 'Alerta emergente venta', kind: 'COMPONENT_SET', published: true };
    const index = buildBrandIndex(inventory([
      set,
      variant('h'),
      { key: 'b', name: 'Button', kind: 'COMPONENT', published: true },
      alert,
      // A variant value mentioning "Logo" does not make an alert a logo.
      { key: 'alert-logo', name: 'Tipo=Logo, Imagen flotante=True', kind: 'COMPONENT', published: true, setKey: 'alert' },
    ]));
    expect(index.logos.map((l) => l.key)).toEqual(['h']);
  });
});
