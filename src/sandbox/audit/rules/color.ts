import { rgbaToHex } from '../../../core/color';
import { colorCandidates } from '../../../core/inventory-index';
import { matchColor } from '../../../core/match';
import { fillKindForNodeType, type PropertyKind } from '../../../core/scopes';
import type { PropertyRef, Suggestion, ValueRef } from '../../../shared/findings';
import type { RGBA } from '../../../shared/inventory/schema';
import { RULES } from '../../../shared/rules';
import { hasStyle, isChecked, nameOrder, nodeModes, variableOptions, variableTarget } from './helpers';
import type { Rule, RuleContext, RuleOutput } from './types';

type PaintField = 'fills' | 'strokes';

function colorValue(rgba: RGBA): ValueRef {
  return { kind: 'color', hex: rgbaToHex(rgba), opacity: Math.round(rgba[3] * 100) / 100 };
}

async function suggestColor(node: SceneNode, ctx: RuleContext, field: PaintField, rgba: RGBA, kind: PropertyKind): Promise<Suggestion | undefined> {
  const index = ctx.index;
  if (!index) return undefined;
  const modes = await nodeModes(node, ctx);
  const memoKey = `color|${kind}|${rgbaToHex(rgba, true)}|${modes.key}`;
  if (ctx.memo.has(memoKey)) return ctx.memo.get(memoKey) as Suggestion | undefined;

  const result = matchColor(rgba, colorCandidates(index, kind, modes.lookup), {
    maxDistance: ctx.settings.thresholds.color,
    preferLayer: index.hasLayers ? 'semantic' : null,
    order: nameOrder(field, kind),
  });
  const suggestion: Suggestion | undefined = result ? {
    match: result.match,
    target: variableTarget(result.candidate),
    options: variableOptions(result.candidate, result.alternatives),
    value: colorValue(result.candidate.rgba),
    distance: result.distance,
    alternatives: result.alternatives.length,
  } : undefined;
  ctx.memo.set(memoKey, suggestion);
  return suggestion;
}

async function checkPaints(
  node: SceneNode,
  ctx: RuleContext,
  out: RuleOutput,
  field: PaintField,
  paints: readonly Paint[],
  base: Omit<PropertyRef, 'field'> = {},
): Promise<void> {
  const kind = field === 'fills' ? fillKindForNodeType(node.type) : 'stroke-color';
  const raw = async (rgba: RGBA, property: PropertyRef) => {
    out.findings.push({
      property,
      current: colorValue(rgba),
      suggestion: await suggestColor(node, ctx, field, rgba, kind),
      message: { key: `finding.color/raw.${field}`, params: { hex: rgbaToHex(rgba, true) } },
    });
  };

  for (let index = 0; index < paints.length; index++) {
    const paint = paints[index]!;
    if (paint.visible === false) continue;
    const opacity = paint.opacity ?? 1;
    if (paint.type === 'SOLID') {
      out.checked += 1;
      if (paint.boundVariables?.color) continue;
      const { r, g, b } = paint.color;
      await raw([r, g, b, opacity], { field, index, ...base });
    } else if ('gradientStops' in paint) {
      for (let stop = 0; stop < paint.gradientStops.length; stop++) {
        const s = paint.gradientStops[stop]!;
        out.checked += 1;
        if (s.boundVariables?.color) continue;
        await raw([s.color.r, s.color.g, s.color.b, s.color.a * opacity], { field, index, stop, ...base });
      }
    }
    // Image, video, pattern and shader paints have no colour token to check.
  }
}

/** Fills and strokes with a raw colour: no variable bound and no style applied. */
export const colorRule: Rule = {
  meta: RULES['color/raw'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };

    if ('fills' in node && isChecked(ctx, 'fills', 'fillStyleId')) {
      if (node.fills !== figma.mixed) {
        if (!hasStyle(node.fillStyleId)) await checkPaints(node, ctx, out, 'fills', node.fills);
        else out.checked += node.fills.filter((p) => p.visible !== false).length;
      } else if (node.type === 'TEXT') {
        // Mixed text fills: inspect each styled range.
        for (const segment of node.getStyledTextSegments(['fills', 'fillStyleId'])) {
          if (hasStyle(segment.fillStyleId)) out.checked += 1;
          else await checkPaints(node, ctx, out, 'fills', segment.fills, { range: [segment.start, segment.end] });
        }
      }
    }

    if ('strokes' in node && isChecked(ctx, 'strokes', 'strokeStyleId')) {
      if (!hasStyle(node.strokeStyleId)) await checkPaints(node, ctx, out, 'strokes', node.strokes);
      else out.checked += node.strokes.filter((p) => p.visible !== false).length;
    }

    return out;
  },
};
