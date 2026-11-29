import { signal } from '@preact/signals';

export type DrawToolId =
  'solid' | 'shape' | 'chalk' | 'arrow' | 'laser' | 'container' | 'attach' | 'mirror' | 'barrier' | 'eraser';

export interface DrawToolInfo {
  id: DrawToolId;
  icon: string;
  label: string;
  /** Physical tools create equipment (dashed preview); annotation tools draw chalk (solid). */
  kind: 'physical' | 'chalk';
  hint: string;
}

/** Draw toolbar order (spec 03 §2). */
export const DRAW_TOOLS: DrawToolInfo[] = [
  { id: 'solid', icon: '✏️', label: 'Solid', kind: 'physical', hint: 'Draw a solid object or a track' },
  {
    id: 'shape',
    icon: '🔷',
    label: 'Shape',
    kind: 'physical',
    hint: 'Circle → ball, rectangle → box, triangle → ramp',
  },
  { id: 'chalk', icon: '🖍️', label: 'Chalk', kind: 'chalk', hint: 'Annotations (no physics)' },
  { id: 'arrow', icon: '➡️', label: 'Arrow', kind: 'chalk', hint: 'Straight arrows' },
  { id: 'laser', icon: '🔴', label: 'Laser', kind: 'chalk', hint: 'Fading pointer trail' },
  { id: 'container', icon: '🫙', label: 'Container', kind: 'physical', hint: 'Draw a cup that holds water' },
  { id: 'attach', icon: '🔗', label: 'Attach', kind: 'physical', hint: 'Rope, rod or spring between things' },
  { id: 'mirror', icon: '🪞', label: 'Mirror pen', kind: 'physical', hint: 'Draw a mirror' },
  { id: 'barrier', icon: '🧱', label: 'Barrier pen', kind: 'physical', hint: 'Walls for waves' },
  { id: 'eraser', icon: '🧽', label: 'Eraser', kind: 'chalk', hint: 'Rub out chalk' },
];

/** `D` cycles through the common draw tools. */
export const DRAW_CYCLE: DrawToolId[] = ['solid', 'shape', 'chalk', 'arrow', 'laser'];

export const DRAW_TOOL_IDS = new Set<string>(DRAW_TOOLS.map((t) => t.id));
export const isDrawTool = (name: string): name is DrawToolId => DRAW_TOOL_IDS.has(name);
export const drawToolInfo = (id: string) => DRAW_TOOLS.find((t) => t.id === id);

/** Chalk palette (spec 03 §2). */
export const DRAW_COLOURS = [
  { id: 'white', hex: '#ffffff' },
  { id: 'yellow', hex: '#ffd166' },
  { id: 'cyan', hex: '#7cf0c5' },
  { id: 'pink', hex: '#ff7eb6' },
  { id: 'green', hex: '#9be564' },
  { id: 'red', hex: '#ff5d6c' },
] as const;
export const DRAW_WIDTHS = [3, 6, 10] as const;

/** Current draw style (HTML toolbar ↔ tools). */
export const drawStyle = {
  colour: signal<string>('#ffffff'),
  width: signal<number>(6),
  chalkFade: signal<'stay' | 'fade'>('stay'),
  /** Last draw tool used (the ✏️ button / menu "Draw" returns to it). */
  last: signal<DrawToolId>('solid'),
  /** Attach tool connector kind (spec 03 §9). */
  attachKind: signal<'rope' | 'rod' | 'spring'>('rope'),
};
