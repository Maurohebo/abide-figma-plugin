import type { AuditResolver } from './resolver';

// Maps a layer inside an instance to the equivalent layer of the component the
// instance comes from, to compare (or restore) overridden values.

function read(node: BaseNode, field: string): unknown {
  try {
    return (node as unknown as Record<string, unknown>)[field === 'stokeTopWeight' ? 'strokeTopWeight' : field];
  } catch {
    return undefined;
  }
}

function binding(node: BaseNode, field: string): string {
  const bound = (node as { boundVariables?: Record<string, unknown> }).boundVariables?.[field === 'stokeTopWeight' ? 'strokeTopWeight' : field];
  return JSON.stringify(bound ?? null);
}

function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Whether a field (value or bound variable) differs between a layer and its reference. */
export function differs(node: BaseNode, ref: BaseNode, field: string): boolean {
  return !same(read(node, field), read(ref, field)) || binding(node, field) !== binding(ref, field);
}

/** Child of `parent` matching `child` by name and position among same-named siblings. */
function matchChild(parent: BaseNode, sourceParent: BaseNode, child: BaseNode): BaseNode | null {
  if (!('children' in parent) || !('children' in sourceParent)) return null;
  const nth = sourceParent.children.filter((c) => c.name === child.name).indexOf(child as SceneNode);
  return parent.children.filter((c) => c.name === child.name)[nth] ?? null;
}

/**
 * Layer of `owner`'s main component that corresponds to `node` (the main component
 * itself when node is the owner). Uses Figma's instance sublayer ids
 * ("I<instance>;<id in component>") and falls back to matching layer names along
 * the path, since hidden instance children are not listed.
 */
export async function referenceNode(node: SceneNode, owner: InstanceNode, resolver: AuditResolver): Promise<BaseNode | null> {
  const main = await resolver.mainComponent(owner);
  if (!main) return null;
  if (node === owner) return main;

  const prefix = `I${owner.id};`;
  if (node.id.startsWith(prefix)) {
    const rest = node.id.slice(prefix.length);
    const refId = rest.includes(';') ? `I${rest}` : rest;
    try {
      const byId = await figma.getNodeByIdAsync(refId);
      if (byId && byId.type === node.type) return byId;
    } catch {
      // Not accessible: fall back to the name path.
    }
  }

  const path: BaseNode[] = [];
  for (let n: BaseNode | null = node; n && n !== owner; n = n.parent) path.unshift(n);
  let source: BaseNode = owner;
  let target: BaseNode | null = main;
  for (const step of path) {
    target = target && matchChild(target, source, step);
    if (!target) return null;
    source = step;
  }
  return target && target.type === node.type ? target : null;
}

/** Instance that recorded the override of `node`: the outermost one listing it (the node itself counts). */
export function overrideOwner(node: SceneNode): InstanceNode | null {
  const chain: InstanceNode[] = [];
  for (let n: BaseNode | null = node; n && n.type !== 'PAGE'; n = n.parent) {
    if (n.type === 'INSTANCE') chain.unshift(n);
  }
  return chain.find((i) => i.overrides.some((o) => o.id === node.id)) ?? chain[chain.length - 1] ?? null;
}
