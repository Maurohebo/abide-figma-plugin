import { describe, expect, it } from 'vitest';
import type { AuditSummary, Finding } from '../src/shared/findings';
import { shiftSummary } from '../src/ui/lib/summary';

const summary: AuditSummary = {
  scope: 'page',
  checked: 100,
  checkedByRule: {},
  errors: 10,
  warnings: 4,
  ignored: 0,
  score: 88,
  byRule: { 'color/raw': { errors: 10, warnings: 0 }, 'component/override': { errors: 0, warnings: 4 } },
  byCategory: { color: { errors: 10, warnings: 0 }, components: { errors: 0, warnings: 4 } },
  nodesVisited: 50,
  pagesVisited: 1,
  durationMs: 10,
  cancelled: false,
  rulesRun: [],
  rulesSkipped: [],
  rulesDisabled: [],
};
const finding = (ruleId: Finding['ruleId'], category: Finding['category'], severity: Finding['severity']) =>
  ({ ruleId, category, severity }) as Finding;

describe('shiftSummary', () => {
  it('removes fixed errors and recomputes the score', () => {
    const next = shiftSummary(summary, [finding('color/raw', 'color', 'error'), finding('color/raw', 'color', 'error')], -1);
    expect(next).toMatchObject({ errors: 8, score: 90, byRule: { 'color/raw': { errors: 8 } } });
  });

  it('moves warnings to and from the ignored count', () => {
    const ignored = shiftSummary(summary, [finding('component/override', 'components', 'warning')], -1, 1);
    expect(ignored).toMatchObject({ warnings: 3, ignored: 1 });
    const restored = shiftSummary(ignored, [finding('component/override', 'components', 'warning')], 1, -1);
    expect(restored).toMatchObject({ warnings: 4, ignored: 0, score: 88 });
  });

  it('drops categories that reach zero', () => {
    const fixes = Array.from({ length: 4 }, () => finding('component/override', 'components', 'warning'));
    expect(shiftSummary(summary, fixes, -1).byCategory.components).toBeUndefined();
  });
});
