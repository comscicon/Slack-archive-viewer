// Display choices: light or dark, theme color, and panel widths. Kept in this browser.

export const COLORS = [['aubergine', 'Aubergine'], ['lagoon', 'Lagoon'], ['jade', 'Jade'], ['clementine', 'Clementine'], ['graphite', 'Graphite']];

const DEFAULTS = { mode: 'system', color: 'aubergine', sidebar: 260, side: 400 };
const dark = matchMedia('(prefers-color-scheme: dark)');

let prefs = { ...DEFAULTS };
// Browsers can refuse storage, for example in private windows. Choices then last for the visit.
try {
  prefs = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('prefs')) };
} catch { /* defaults */ }

function apply() {
  const root = document.documentElement;
  root.dataset.theme = prefs.mode === 'dark' || (prefs.mode === 'system' && dark.matches) ? 'dark' : 'light';
  root.dataset.color = COLORS.some(([id]) => id === prefs.color) ? prefs.color : DEFAULTS.color;
  root.style.setProperty('--sidebar-w', `${Number(prefs.sidebar) || DEFAULTS.sidebar}px`);
  root.style.setProperty('--side-w', `${Number(prefs.side) || DEFAULTS.side}px`);
}

export const pref = (name) => prefs[name];

export function setPref(name, value, keep = true) {
  prefs[name] = value;
  apply();
  if (!keep) return;
  try {
    localStorage.setItem('prefs', JSON.stringify(prefs));
  } catch { /* not kept */ }
}

dark.addEventListener('change', apply);
apply();
