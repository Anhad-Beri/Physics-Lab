import { GRAVITY_PRESETS } from '../core/units';
import { findBySynonym, normText } from '../equipment/registry';
import { MATERIAL_NAMES } from '../equipment/materials';

/** Parsed command (spec 05 §10). Pure data: the executor (execute.ts) applies it to the app. */
export type Command =
  | { kind: 'add'; type: string; count: number; params: Record<string, unknown> }
  | { kind: 'custom'; name: string; params: Record<string, unknown> }
  /** Run a named app command (stopwatch, …). */
  | { kind: 'run'; command: string; args: Record<string, unknown> }
  | { kind: 'preset'; id: string }
  /** Select a thing by type/name, or cycle: 'next' / 'previous' / 'none'. */
  | { kind: 'select'; query: string }
  | { kind: 'gravity'; g: number; name: string }
  | { kind: 'toggle'; what: ToggleName; on: boolean | 'toggle' }
  | { kind: 'graph'; graph: string }
  | { kind: 'slowmo'; scale: number }
  | { kind: 'action'; name: ActionName }
  | { kind: 'ask'; question: string; options: string[]; correct: number[] }
  | { kind: 'chalk'; color: string; name: string }
  | { kind: 'material'; material: string }
  | { kind: 'layout'; name: string }
  | { kind: 'theme'; name: string }
  | { kind: 'set'; key: string; value: number }
  | { kind: 'help'; topic: string }
  | { kind: 'unknown'; text: string };

export type ToggleName =
  | 'air'
  | 'vectors'
  | 'forces'
  | 'trails'
  | 'strobe'
  | 'caption'
  | 'sound'
  | 'grid'
  | 'energy'
  | 'accel'
  | 'components'
  | 'momentum'
  | 'labels';
export type ActionName =
  | 'clear'
  | 'release'
  | 'record'
  | 'stop'
  | 'pause'
  | 'resume'
  | 'replay'
  | 'next'
  | 'previous'
  | 'undo'
  | 'redo'
  | 'reset'
  | 'freeze'
  | 'delete'
  | 'frameStep';

export interface PresetRef {
  id: string;
  names: string[];
}

export interface ParseCtx {
  presets: PresetRef[];
}

export const CHALK_COLOURS: Record<string, string> = {
  white: '#f4f1e8',
  yellow: '#ffe36e',
  pink: '#ff8fc8',
  blue: '#7cc4ff',
  green: '#8ef0a0',
  orange: '#ffad5c',
  red: '#ff6b6b',
  purple: '#c792ea',
};
export const LAYOUTS = ['full', 'board', 'side', 'teacher', 'vertical'] as const;
export const THEME_NAMES = ['dark', 'chalkboard', 'whiteboard', 'contrast'] as const;
const GRAPHS = [
  'position',
  'velocity',
  'acceleration',
  'energy',
  'force',
  'momentum',
  'displacement',
  'speed',
  'height',
  'angle',
];
/** Command phrases for command-bar autocomplete (spec 05 §10); each one parses. */
export function commandPhrases(): string[] {
  return [
    ...GRAPHS.slice(0, 6).map((g) => `graph ${g}`),
    'forces on',
    'forces off',
    'trails on',
    'trails off',
    'strobe on',
    'strobe off',
    'vectors on',
    'vectors off',
    'energy bars on',
    'slow motion',
    'slow motion 0.25',
    'pause',
    'resume',
    'replay',
    'next',
    'previous',
    'reset',
    'undo',
    'gravity moon',
    'gravity mars',
    'gravity jupiter',
    'air on',
    'air off',
    'ask Question | A | *B',
    ...Object.keys(CHALK_COLOURS).map((c) => `chalk ${c}`),
    'material wood',
    'material steel',
    ...LAYOUTS.map((l) => `layout ${l}`),
    ...THEME_NAMES.map((t) => `theme ${t}`),
    'record',
    'stop',
  ];
}
const GRAPH_ALIAS: Record<string, string> = {
  speed: 'velocity',
  displacement: 'position',
  x: 'position',
  v: 'velocity',
  a: 'acceleration',
};

const NUMW: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  couple: 2,
  pair: 2,
  few: 3,
  several: 4,
};
/** Tokens that make a preceding number a measurement, not a count. */
const UNIT_TOKEN =
  /^(kg|g|grams?|kilos?|kilograms?|v|volts?|ohms?|ω|Ω|m|cm|mm|meters?|metres?|°|deg|degrees?|n\/m|n|newtons?|m\/s|x|times|%|hz|s|seconds?)$/i;

const num = (s: string): number => parseFloat(s.replace(',', '.'));
const re1 = (s: string, r: RegExp): number | null => {
  const m = s.match(r);
  return m ? num(m[1]) : null;
};

/** Units (spec 05 §10): kg/g, V, Ω, °, m/cm, N/m, m/s. Returns params in equipment units. */
export function parseUnits(s: string): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  const mass = s.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilograms?|kilos?|grams?|g)\b/);
  if (mass) p.mass = mass[2].startsWith('k') ? num(mass[1]) : num(mass[1]) / 1000;
  const V = re1(s, /(\d+(?:\.\d+)?)\s*(?:v|volts?)\b/);
  if (V !== null) p.V = V;
  const R = re1(s, /(\d+(?:\.\d+)?)\s*(?:ohms?|ω)/i);
  if (R !== null) p.R = R;
  const ang = re1(s, /(\d+(?:\.\d+)?)\s*(?:°|deg\b|degrees?\b)/);
  if (ang !== null) p.angle = ang;
  const k = re1(s, /(\d+(?:\.\d+)?)\s*n\s*\/\s*m\b/);
  if (k !== null) p.k = k;
  const speed = re1(s, /(\d+(?:\.\d+)?)\s*m\s*\/\s*s\b/);
  if (speed !== null) p.speed = speed;
  const cm = re1(s, /(\d+(?:\.\d+)?)\s*cm\b/);
  const m = re1(s, /(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?)\b(?!\s*\/)/);
  if (m !== null) p.length = m;
  else if (cm !== null) p.length = cm / 100;
  const mu = re1(s, /\b(?:μ|mu|friction(?: of| coefficient)?)\s*=?\s*(\d+(?:\.\d+)?)/);
  if (mu !== null) p.mu = mu;
  if (/\b(big|large|huge|giant)\b/.test(s)) p.size = /\b(huge|giant)\b/.test(s) ? 2.5 : 1.6;
  if (/\b(small|little|tiny|mini)\b/.test(s)) p.size = /\btiny\b/.test(s) ? 0.4 : 0.6;
  const mat = MATERIAL_NAMES.find((n) => new RegExp(`\\b${n}\\b`).test(s));
  if (mat) p.material = mat;
  if (/\b(frozen|held|hovering|floating)\b/.test(s)) p.frozen = true;
  return p;
}

function parseCount(s: string): number {
  const toks = s.split(/\s+/);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const next = toks[i + 1] ?? '';
    if (/^\d+$/.test(t) && !UNIT_TOKEN.test(next)) return Math.min(20, Math.max(1, parseInt(t, 10)));
    if (t in NUMW && !(t === 'a' || t === 'an') && !UNIT_TOKEN.test(next)) return NUMW[t];
  }
  return 1;
}

const on = (s: string): boolean | 'toggle' =>
  /\b(off|hide|disable|stop|no)\b/.test(s) ? false : /\b(on|show|enable|start)\b/.test(s) ? true : 'toggle';

/** Strip filler words a teacher might say or type. */
function clean(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[“”"!?]/g, '')
    .replace(/\b(please|can you|could you|i want|i'd like|let's|lets|okay|ok|now)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.]$/, '');
}

const ADD_VERB = /^(add|spawn|create|give me|put|drop in|insert|equip|make|place|new|show me|i need)\s+/;

/** Parse one clause into one command. */
export function parseOne(raw: string, ctx: ParseCtx): Command {
  const s = clean(raw);
  let m: RegExpMatchArray | null;
  if (!s) return { kind: 'unknown', text: raw };

  // Stopwatch: before the generic stop/reset actions.
  if (/\b(stopwatch|timer)\b/.test(s)) {
    const action = /\b(start|go)\b/.test(s)
      ? 'start'
      : /\b(stop|halt)\b/.test(s)
        ? 'stop'
        : /\b(reset|zero|clear)\b/.test(s)
          ? 'reset'
          : /\b(hide|close|off)\b/.test(s)
            ? 'hide'
            : /\bauto\b/.test(s)
              ? 'auto'
              : 'show';
    return { kind: 'run', command: 'stopwatch', args: { action } };
  }
  if (/^(lap|split)$/.test(s)) return { kind: 'run', command: 'stopwatch', args: { action: 'lap' } };

  // ask Q | A | *B   (asterisk marks correct answers)
  if ((m = raw.trim().match(/^ask\s+(.+)$/i))) {
    const parts = m[1]
      .split('|')
      .map((x) => x.trim())
      .filter(Boolean);
    const [question, ...opts] = parts;
    const correct: number[] = [];
    const options = opts.map((o, i) => {
      if (o.startsWith('*')) {
        correct.push(i);
        return o.slice(1).trim();
      }
      return o;
    });
    return { kind: 'ask', question, options, correct };
  }

  // Simple actions
  if (/^(clear|clean|empty)( (the )?(scene|stage|everything|all))?$|^clear\b/.test(s))
    return { kind: 'action', name: 'clear' };
  if (/^(reset|reset scene|start over)$/.test(s)) return { kind: 'action', name: 'reset' };
  if (
    /^(release|drop|go|let go|release all|drop all|let it go|unfreeze)( (all|everything|it|them))?$/.test(s)
  )
    return { kind: 'action', name: 'release' };
  if (/^(stop recording|stop the recording|end recording)$/.test(s) || /^stop$/.test(s))
    return { kind: 'action', name: 'stop' };
  if (/^(start )?record(ing)?( now)?$|^start recording$/.test(s)) return { kind: 'action', name: 'record' };
  if (/^(pause|freeze time|hold on|wait)$/.test(s)) return { kind: 'action', name: 'pause' };
  if (/^(resume|play|continue|unpause|go on)$/.test(s)) return { kind: 'action', name: 'resume' };
  if (/^(instant )?replay( that)?$|^(show|play) (that|it) again$/.test(s))
    return { kind: 'action', name: 'replay' };
  if (/^(next|next step|next scene|forward)$/.test(s)) return { kind: 'action', name: 'next' };
  if (/^(previous|prev|back|go back|previous step|previous scene)$/.test(s))
    return { kind: 'action', name: 'previous' };
  if (/^undo( that)?$/.test(s)) return { kind: 'action', name: 'undo' };
  if (/^redo$/.test(s)) return { kind: 'action', name: 'redo' };
  if (/^(freeze|freeze it|hold it)$/.test(s)) return { kind: 'action', name: 'freeze' };
  if (/^(delete|remove)( (it|that|this|selection|selected))?$/.test(s))
    return { kind: 'action', name: 'delete' };
  if (/^(step|frame step|next frame)$/.test(s)) return { kind: 'action', name: 'frameStep' };
  if ((m = s.match(/^(?:select|pick|choose) (?:the )?(.+)$/))) return { kind: 'select', query: m[1].trim() };
  if (/^(deselect|select nothing|unselect)$/.test(s)) return { kind: 'select', query: 'none' };
  if (/^(help|commands|what can i say|cheat ?sheet)$/.test(s)) return { kind: 'help', topic: 'commands' };

  // Slow motion
  if (
    (m = s.match(
      /^(?:slow ?mo(?:tion)?|slow down|slower)(?:\s+(?:to\s+)?(\d+(?:\.\d+)?|\d+\/\d+|half|quarter|off))?(?:\s*x)?$/,
    ))
  ) {
    const v = m[1];
    let scale = 0.25;
    if (v === 'off') scale = 1;
    else if (v === 'half') scale = 0.5;
    else if (v === 'quarter') scale = 0.25;
    else if (v?.includes('/')) {
      const [a, b] = v.split('/').map(Number);
      scale = a / b;
    } else if (v) scale = num(v);
    return { kind: 'slowmo', scale: Math.min(1, Math.max(0.05, scale)) };
  }
  if (/^(normal speed|real ?time|full speed|speed normal)$/.test(s)) return { kind: 'slowmo', scale: 1 };

  // Gravity
  if (/\b(zero|no) gravity\b|\bweightless(ness)?\b|\bin space\b/.test(s))
    return { kind: 'gravity', g: 0, name: 'Zero-g' };
  if ((m = s.match(/\bgravity\s*(?:to|=|on|of|is|at)?\s*(?:the\s+)?([a-z-]+|\d+(?:\.\d+)?)/))) {
    const v = m[1];
    const g = GRAVITY_PRESETS.find((x) => x.name.toLowerCase().startsWith(v) || (v === 'zero' && x.g === 0));
    if (g) return { kind: 'gravity', g: g.g, name: g.name };
    if (!isNaN(num(v))) return { kind: 'gravity', g: Math.min(100, num(v)), name: 'Custom' };
    return { kind: 'help', topic: 'gravity' };
  }
  if ((m = s.match(/^(?:go to |on )?(?:the )?(earth|moon|mars|jupiter)(?: gravity)?$/))) {
    const g = GRAVITY_PRESETS.find((x) => x.name.toLowerCase() === m![1])!;
    return { kind: 'gravity', g: g.g, name: g.name };
  }

  // Toggles
  if (/\b(vacuum|no air)\b/.test(s)) return { kind: 'toggle', what: 'air', on: false };
  if (/\b(air( resistance)?|drag)\b/.test(s) && !/\b(add|ball|box)\b/.test(s))
    return { kind: 'toggle', what: 'air', on: on(s) };
  const TOGGLES: [RegExp, ToggleName][] = [
    // Before vectors: "acceleration arrows" must not match the bare "arrows".
    [/\b(acceleration( arrows?)?|accel)\b/, 'accel'],
    [/\b(vectors?|velocity arrows?|arrows)\b/, 'vectors'],
    [/\b(forces?|free body( diagrams?)?|fbd)\b/, 'forces'],
    [/\b(trails?|paths?|traces?)\b/, 'trails'],
    [/\b(strobe|multi ?flash|ghosts?)\b/, 'strobe'],
    [/\b(captions?|subtitles?)\b/, 'caption'],
    [/\b(sound( waves)?|microphone|mic)\b/, 'sound'],
    [/\b(grid|gridlines)\b/, 'grid'],
    [/\b(energy bars?|energy)\b/, 'energy'],
    [/\b(components?)\b/, 'components'],
    [/\b(momentum)\b/, 'momentum'],
    [/\b(labels?|names)\b/, 'labels'],
  ];
  const isGraph = /\b(graph|plot|chart)\b/.test(s);
  if (!isGraph && /\b(on|off|show|hide|toggle|enable|disable)\b/.test(s)) {
    for (const [r, what] of TOGGLES) if (r.test(s)) return { kind: 'toggle', what, on: on(s) };
  }

  // Graphs
  if (isGraph) {
    const g =
      GRAPHS.find((x) => new RegExp(`\\b${x}\\b`).test(s)) ??
      (/\b(v|x|a)\b/.exec(s)?.[1] as string | undefined);
    return { kind: 'graph', graph: g ? (GRAPH_ALIAS[g] ?? g) : 'position' };
  }

  // Chalk / material / layout / theme
  if ((m = s.match(/^(?:chalk|pen|colou?r)\s+(?:to\s+)?([a-z]+)$|^([a-z]+) chalk$/))) {
    const name = m[1] ?? m[2];
    if (CHALK_COLOURS[name]) return { kind: 'chalk', color: CHALK_COLOURS[name], name };
  }
  if (
    (m = s.match(/^(?:material|make it|change (?:it )?to|set material(?: to)?)\s+([a-z]+)$/)) &&
    MATERIAL_NAMES.includes(m[1] as never)
  )
    return { kind: 'material', material: m[1] };
  if ((m = s.match(/^(?:layout|view|mode)\s+([a-z]+)$|^([a-z]+) (?:layout|view)$/))) {
    const n = m[1] ?? m[2];
    if ((LAYOUTS as readonly string[]).includes(n)) return { kind: 'layout', name: n };
  }
  if ((m = s.match(/^(?:theme|background)\s+([a-z]+)$|^([a-z]+) theme$/))) {
    const n = (m[1] ?? m[2]).replace('blackboard', 'chalkboard');
    if ((THEME_NAMES as readonly string[]).includes(n)) return { kind: 'theme', name: n };
  }

  // Set a property of the selection: "mass 5 kg", "set angle to 30°", "k 50 n/m"
  if (
    (m = s.match(
      /^(?:set |change )?(?:the )?(mass|angle|length|k|spring constant|bounce|bounciness|friction|mu|size)\s*(?:to|=)?\s*(\d+(?:\.\d+)?)/,
    ))
  ) {
    const keyMap: Record<string, string> = { 'spring constant': 'k', bounciness: 'bounce', friction: 'mu' };
    const units = parseUnits(s);
    const key = keyMap[m[1]] ?? m[1];
    const value = (units[key] as number | undefined) ?? num(m[2]);
    return { kind: 'set', key, value };
  }

  // Presets (experiment words win over items, prototype rule)
  let presetLen = 0;
  const preset = ctx.presets.find((p) =>
    p.names.some((n) => {
      const ok = s.includes(normText(n));
      if (ok) presetLen = normText(n).length;
      return ok;
    }),
  );
  const body = s.replace(ADD_VERB, '').replace(/^(a|an|the|some)\s+/, '');
  const hit = findBySynonym(stripCountsAndUnits(body));
  if (preset && (/\b(experiment|preset|demo|lesson)\b/.test(s) || !hit || presetLen > hit.phrase.length))
    return { kind: 'preset', id: preset.id };

  if (hit) return { kind: 'add', type: hit.type, count: parseCount(s), params: parseUnits(s) };

  // Unknown noun → custom block (prototype), unless it reads like a question or sentence.
  const name = stripCountsAndUnits(body)
    .replace(/\b(a|an|the|some|of)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    name &&
    name.split(' ').length <= 4 &&
    /^[\p{L}\d' -]+$/u.test(name) &&
    (ADD_VERB.test(s) || name.split(' ').length <= 2)
  )
    return { kind: 'custom', name, params: parseUnits(s) };
  return { kind: 'unknown', text: raw.trim() };
}

function stripCountsAndUnits(s: string): string {
  return s
    .replace(
      /\d+(?:[.,]\d+)?\s*(kg|kilograms?|kilos?|grams?|g|v|volts?|ohms?|ω|°|deg|degrees?|n\/m|m\/s|cm|m|meters?|metres?)\b/gi,
      ' ',
    )
    .replace(/\b\d+\b/g, ' ')
    .replace(new RegExp(`\\b(${Object.keys(NUMW).join('|')})\\b`, 'g'), ' ')
    .replace(
      /\b(big|large|huge|giant|small|little|tiny|mini|frozen|held|hovering|floating|with|at|of|on|in|and)\b/g,
      ' ',
    )
    .replace(new RegExp(`\\b(${MATERIAL_NAMES.join('|')})\\b`, 'g'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse text into commands. Clauses joined by "and", "then", ",", ";" are split when every part parses
 * (so "add a ball and a box" → 2 adds, but "ask Is A | B and C" stays one ask).
 */
export function parse(text: string, ctx: ParseCtx = { presets: [] }): Command[] {
  const t = text.trim();
  if (!t) return [];
  if (/^ask\s/i.test(t)) return [parseOne(t, ctx)];
  const parts = t.split(/\s*(?:,|;|\band then\b|\bthen\b|\band\b)\s*/i).filter(Boolean);
  if (parts.length > 1) {
    const cmds = parts.map((p) =>
      parseOne(/^(a|an|\d+|two|three|four|five)\b/i.test(p) ? `add ${p}` : p, ctx),
    );
    if (cmds.every((c) => c.kind !== 'unknown' && c.kind !== 'custom')) return cmds;
  }
  return [parseOne(t, ctx)];
}
