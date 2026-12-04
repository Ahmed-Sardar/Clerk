import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import './appearance.css';

const DEFAULTS = { density: 'comfortable', theme: 'invoice-purple', customColor: '#8065f2', rail: 'accent', sidebar: 'light', shape: 'curved', tint: 'default' };
const KEY = 'invoiceguard:appearance:';
const THEMES = { 'invoice-purple': '#8065f2', 'brand-green': '#16805b', teal: '#0f766e', blue: '#2563eb', indigo: '#4f46e5', violet: '#7c3aed', rose: '#e11d48', orange: '#ea580c', graphite: '#374151' };
const AppearanceContext = createContext(null);

const contrast = (hex) => {
  const n = hex.replace('#', ''); const r = parseInt(n.slice(0, 2), 16); const g = parseInt(n.slice(2, 4), 16); const b = parseInt(n.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111827' : '#fff';
};
const load = (id) => {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY + (id || 'guest')));
    // Upgrade the old untouched defaults; retain customized appearance choices.
    const legacyDefaults = { density: 'comfortable', theme: 'brand-green', customColor: '#16805b', rail: 'accent', sidebar: 'dark', shape: 'curved', tint: 'default' };
    if (stored && Object.entries(legacyDefaults).every(([key, value]) => stored[key] === value)) return DEFAULTS;
    return { ...DEFAULTS, ...(stored || {}) };
  } catch { return DEFAULTS; }
};

export const AppearanceProvider = ({ user, children }) => {
  const identity = user?.id || user?._id || user?.email || 'guest';
  const [settings, setSettings] = useState(() => load(identity));
  const [open, setOpen] = useState(false);
  useEffect(() => setSettings(load(identity)), [identity]);
  useEffect(() => { try { localStorage.setItem(KEY + identity, JSON.stringify(settings)); } catch { /* memory-only fallback */ } }, [identity, settings]);
  const setSetting = (key, value) => setSettings((current) => ({ ...current, [key]: value }));
  const reset = () => setSettings(DEFAULTS);
  const color = settings.theme === 'custom' ? settings.customColor : THEMES[settings.theme] || THEMES['invoice-purple'];
  const sidebarColor = settings.sidebar === 'light' ? '#f7f7fa' : settings.sidebar === 'plain' ? '#ffffff' : color;
  const vars = useMemo(() => ({ '--appearance-accent': color, '--appearance-accent-contrast': contrast(color), '--appearance-accent-soft': `${color}1c`, '--appearance-sidebar-color': sidebarColor, '--appearance-sidebar-contrast': contrast(sidebarColor) }), [color, sidebarColor]);
  const value = useMemo(() => ({ settings, setSetting, reset, open, setOpen, vars, color }), [settings, open, vars, color]);
  return <AppearanceContext.Provider value={value}><div className={`appearance-root theme-${settings.theme} density-${settings.density} rail-${settings.rail} sidebar-${settings.sidebar} shape-${settings.shape} tint-${settings.tint}`} style={vars}>{children}</div></AppearanceContext.Provider>;
};

export const useAppearance = () => useContext(AppearanceContext);
export { DEFAULTS, THEMES };
