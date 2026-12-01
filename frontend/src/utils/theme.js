// Dark is the only palette in the design. When a light palette is added to
// the [data-theme="light"] block in styles/tokens.css, set this to true and
// the theme control in Settings reappears.
export const LIGHT_THEME_AVAILABLE = false;

export const getSavedTheme = () => {
  if (!LIGHT_THEME_AVAILABLE) return 'dark';
  return localStorage.getItem('theme') === 'light' ? 'light' : 'dark';
};

export const applyTheme = (theme) => {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
};
