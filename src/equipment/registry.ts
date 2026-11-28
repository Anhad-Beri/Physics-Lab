import type { Category, EquipmentDef } from '../core/types';

const defs = new Map<string, EquipmentDef>();

export function register(def: EquipmentDef): EquipmentDef {
  if (defs.has(def.type)) throw new Error(`Equipment type "${def.type}" registered twice`);
  defs.set(def.type, def);
  return def;
}

/** Replace or add (tests and hot reload). */
export function registerOrReplace(def: EquipmentDef): EquipmentDef {
  defs.set(def.type, def);
  return def;
}

export function unregister(type: string): void {
  defs.delete(type);
}

export function getDef(type: string): EquipmentDef | undefined {
  return defs.get(type);
}

export function requireDef(type: string): EquipmentDef {
  const d = defs.get(type);
  if (!d) throw new Error(`Unknown equipment type "${type}"`);
  return d;
}

export function allDefs(): EquipmentDef[] {
  return [...defs.values()];
}

export function defsInCategory(c: Category): EquipmentDef[] {
  return allDefs().filter((d) => d.category === c && d.menu !== false);
}

export const normText = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Synonym index, longest phrases first so "bowling ball" beats "ball". */
export function synonymIndex(): { phrase: string; type: string }[] {
  const out: { phrase: string; type: string }[] = [];
  for (const d of defs.values()) {
    for (const s of [d.type, d.label, ...d.synonyms]) out.push({ phrase: normText(s), type: d.type });
  }
  const seen = new Set<string>();
  return out
    .filter((e) => {
      if (!e.phrase || seen.has(e.phrase)) return false;
      seen.add(e.phrase);
      return true;
    })
    .sort((a, b) => b.phrase.length - a.phrase.length);
}

/** Find the type whose synonym appears in text (whole words, simple plurals). */
export function findBySynonym(text: string): { type: string; phrase: string } | null {
  const t = ` ${normText(text)} `;
  for (const e of synonymIndex()) {
    if (t.includes(` ${e.phrase} `) || t.includes(` ${e.phrase}s `) || t.includes(` ${e.phrase}es `))
      return e;
  }
  return null;
}

export type MenuCategory = Category | 'experiments';

export const CATEGORIES: { id: MenuCategory; label: string; icon: string }[] = [
  { id: 'objects', label: 'Objects', icon: '⚽' },
  { id: 'mechanics', label: 'Mechanics', icon: '📐' },
  { id: 'energy', label: 'Energy & Motion', icon: '📈' },
  { id: 'waves', label: 'Waves', icon: '〰️' },
  { id: 'light', label: 'Light', icon: '🔦' },
  { id: 'electricity', label: 'Electricity', icon: '⚡' },
  { id: 'fluids', label: 'Fluids', icon: '💧' },
  { id: 'space', label: 'Space', icon: '🪐' },
  { id: 'draw', label: 'Draw', icon: '✏️' },
  { id: 'experiments', label: 'Experiments', icon: '🧪' },
];
