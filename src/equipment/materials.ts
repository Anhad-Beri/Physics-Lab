/** Materials table (spec 01 §4). */
export type MaterialName = 'rubber' | 'wood' | 'steel' | 'ice' | 'foam' | 'plastic';

export interface Material {
  name: MaterialName;
  label: string;
  /** kg/m³, for buoyancy. */
  density: number;
  restitution: number;
  mu: number;
  color: string;
}

export const MATERIALS: Record<MaterialName, Material> = {
  rubber: { name: 'rubber', label: 'Rubber', density: 1100, restitution: 0.85, mu: 0.9, color: '#e05a5a' },
  wood: { name: 'wood', label: 'Wood', density: 600, restitution: 0.35, mu: 0.5, color: '#c58b4c' },
  steel: { name: 'steel', label: 'Steel', density: 7800, restitution: 0.25, mu: 0.4, color: '#9aa4b2' },
  ice: { name: 'ice', label: 'Ice', density: 917, restitution: 0.1, mu: 0.03, color: '#bfe9ff' },
  foam: { name: 'foam', label: 'Foam', density: 50, restitution: 0.2, mu: 0.7, color: '#f3e7a8' },
  plastic: { name: 'plastic', label: 'Plastic', density: 950, restitution: 0.5, mu: 0.35, color: '#5ab0ff' },
};

export const MATERIAL_NAMES = Object.keys(MATERIALS) as MaterialName[];

export const isMaterial = (s: unknown): s is MaterialName => typeof s === 'string' && s in MATERIALS;

export function material(name: unknown): Material {
  return isMaterial(name) ? MATERIALS[name] : MATERIALS.plastic;
}
