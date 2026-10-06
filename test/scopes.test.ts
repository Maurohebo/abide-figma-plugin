import { describe, expect, it } from 'vitest';
import { fillKindForNodeType, scopeAllows } from '../src/core/scopes';

describe('scopes', () => {
  it('maps node types to fill kinds', () => {
    expect(fillKindForNodeType('TEXT')).toBe('text-fill');
    expect(fillKindForNodeType('INSTANCE')).toBe('frame-fill');
    expect(fillKindForNodeType('RECTANGLE')).toBe('shape-fill');
  });

  it('allows ALL_SCOPES and ALL_FILLS where relevant', () => {
    expect(scopeAllows(['ALL_SCOPES'], 'stroke-color')).toBe(true);
    expect(scopeAllows(['ALL_FILLS'], 'text-fill')).toBe(true);
    expect(scopeAllows(['ALL_FILLS'], 'stroke-color')).toBe(false);
  });

  it('rejects a text colour on a border', () => {
    expect(scopeAllows(['TEXT_FILL'], 'stroke-color')).toBe(false);
    expect(scopeAllows([], 'frame-fill')).toBe(false);
  });
});
