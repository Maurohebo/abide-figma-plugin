// Figma marks <html> with figma-light / figma-dark when the plugin uses themeColors;
// the browser mock does the same so the palette in styles.css switches: /ui.html?theme=dark.

export function applyMockTheme(): void {
  const theme = new URLSearchParams(location.search).get('theme') === 'dark' ? 'dark' : 'light';
  document.documentElement.classList.add(`figma-${theme}`);
}
