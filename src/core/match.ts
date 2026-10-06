import type { Layer, RGBA } from '../shared/inventory/schema';
import { colorDistance, rgbToOklab, sameColor8bit, type Oklab } from './color';

export interface MatchResult<T> {
  match: 'exact' | 'nearest';
  candidate: T;
  distance: number;
  /** Other candidates as good as `candidate` (same layer preference). */
  alternatives: T[];
}

export interface MatchOptions<T = unknown> {
  /** Upper bound for "nearest" suggestions; beyond it nothing is suggested. */
  maxDistance: number;
  /** When set, candidates in this layer win over others with the same quality. */
  preferLayer?: Layer | null;
  /** Orders candidates of the same quality (e.g. by name, see core/naming); stable. */
  order?: (candidates: T[]) => T[];
}

interface Scored<T> {
  candidate: T;
  distance: number;
  exact: boolean;
}

const EPSILON = 1e-9;

function preferred<T extends { layer: Layer }>(list: Scored<T>[], layer: Layer | null | undefined): Scored<T>[] {
  if (!layer) return list;
  const inLayer = list.filter((s) => s.candidate.layer === layer);
  return inLayer.length > 0 ? inLayer : list;
}

/** Exact match first (preferring `preferLayer`); otherwise the nearest one within `maxDistance`. */
export function bestMatch<T extends { layer: Layer }>(scored: Scored<T>[], opts: MatchOptions<T>): MatchResult<T> | null {
  const ordered = (list: Scored<T>[]) => (opts.order ? opts.order(list.map((s) => s.candidate)) : list.map((s) => s.candidate));
  const exact = preferred(
    scored.filter((s) => s.exact),
    opts.preferLayer,
  );
  if (exact.length > 0) {
    const [first, ...rest] = ordered(exact);
    return { match: 'exact', candidate: first!, distance: 0, alternatives: rest };
  }

  const near = preferred(
    scored.filter((s) => s.distance <= opts.maxDistance),
    opts.preferLayer,
  );
  if (near.length === 0) return null;
  const min = Math.min(...near.map((s) => s.distance));
  const best = near.filter((s) => s.distance - min <= EPSILON);
  const [first, ...rest] = ordered(best);
  return { match: 'nearest', candidate: first!, distance: min, alternatives: rest };
}

export interface ColorCandidate {
  rgba: RGBA;
  /** Precomputed OKLab of `rgba`; computed on the fly when missing. */
  lab?: Oklab;
  layer: Layer;
}

export function matchColor<T extends ColorCandidate>(target: RGBA, candidates: T[], opts: MatchOptions<T>): MatchResult<T> | null {
  const targetLab = rgbToOklab(target);
  return bestMatch(
    candidates.map((candidate) => ({
      candidate,
      exact: sameColor8bit(target, candidate.rgba),
      distance: colorDistance(target, candidate.rgba, targetLab, candidate.lab ?? rgbToOklab(candidate.rgba)),
    })),
    opts,
  );
}

export interface NumberCandidate {
  value: number;
  layer: Layer;
}

/** Numbers match exactly when equal to 1/100 px (Figma's display precision). */
export function matchNumber<T extends NumberCandidate>(target: number, candidates: T[], opts: MatchOptions<T>): MatchResult<T> | null {
  return bestMatch(
    candidates.map((candidate) => ({
      candidate,
      exact: Math.round(target * 100) === Math.round(candidate.value * 100),
      distance: Math.abs(target - candidate.value),
    })),
    opts,
  );
}
