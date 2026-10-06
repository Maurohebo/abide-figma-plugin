import { describe, expect, it } from 'vitest';
import { complianceScore } from '../src/core/score';
import { chunkString, fnv1a, randomId } from '../src/core/text';

describe('complianceScore', () => {
  it('is null when nothing was checked', () => {
    expect(complianceScore(0, 0, 0)).toBeNull();
  });

  it('weights warnings at half an error and clamps', () => {
    expect(complianceScore(100, 10, 10)).toBe(85);
    expect(complianceScore(10, 20, 0)).toBe(0);
    expect(complianceScore(10, 0, 0)).toBe(100);
  });
});

describe('text helpers', () => {
  it('chunks and rejoins strings', () => {
    const s = 'x'.repeat(250);
    const chunks = chunkString(s, 100);
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 50]);
    expect(chunks.join('')).toBe(s);
    expect(chunkString('', 10)).toEqual(['']);
  });

  it('hashes deterministically', () => {
    expect(fnv1a('abc')).toBe(fnv1a('abc'));
    expect(fnv1a('abc')).not.toBe(fnv1a('abd'));
    expect(fnv1a('')).toBe('811c9dc5');
  });

  it('creates v4-shaped ids', () => {
    expect(randomId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
