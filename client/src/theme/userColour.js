import { useEffect, useSyncExternalStore } from 'react';
import './userColour.css';

export const DEFAULT_COLOUR = '#0b2545';
const LAST_COLOUR = 'invoiceguard:colour:last';
const EVENT = 'invoiceguard:colour-changed';
const memory = new Map();
const valid = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const read = key => {
  if (memory.has(key)) return memory.get(key);
  let value;
  try { value = window.localStorage.getItem(key); } catch { value = memory.get(key); }
  return valid(value) ? value.toLowerCase() : DEFAULT_COLOUR;
};
const write = (key, value) => {
  try { window.localStorage.setItem(key, value); memory.delete(key); }
  catch { memory.set(key, value); /* Keep the choice for this tab. */ }
};
const subscribe = callback => {
  const storageChanged = event => {
    if (event.key) memory.delete(event.key);
    else memory.clear();
    callback();
  };
  window.addEventListener(EVENT, callback);
  window.addEventListener('storage', storageChanged);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener('storage', storageChanged);
  };
};
const rgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
const luminance = channels => channels.map(value => {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);

export const colourVariables = colour => {
  const channels = rgb(valid(colour) ? colour : DEFAULT_COLOUR);
  const lightness = luminance(channels);
  const whiteContrast = 1.05 / (lightness + 0.05);
  const blackContrast = (lightness + 0.05) / 0.05;
  const onColour = whiteContrast >= blackContrast ? '#ffffff' : '#000000';
  // Links on white need a darker accent even when the selected background is light.
  let accent = [...channels];
  while (1.05 / (luminance(accent) + 0.05) < 4.5) accent = accent.map(value => Math.floor(value * 0.9));
  return {
    '--user-colour': valid(colour) ? colour : DEFAULT_COLOUR,
    '--user-colour-rgb': channels.join(' '),
    '--user-on-colour': onColour,
    '--user-on-colour-rgb': onColour === '#ffffff' ? '255 255 255' : '0 0 0',
    '--user-accent': `rgb(${accent.join(' ')})`,
  };
};

export const useUserColour = user => {
  const identity = user?.id || user?._id || user?.email;
  const key = identity ? `invoiceguard:colour:user:${identity}` : LAST_COLOUR;
  const colour = useSyncExternalStore(subscribe, () => read(key), () => DEFAULT_COLOUR);

  useEffect(() => {
    if (identity && read(LAST_COLOUR) !== colour) {
      write(LAST_COLOUR, colour);
      window.dispatchEvent(new Event(EVENT));
    }
  }, [identity, colour]);

  const setColour = value => {
    if (!valid(value)) return;
    write(key, value.toLowerCase());
    write(LAST_COLOUR, value.toLowerCase());
    window.dispatchEvent(new Event(EVENT));
  };
  return { colour, setColour, style: colourVariables(colour) };
};
