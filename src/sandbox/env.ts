import type { EnvInfo } from '../shared/messages';

/** Dev Mode is read-only for plugins: no node edits, no imports. */
export function isReadOnly(): boolean {
  return figma.editorType === 'dev';
}

export async function getEnv(): Promise<EnvInfo> {
  const [collections, variables, paint, text, effect, grid] = await Promise.all([
    figma.variables.getLocalVariableCollectionsAsync(),
    figma.variables.getLocalVariablesAsync(),
    figma.getLocalPaintStylesAsync(),
    figma.getLocalTextStylesAsync(),
    figma.getLocalEffectStylesAsync(),
    figma.getLocalGridStylesAsync(),
  ]);
  return {
    editorType: figma.editorType,
    mode: figma.mode,
    readOnly: isReadOnly(),
    fileName: figma.root.name,
    currentPageName: figma.currentPage.name,
    selectionCount: figma.currentPage.selection.length,
    local: {
      variableCollections: collections.length,
      variables: variables.length,
      styles: paint.length + text.length + effect.length + grid.length,
    },
  };
}
