import { collectBindings, type Binding } from '../bindings';
import { cached, isChecked } from './helpers';
import type { RuleContext } from './types';

/** Variables bound on the node that belong to the audited file (inside instances: overridden ones only). */
export function nodeBindings(node: SceneNode, ctx: RuleContext): Promise<Binding[]> {
  return cached(ctx, 'bindings', () => collectBindings(node).filter((b) => isChecked(ctx, b.overrideField)));
}
