/**
 * Compliance score 0..100: share of checked properties without findings,
 * where a warning costs half an error. null when nothing was checked.
 */
export function complianceScore(checked: number, errors: number, warnings: number): number | null {
  if (checked <= 0) return null;
  const penalty = errors + warnings * 0.5;
  const score = ((checked - penalty) / checked) * 100;
  return Math.max(0, Math.min(100, Math.round(score)));
}
