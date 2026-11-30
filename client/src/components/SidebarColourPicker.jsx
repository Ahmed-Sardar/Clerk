import { useId } from 'react';
import { Palette } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { DEFAULT_COLOUR, useUserColour } from '../theme/userColour.js';

const PRESETS = [
  { name: 'Navy', value: DEFAULT_COLOUR },
  { name: 'Teal', value: '#0f766e' },
  { name: 'Purple', value: '#6d28d9' },
  { name: 'Rose', value: '#9f1239' },
  { name: 'Slate', value: '#334155' },
];

const SidebarColourPicker = () => {
  const { user } = useAuth();
  const { colour, setColour } = useUserColour(user);
  const inputId = useId();
  return (
    <details className="sidebar-colour-picker mx-3 my-3 rounded-lg border border-current/20">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-3 text-sm font-medium">
        <Palette className="h-4 w-4" aria-hidden="true" /> Sidebar colour
      </summary>
      <div className="space-y-3 px-3 pb-3">
        <div className="grid grid-cols-5 gap-2" role="group" aria-label="Colour presets">
          {PRESETS.map(preset => (
            <button
              key={preset.value}
              type="button"
              className="colour-swatch h-8 rounded-md border-2"
              style={{ backgroundColor: preset.value }}
              aria-label={`Use ${preset.name} colour`}
              aria-pressed={colour === preset.value}
              onClick={() => setColour(preset.value)}
            />
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={inputId} className="text-xs font-medium">Custom colour</label>
          <input id={inputId} type="color" value={colour} onChange={event => setColour(event.target.value)}
            className="h-9 w-12 cursor-pointer rounded border border-current/30 bg-transparent p-1" />
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-mono uppercase">{colour}</span>
          <button type="button" className="rounded px-2 py-1 font-medium underline underline-offset-4" onClick={() => setColour(DEFAULT_COLOUR)}>
            Reset colour
          </button>
        </div>
        <p className="text-[11px] opacity-80">Saved for you in this browser.</p>
      </div>
    </details>
  );
};

export default SidebarColourPicker;
