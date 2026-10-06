// Approximation of the variables Figma injects with themeColors, so the browser
// mock can preview dark mode: open /ui.html?theme=dark.

const DARK: Record<string, string> = {
  bg: '#2c2c2c',
  'bg-secondary': '#383838',
  'bg-tertiary': '#444444',
  'bg-hover': '#383838',
  'bg-pressed': '#444444',
  'bg-selected': '#4a5878',
  'bg-brand': '#0c8ce9',
  'bg-brand-hover': '#0a6dc2',
  'bg-brand-tertiary': '#394360',
  'bg-danger': '#e03e1a',
  'bg-danger-tertiary': '#5c2a22',
  'bg-warning': '#f7d15f',
  'bg-warning-tertiary': '#57491f',
  'bg-success-tertiary': '#2c4a36',
  text: '#ffffff',
  'text-secondary': 'rgba(255, 255, 255, 0.7)',
  'text-tertiary': 'rgba(255, 255, 255, 0.4)',
  'text-disabled': 'rgba(255, 255, 255, 0.4)',
  'text-onbrand': '#ffffff',
  'text-brand': '#7cc4f8',
  'text-danger': '#fca397',
  'text-warning': '#f7d15f',
  'text-success': '#79d297',
  border: '#444444',
  'border-strong': '#ffffff',
  'border-selected': '#0c8ce9',
};

export function applyMockTheme(): void {
  const theme = new URLSearchParams(location.search).get('theme') === 'dark' ? 'dark' : 'light';
  document.documentElement.classList.add(`figma-${theme}`);
  if (theme !== 'dark') return;
  const style = document.createElement('style');
  style.id = 'figma-style';
  style.textContent = `:root{${Object.entries(DARK)
    .map(([name, value]) => `--figma-color-${name}:${value}`)
    .join(';')}}`;
  document.head.appendChild(style);
}
