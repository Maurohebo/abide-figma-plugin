/** Selects a node (switching page if needed) and zooms the viewport to it. */
export async function focusNode(nodeId: string): Promise<{ found: boolean }> {
  const node = await figma.getNodeByIdAsync(nodeId);
  if (!node || node.type === 'DOCUMENT') return { found: false };
  if (node.type === 'PAGE') {
    await figma.setCurrentPageAsync(node);
    return { found: true };
  }

  let page: BaseNode | null = node.parent;
  while (page && page.type !== 'PAGE') page = page.parent;
  if (page?.type === 'PAGE' && page.id !== figma.currentPage.id) await figma.setCurrentPageAsync(page);

  const scene = node as SceneNode;
  try {
    figma.currentPage.selection = [scene];
  } catch (error) {
    // Selection may be restricted in some editors (e.g. Dev Mode); zooming still helps.
    console.warn('[abide] could not change selection', error);
  }
  figma.viewport.scrollAndZoomIntoView([scene]);
  return { found: true };
}
