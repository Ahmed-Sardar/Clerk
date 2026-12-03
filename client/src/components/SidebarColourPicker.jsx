import { Palette } from 'lucide-react';
import { useAppearance } from '../context/AppearanceContext.jsx';

const SidebarColourPicker = () => {
  const { setOpen } = useAppearance();
  return (
    <button type="button" className="mx-3 my-3 flex items-center gap-2 rounded-lg border border-current/20 px-3 py-3 text-left text-sm font-medium" onClick={() => setOpen(true)}>
      <Palette className="h-4 w-4" aria-hidden="true" /> Customize appearance
    </button>
  );
};

export default SidebarColourPicker;
