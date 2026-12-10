export type FontPresetId =
  | 'default-pixel'
  | 'space-mono'
  | 'jetbrains-mono'
  | 'fira-code'
  | 'orbitron'
  | 'press-start'
  | 'vt323'
  | 'inter'
  | 'poppins'
  | 'roboto-slab';

export interface FontOption {
  id: FontPresetId;
  name: string;
  category: string;
  sample: string;
  display: string;
  body: string;
  label: string;
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'default-pixel',
    name: 'Cosmic Pixel (Default)',
    category: 'Retro Mix',
    sample: 'Pixelify + Space Mono',
    display: "'Pixelify Sans', sans-serif",
    body: "'Space Mono', monospace",
    label: "'Silkscreen', monospace",
  },
  {
    id: 'space-mono',
    name: 'Space Mono',
    category: 'Monospace',
    sample: 'Clean telemetry monospace',
    display: "'Space Mono', monospace",
    body: "'Space Mono', monospace",
    label: "'Space Mono', monospace",
  },
  {
    id: 'jetbrains-mono',
    name: 'JetBrains Mono',
    category: 'Monospace',
    sample: 'Crisp terminal legibility',
    display: "'JetBrains Mono', monospace",
    body: "'JetBrains Mono', monospace",
    label: "'JetBrains Mono', monospace",
  },
  {
    id: 'fira-code',
    name: 'Fira Code',
    category: 'Monospace',
    sample: 'Compact developer mono',
    display: "'Fira Code', monospace",
    body: "'Fira Code', monospace",
    label: "'Fira Code', monospace",
  },
  {
    id: 'orbitron',
    name: 'Orbitron',
    category: 'Sci-Fi HUD',
    sample: 'Futuristic starship display',
    display: "'Orbitron', sans-serif",
    body: "'Orbitron', sans-serif",
    label: "'Orbitron', sans-serif",
  },
  {
    id: 'press-start',
    name: 'Press Start 2P',
    category: '8-Bit Arcade',
    sample: 'Classic 8-bit cabinet',
    display: "'Press Start 2P', monospace",
    body: "'Press Start 2P', monospace",
    label: "'Press Start 2P', monospace",
  },
  {
    id: 'vt323',
    name: 'VT323 CRT',
    category: 'Retro Terminal',
    sample: 'Tall vintage computer font',
    display: "'VT323', monospace",
    body: "'VT323', monospace",
    label: "'VT323', monospace",
  },
  {
    id: 'inter',
    name: 'Inter',
    category: 'Clean Sans',
    sample: 'Ultra-readable modern UI',
    display: "'Inter', sans-serif",
    body: "'Inter', sans-serif",
    label: "'Inter', sans-serif",
  },
  {
    id: 'poppins',
    name: 'Poppins',
    category: 'Geometric Sans',
    sample: 'Smooth rounded letterforms',
    display: "'Poppins', sans-serif",
    body: "'Poppins', sans-serif",
    label: "'Poppins', sans-serif",
  },
  {
    id: 'roboto-slab',
    name: 'Roboto Slab',
    category: 'Editorial Serif',
    sample: 'Bold classic slab serif',
    display: "'Roboto Slab', serif",
    body: "'Roboto Slab', serif",
    label: "'Roboto Slab', serif",
  },
];

export function getFontOption(id: string): FontOption {
  return FONT_OPTIONS.find((f) => f.id === id) ?? FONT_OPTIONS[0];
}

export function applyFontPreference(id: string): void {
  if (typeof document === 'undefined') return;
  const font = getFontOption(id);
  const root = document.documentElement;
  root.style.setProperty('--font-display', font.display);
  root.style.setProperty('--font-body', font.body);
  root.style.setProperty('--font-label', font.label);
}
