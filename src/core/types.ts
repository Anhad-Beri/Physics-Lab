import type Matter from 'matter-js';

export type Vec = { x: number; y: number };
export type Vec3 = { x: number; y: number; z: number };
export type ThingId = string;

export interface Thing {
  id: ThingId;
  /** Registry key, e.g. 'ball', 'ramp', 'pulley'. */
  type: string;
  name: string;
  /** Matter bodies (may be empty for circuit, optics, wave tank). The first one is the "main" body. */
  bodies: Matter.Body[];
  constraints: Matter.Constraint[];
  /** Type-specific state (must be JSON-serializable). */
  data: Record<string, unknown>;
  /** Static until Release. */
  frozen?: boolean;
  /** "Equipped": floating until first grab. */
  hover?: boolean;
  /** Hidden until a lesson step reveals it. */
  hidden?: boolean;
  /** Can't be grabbed (template scaffolding). */
  locked?: boolean;
  /** Velocity (m/s, stage axes) applied on Release. */
  launchV?: Vec;
  /** Spawn time (ms, performance.now) for the pop animation. */
  bornAt?: number;
}

export type PropKind = 'number' | 'list' | 'toggle' | 'select' | 'color' | 'action';

export interface PropDef {
  key: string;
  label: string;
  unit?: string;
  kind: PropKind;
  min?: number;
  max?: number;
  step?: number;
  list?: number[];
  options?: { value: string; label: string }[];
}

export type Category =
  | 'mechanics'
  | 'energy'
  | 'waves'
  | 'light'
  | 'electricity'
  | 'fluids'
  | 'space'
  | 'draw'
  | 'objects';

export interface SerializedThing {
  id: ThingId;
  type: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  frozen?: boolean;
  hover?: boolean;
  hidden?: boolean;
  locked?: boolean;
  launchV?: Vec;
  data: Record<string, unknown>;
}

export interface Hit {
  thing: Thing;
  body?: Matter.Body;
  /** Where on the thing the hit was (stage px). */
  point: Vec;
  /** Optional sub-part, e.g. 'anchor', 'bob', 'terminal:3'. */
  part?: string;
}

export interface TwoHandStart {
  a: Vec;
  b: Vec;
  /** Snapshot of the thing's relevant props when the gesture began. */
  props: Record<string, unknown>;
}

/** Physics world as seen by equipment (implemented by physics/world.ts). */
export interface WorldApi {
  engine: Matter.Engine;
  g: number;
  air: boolean;
  addBody(b: Matter.Body, thing?: Thing): void;
  removeBody(b: Matter.Body): void;
  addConstraint(c: Matter.Constraint): void;
  removeConstraint(c: Matter.Constraint): void;
  thingOf(b: Matter.Body): Thing | undefined;
  setSurface(b: Matter.Body, mu: number): void;
}

export interface EquipCtx {
  world: WorldApi;
  /** Simulation time (s). */
  simTime: number;
  /** Look up other things (for attachments). */
  getThing(id: ThingId): Thing | undefined;
  allThings(): Thing[];
  newId(prefix?: string): string;
}

export interface Theme {
  name: string;
  bg: string;
  bg2: string;
  grid: string;
  ground: string;
  groundLine: string;
  text: string;
  textDim: string;
  accent: string;
  accent2: string;
  warn: string;
  danger: string;
  ok: string;
  velocity: string;
  accel: string;
  force: string;
  chalk: string[];
  panel: string;
  panelBorder: string;
  /** Palette for things (index by order). */
  things: string[];
  font: string;
  chalkTexture: boolean;
}

export interface RenderCtx {
  theme: Theme;
  now: number;
  simTime: number;
  selectedId: ThingId | null;
  hoverId: ThingId | null;
  bigText: boolean;
  recording: boolean;
  editMode: boolean;
  reducedMotion: boolean;
  /** Stage px per screen px (for constant-width lines). */
  pxScale: number;
  g: number;
  /** Format a number with the current precision settings. */
  fmt(x: number, unit?: string): string;
}
