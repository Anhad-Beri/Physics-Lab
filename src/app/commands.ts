import { signal } from '@preact/signals';

/** Bumped when commands are (re)registered so toolbars re-render enabled states. */
export const commandsVersion = signal(0);

export interface CommandDef {
  name: string;
  label: string;
  /** Keys shown in tooltips / cheat sheet, e.g. ['P']. */
  keys?: string[];
  run(args?: Record<string, unknown>): void;
}

/** Named app actions. Keyboard, clicker, gestures, voice, phone remote and the toolbar all call these. */
export class Commands {
  private defs = new Map<string, CommandDef>();
  log: { name: string; t: number }[] = [];

  register(def: CommandDef): void {
    this.defs.set(def.name, def);
    commandsVersion.value++;
  }

  has(name: string): boolean {
    return this.defs.has(name);
  }

  get(name: string): CommandDef | undefined {
    return this.defs.get(name);
  }

  all(): CommandDef[] {
    return [...this.defs.values()];
  }

  run(name: string, args?: Record<string, unknown>): boolean {
    const d = this.defs.get(name);
    if (!d) {
      console.warn(`[commands] unknown command ${name}`);
      return false;
    }
    this.log.push({ name, t: performance.now() });
    if (this.log.length > 200) this.log.shift();
    d.run(args);
    return true;
  }
}
