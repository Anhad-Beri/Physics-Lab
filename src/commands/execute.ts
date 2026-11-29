import type { App } from '../app/App';
import { store } from '../core/store';
import { GROUND_Y, STAGE_W } from '../core/units';
import { massStr } from '../core/format';
import { getDef } from '../equipment/registry';
import { experimentRegistry } from '../app/menuSetup';
import { parse, type Command, type ParseCtx } from './parser';

const cap = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Where a new thing of this type goes first (prototype placement rules). */
function spawnRow(type: string): { y: number; r: number; centred: boolean } {
  if (type === 'pendulum' || type === 'spring') return { y: 140, r: 90, centred: false };
  if (type === 'ramp') return { y: GROUND_Y - 150, r: 200, centred: true };
  if (type === 'platform' || type === 'wall') return { y: 520, r: 150, centred: true };
  return { y: 260, r: 50, centred: false };
}

/** Map parser units to the equipment's own params. */
function toParams(type: string, p: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...p };
  if (typeof p.speed === 'number') {
    out.v = { x: p.speed, y: 0 };
    delete out.speed;
  }
  if (typeof p.length === 'number' && type !== 'pendulum') {
    if (type === 'spring') out.rest = p.length * 100;
    else out.len = p.length * 100;
    delete out.length;
  }
  return out;
}

export function parseCtx(): ParseCtx {
  return { presets: experimentRegistry.map((e) => ({ id: e.id, names: [e.label, ...(e.names ?? [])] })) };
}

/** Run a named command if it exists; otherwise say it's coming. */
function runNamed(app: App, name: string, label: string, args?: Record<string, unknown>): boolean {
  if (app.commands.has(name)) return app.commands.run(name, args);
  app.toast(`⏳ ${label} isn't available yet`, 'info');
  return false;
}

function resolveOn(v: boolean | 'toggle', cur: boolean): boolean {
  return v === 'toggle' ? !cur : v;
}

/** Apply one parsed command. Returns true when it did something. */
export function executeOne(app: App, c: Command): boolean {
  const lab = app.lab;
  switch (c.kind) {
    case 'add': {
      const row = spawnRow(c.type);
      const params = toParams(c.type, c.params);
      let last: string | null = null;
      for (let i = 0; i < c.count; i++) {
        const p =
          row.centred && i === 0 ? { x: STAGE_W / 2, y: row.y } : lab.freeSpot(STAGE_W / 2, row.y, row.r);
        last = lab.add(c.type, p, params).id;
      }
      if (last) app.select(last);
      const d = getDef(c.type);
      const mass = typeof params.mass === 'number' ? ` (${massStr(params.mass)})` : '';
      app.toast(
        `Added ${c.count > 1 ? `${c.count} × ` : ''}${d?.icon ?? ''} ${d?.label ?? c.type}${mass}`,
        'success',
      );
      return true;
    }
    case 'custom': {
      const p = lab.freeSpot(STAGE_W / 2, 260);
      const t = lab.add('custom', p, {
        ...toParams('custom', c.params),
        name: cap(c.name),
        frozen: true,
        hover: true,
      });
      app.select(t.id);
      const m = typeof c.params.mass === 'number' ? c.params.mass : 1;
      app.toast(`No "${c.name}" model yet, so I added it as a ${massStr(m)} block`, 'info');
      return true;
    }
    case 'preset': {
      const e = experimentRegistry.find((x) => x.id === c.id);
      if (!e) return false;
      e.run(app);
      return true;
    }
    case 'gravity':
      app.setGravity(c.g, c.name);
      app.toast(`🌍 Gravity: ${c.name} (${c.g} m/s²)`);
      return true;
    case 'toggle':
      if (c.what === 'air') {
        app.setAir(resolveOn(c.on, store.air.value));
        return true;
      }
      if (c.what === 'vectors') {
        app.setVectors(resolveOn(c.on, store.vectors.value));
        return true;
      }
      return runNamed(app, c.what, cap(c.what), { on: c.on });
    case 'graph':
      return runNamed(app, 'graph', 'Graphs', { graph: c.graph });
    case 'slowmo':
      app.setTimeScale(c.scale);
      return true;
    case 'run':
      if (!app.commands.has(c.command)) return false;
      app.commands.run(c.command, c.args);
      return true;
    case 'action':
      switch (c.name) {
        case 'pause':
          app.pause();
          return true;
        case 'resume':
          app.resume();
          return true;
        case 'clear':
          app.beforeMutate?.('clear');
          lab.clear();
          app.select(null);
          app.toast('🧹 Cleared');
          return true;
        case 'previous':
          return runNamed(app, 'prev', 'Previous');
        default:
          return runNamed(app, c.name, cap(c.name));
      }
    case 'ask':
      return runNamed(app, 'ask', 'Ask', { question: c.question, options: c.options, correct: c.correct });
    case 'chalk':
      return runNamed(app, 'chalk', 'Chalk', { color: c.color });
    case 'select': {
      const q = c.query;
      if (q === 'none') {
        app.select(null);
        return true;
      }
      const all = app.lab.things;
      if (!all.length) {
        app.toast('Nothing on the stage to select', 'warn');
        return false;
      }
      const cur = app.selected();
      const i = cur ? all.indexOf(cur) : -1;
      let pick;
      if (q === 'next' || q === 'next one') pick = all[(i + 1) % all.length];
      else if (q === 'previous' || q === 'prev') pick = all[(i - 1 + all.length) % all.length];
      else {
        const hit = parse('add ' + q, parseCtx()).find((x) => x.kind === 'add') as
          { type: string } | undefined;
        const matches = all.filter((t) => t.type === hit?.type || t.name.toLowerCase() === q || t.type === q);
        // Repeating 'select box' cycles through the boxes.
        const j = cur ? matches.indexOf(cur) : -1;
        pick = matches[(j + 1) % Math.max(1, matches.length)];
      }
      if (!pick) {
        app.toast(`No ${q} on the stage`, 'warn');
        return false;
      }
      app.select(pick.id);
      return true;
    }
    case 'material':
    case 'set': {
      const t = app.selected();
      const key = c.kind === 'material' ? 'material' : c.key;
      const value = c.kind === 'material' ? c.material : c.value;
      if (!t) {
        app.toast('Select something first (tap it), then try again', 'warn');
        return false;
      }
      const def = getDef(t.type);
      if (!def?.props.some((p) => p.key === key)) {
        app.toast(`${def?.label ?? t.type} has no ${key}`, 'warn');
        return false;
      }
      return app.setThingProp(t.id, key, value);
    }
    case 'layout':
      return runNamed(app, 'layout', 'Layouts', { name: c.name });
    case 'theme':
      return runNamed(app, 'theme', 'Themes', { name: c.name });
    case 'help':
      if (c.topic === 'gravity') {
        app.toast('Try "gravity moon", "gravity mars" or "gravity 3.7"', 'info');
        return false;
      }
      return runNamed(app, 'help', 'Help');
    case 'unknown':
      app.toast(`🤔 I don't know "${c.text}" yet`, 'warn');
      return false;
  }
}

/** Parse and run typed/spoken text. Returns true if at least one command did something. */
export function runText(app: App, text: string): boolean {
  const v = text.trim();
  if (app.commands.has(v)) return app.commands.run(v);
  const cmds = parse(v, parseCtx());
  let any = false;
  for (const c of cmds) {
    try {
      any = executeOne(app, c) || any;
    } catch (e) {
      console.warn('[commands] failed', c, e);
    }
  }
  app.bus.emit('command:run', { text: v, ok: any });
  return any;
}
