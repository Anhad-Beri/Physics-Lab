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
  /** Select options; with `swatch` on every option the panel shows colour chips (materials). */
  options?: { value: string; label: string; swatch?: string }[];
}

export type Category =
  'mechanics' | 'energy' | 'waves' | 'light' | 'electricity' | 'fluids' | 'space' | 'draw' | 'objects';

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
  /** Snapshot of the thing's data (deep copy) when the gesture began. */
  props: Record<string, unknown>;
  /** Main body position / angle (rad) when the gesture began. */
  pos: Vec;
  angle: number;
}

/** A two-hand stretch/rotate in progress (spec 02 §5): relative to its start. */
export interface TwoHandGesture {
  a: Vec;
  b: Vec;
  start: TwoHandStart;
  /** d_now / d_start. */
  scale: number;
  /** angle_now − angle_start, degrees, clockwise on screen, in (−180, 180]. */
  rotation: number;
  /** Midpoint offset since the start (stage px). */
  shift: Vec;
  /** "Scale mass with size" (settings.physics.scaleMassWithSize). */
  scaleMass: boolean;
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
  /** Drop cached contact/friction state for a body (after freezing, resizing…). */
  forget(b: Matter.Body): void;
  /** Did the body touch anything during the step that just ran? */
  touching?(b: Matter.Body): boolean;
}

export interface EquipCtx {
  world: WorldApi;
  /** Simulation time (s). */
  simTime: number;
  /** Look up other things (for attachments). */
  getThing(id: ThingId): Thing | undefined;
  allThings(): Thing[];
  newId(prefix?: string): string;
  /** Add another thing (container "Fill with…"). Lab implements it; headless contexts may not. */
  spawn?(type: string, at: Vec, params?: Record<string, unknown>): Thing;
  /** Remove another thing (a launcher clearing old shots). */
  remove?(id: ThingId): Thing | undefined;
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
  /** Rods, strings, anchors, walls and platforms (dark ink on light boards). */
  structure?: string;
  /** Whiteboard: strokes drawn as translucent marker ink. */
  marker?: boolean;
  /** Line-width multiplier (high contrast: thick lines). */
  lineBoost?: number;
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
  /** Show formulas in readouts ("KE = ½mv² = …"); off → just the value (spec 04 §11). */
  formulas?: boolean;
  /** "simulated" / "scaled for visibility" footnotes on graphs, FBDs, energy bars. */
  footnotes?: boolean;
  /** Axes origin (stage px) when grid/axes are on: positions read relative to it (spec 04 §9). */
  origin?: Vec | null;
  /** Every thing in the scene (for scene-wide drawing such as ray tracing). */
  things?: readonly Thing[];
}

export interface EquipmentDef {
  type: string;
  label: string;
  icon: string;
  category: Category;
  /** Words that map to this type in the command parser and voice. */
  synonyms: string[];
  /** Show in the equip menu (default true). */
  menu?: boolean;
  /** Static scaffolding is drawn before dynamic things. */
  layer?: 'back' | 'static' | 'dynamic' | 'front';
  /** Short help shown in the menu / properties panel. */
  hint?: string;
  create(ctx: EquipCtx, at: Vec, params?: Record<string, unknown>): Thing;
  serialize(t: Thing): SerializedThing;
  deserialize(ctx: EquipCtx, s: SerializedThing): Thing;
  draw(g: CanvasRenderingContext2D, t: Thing, rc: RenderCtx): void;
  /** Default: Matter Query.point on bodies + forgiving radius. */
  hitTest?(t: Thing, p: Vec): Hit | null;
  props: PropDef[];
  getProp(t: Thing, key: string): unknown;
  setProp(t: Thing, key: string, value: unknown, ctx: EquipCtx): void;
  /** Live numbers (canvas + panel). */
  readout?(t: Thing, rc: RenderCtx): string[];
  /** Custom simulation per fixed step (before Matter). */
  step?(t: Thing, dt: number, ctx: EquipCtx): void;
  /** After Matter integrates (position-level constraints like ropes). */
  postStep?(t: Thing, dt: number, ctx: EquipCtx): void;
  /** Props that depend on the thing's state (e.g. the selected circuit part); defaults to `props`. */
  propsFor?(t: Thing): PropDef[];
  /** A grab on a part of a body-less thing starts / ends (circuit wiring). */
  onGrabStart?(t: Thing, part: string | undefined, at: Vec, ctx: EquipCtx): void;
  onGrabEnd?(t: Thing, part: string | undefined, ctx: EquipCtx): void;
  /** Tap on the thing (e.g. circuit switch). Return true when handled. */
  onTap?(t: Thing, hit: Hit, ctx: EquipCtx): boolean;
  /** Called on Release (▶). */
  onRelease?(t: Thing, ctx: EquipCtx): void;
  /** Called before removal (clean up custom state). */
  onRemove?(t: Thing, ctx: EquipCtx): void;
  /** Two-hand stretch/rotate/resize. */
  twoHand?(t: Thing, g: TwoHandGesture, ctx: EquipCtx): string | void;
  /** Move the whole thing (used by grab on static things / anchors). */
  moveTo?(t: Thing, p: Vec, part?: string): void;
  /** Where a named part is (grab offsets for parts of body-less things, e.g. ruler ends). */
  partAt?(t: Thing, part: string): Vec;
  /** Representative position for placement, labels and readouts. */
  position?(t: Thing): Vec;
  /** Bounding radius (px) for free-spot placement. */
  radius?(t: Thing): number;
}
