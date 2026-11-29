import { background } from '../app/segmentationSetup';
import type { App } from '../app/App';
import type { Lab } from '../sim/lab';
import { store } from '../core/store';
import { allTrails } from '../app/trailsSetup';
import { accelOn, componentsOn } from '../app/vectorsSetup';
import { fbdOn, netForceOn } from '../app/fbdSetup';
import { graphs } from '../app/graphsSetup';
import { energyBars } from '../app/energySetup';
import { stopwatch } from '../app/stopwatchSetup';
import { gridOn, origin } from '../app/gridSetup';
import { sceneCards } from '../app/cardSetup';
import { experimentRegistry } from '../app/menuSetup';
import { parseScene, SCENE_VERSION, type SceneJSON } from './schema';
import { PRESETS, presetById, presetScene } from './presets';

/** Load a scene's physics part (world + things) into a lab. Used headless (tests) and by loadScene. */
export function applySceneToLab(lab: Lab, scene: SceneJSON): void {
  lab.clear();
  lab.world.g = scene.world.g;
  lab.world.air = scene.world.air;
  lab.loadThings(scene.things);
}

/** Replace the app's scene: world, things, caption and teaching-tool toggles. */
/** `setInitial`: also make this the scene's saved setup (reset target). Default true. */
export function loadScene(app: App, raw: unknown, opts: { setInitial?: boolean } = {}): SceneJSON {
  const scene = parseScene(raw);
  app.beforeMutate?.(`load ${scene.title}`);
  app.select(null);
  applySceneToLab(app.lab, scene);
  app.setGravity(scene.world.g, scene.world.gName);
  app.setAir(scene.world.air);
  app.setTimeScale(scene.world.timeScale);
  app.setVectors(scene.tools.vectors);
  app.world.showMomentum = scene.tools.momentum;
  app.world.caption = scene.caption ?? null;
  app.chalk.load(scene.strokes, app.now);
  app.scene = scene;
  if (opts.setInitial ?? true) app.initial = scene;
  store.thingVersion.value++;
  app.bus.emit('scene:load', { id: scene.id, title: scene.title });
  return scene;
}

/** Current app state as SceneJSON (keeps the loaded scene's notes, steps, cards, layout…). */
export function serializeScene(app: App): SceneJSON {
  const base = app.scene;
  return parseScene({
    ...(base ?? {}),
    version: SCENE_VERSION,
    id: base?.id ?? `scene-${Date.now().toString(36)}`,
    title: base?.title ?? 'Untitled scene',
    world: {
      g: app.lab.world.g,
      gName: app.world.gName,
      air: app.lab.world.air,
      timeScale: app.clock.timeScale,
    },
    things: app.lab.serializeThings(),
    cards: sceneCards.value.map((c) => ({ ...c, options: [...c.options] })),
    strokes: app.chalk.serialize(),
    caption: app.world.caption ?? undefined,
    layout: app.layout,
    background: { ...background.value },
    tools: {
      ...(base?.tools ?? {}),
      vectors: app.world.vectors,
      momentum: app.world.showMomentum,
      trails: allTrails.value,
      accel: accelOn.value,
      components: componentsOn.value,
      fbd: fbdOn.value,
      netForce: netForceOn.value,
      graphs: graphs.value.map((g) => ({ ...g })),
      energy: energyBars.value ? { ...energyBars.value } : null,
      stopwatch: stopwatch.value.visible ? { auto: stopwatch.value.auto } : null,
      grid: gridOn.value,
      origin: { ...origin.value },
    },
  });
}

/** Load an experiment preset (clears the scene; captions explain the Release flow). */
export function runPreset(app: App, id: string): boolean {
  const p = presetById(id);
  if (!p) return false;
  loadScene(app, presetScene(id));
  for (const cmd of p.after ?? []) app.runText(cmd);
  app.toast(`${p.icon} ${p.name} ready`, 'success');
  return true;
}

/** Put the presets in the menu's Experiments ring and the command parser. */
export function registerPresets(): void {
  for (const p of PRESETS) {
    if (experimentRegistry.some((e) => e.id === p.id)) continue;
    experimentRegistry.push({
      id: p.id,
      icon: p.icon,
      label: p.short ?? p.name,
      names: [p.name, ...p.aliases],
      run: (app) => runPreset(app, p.id),
    });
  }
}
