import { describe, expect, it } from 'vitest';
import { compactProfile, findingSeverity, resolveProfile } from '../src/shared/config';

describe('profiles', () => {
  it('layers file over system over defaults, field by field', () => {
    const p = resolveProfile(
      { rules: { 'component/override': { severity: 'error' }, 'color/raw': { enabled: false } }, thresholds: { spacing: 2 } },
      { rules: { 'color/raw': { enabled: true } }, thresholds: { color: 0.05 } },
    );
    expect(p.rules['component/override']).toEqual({ enabled: true, severity: 'error', source: 'system' });
    expect(p.rules['color/raw']).toEqual({ enabled: true, severity: 'error', source: 'document' });
    expect(p.rules['radius/raw']).toEqual({ enabled: true, severity: 'error', source: 'default' });
    expect(p.thresholds).toMatchObject({ spacing: 2, color: 0.05, radius: 4 });
  });

  it('lowers every finding of a rule set to warning, but keeps exceptions when raising one', () => {
    expect(findingSeverity('color/raw', { enabled: true, severity: 'warning' }, undefined)).toBe('warning');
    expect(findingSeverity('component/detached', { enabled: true, severity: 'warning' }, 'error')).toBe('warning');
    expect(findingSeverity('component/override', { enabled: true, severity: 'error' }, undefined)).toBe('error');
    // A requested instance stays a warning even if detachments are errors.
    expect(findingSeverity('component/detached', { enabled: true, severity: 'error' }, 'warning')).toBe('warning');
    // Unchanged warning rule: an explicit error stays an error.
    expect(findingSeverity('tokens/scope-mismatch', { enabled: true, severity: 'warning' }, 'error')).toBe('error');
  });

  it('compacts to what it changes', () => {
    expect(compactProfile({ rules: { 'color/raw': {} }, thresholds: {} })).toBeNull();
    expect(compactProfile({ rules: { 'color/raw': { enabled: false, severity: undefined } }, thresholds: { color: Number.NaN, spacing: 3 } })).toEqual({
      rules: { 'color/raw': { enabled: false } },
      thresholds: { spacing: 3 },
    });
  });
});
