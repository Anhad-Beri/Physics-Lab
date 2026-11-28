import type { Vec } from '../core/types';
import { store, type ToolName } from '../core/store';
import { GestureRecognizer } from '../input/gestureRecognizer';
import { InteractionController } from '../input/interaction';
import { cloneGestures, type GestureSettings } from '../input/gestureSettings';
import { MouseSource } from '../input/sources/MouseSource';
import { KeyboardSource } from '../input/sources/KeyboardSource';
import { GrabTool } from '../input/tools/GrabTool';
import type { GestureEvent, HandFrame, HandSource } from '../input/types';
import type { App } from './App';

/** Wires sources → recognizer → interaction into the app frame loop. */
export class InputSystem {
  readonly settings: GestureSettings = cloneGestures();
  readonly recognizer = new GestureRecognizer(this.settings);
  readonly interaction = new InteractionController();
  readonly grab: GrabTool;
  sources: HandSource[] = [];
  mouse: MouseSource | null = null;
  keyboard: KeyboardSource | null = null;
  /** Frames and events of the current animation frame (cursors, overlays, tests). */
  frames: HandFrame[] = [];
  events: GestureEvent[] = [];
  /** Recent events for tests/diagnostics. */
  history: { t: number; e: GestureEvent }[] = [];

  constructor(private app: App) {
    this.grab = new GrabTool({
      lab: app.lab,
      isPaused: () => app.clock.paused,
      select: (id) => app.select(id),
      onGrabStart: (t) => {
        app.beforeMutate?.(`move ${t.name}`);
        app.bus.emit('gesture:event', { kind: 'grabStart', at: app.lab.position(t) });
      },
      onGrabEnd: (t) => app.bus.emit('thing:change', { id: t.id, key: 'grab' }),
    });
    this.interaction.addTool(this.grab);
    this.interaction.onConsume = (h) => this.recognizer.consume(h);
    app.hooks.input.push((now) => {
      const frames: HandFrame[] = [];
      for (const s of this.sources) {
        try {
          frames.push(...s.poll(now));
        } catch (e) {
          console.warn(`[input] source ${s.kind} failed`, e);
        }
      }
      this.frames = frames;
    });
    app.hooks.gestures.push((now) => {
      this.events = this.recognizer.update(this.frames, now);
      for (const e of this.events) {
        if (e.kind !== 'move') {
          this.history.push({ t: now, e });
          if (this.history.length > 300) this.history.shift();
        }
      }
    });
    app.hooks.interaction.push((now) => {
      this.interaction.handle(this.events);
      this.interaction.update(now);
      this.updateHover();
    });
  }

  /** Map window CSS pixels to stage coordinates through the stage canvas and view. */
  clientToStage(client: Vec): Vec {
    const c = this.app.stageCanvas;
    if (!c) return client;
    const r = c.getBoundingClientRect();
    const sx = c.width / (r.width || 1);
    const sy = c.height / (r.height || 1);
    return this.app.view.toStage({ x: (client.x - r.left) * sx, y: (client.y - r.top) * sy });
  }

  /** Stage coordinates → window CSS pixels (overlay cursors, HTML click-through). */
  stageToClient(p: Vec): Vec {
    const c = this.app.stageCanvas;
    if (!c) return p;
    const r = c.getBoundingClientRect();
    const t = this.app.view.toTarget(p);
    return { x: r.left + (t.x * r.width) / (c.width || 1), y: r.top + (t.y * r.height) / (c.height || 1) };
  }

  attachMouse(el: HTMLElement): void {
    this.mouse = new MouseSource(el, (p) => this.clientToStage(p));
    this.sources.push(this.mouse);
  }

  attachKeyboard(target: Window | HTMLElement = window): void {
    this.keyboard = new KeyboardSource(this.app.commands, target);
  }

  addSource(s: HandSource): void {
    this.sources.push(s);
  }

  removeSource(s: HandSource): void {
    this.sources = this.sources.filter((x) => x !== s);
    s.dispose?.();
  }

  setTool(name: ToolName | string): void {
    if (!this.interaction.tools.has(name)) return;
    this.interaction.setTool(name);
    store.tool.value = name as ToolName;
  }

  private updateHover(): void {
    const f = this.frames[0];
    if (!f) {
      if (store.hoverId.value) store.hoverId.value = null;
      return;
    }
    const hit = this.app.lab.thingAt(f.cursor);
    const id = hit?.thing.id ?? null;
    if (store.hoverId.value !== id) store.hoverId.value = id;
  }
}
