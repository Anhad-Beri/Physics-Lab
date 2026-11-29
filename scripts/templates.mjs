// Regenerates src/lessons/templates/*.json from the template builders (src/lessons/templates/*.ts).
import { spawnSync } from 'node:child_process';

const r = spawnSync(
  'npx',
  ['vitest', 'run', '--config', 'vitest.physics.config.ts', 'tests/physics/templates.test.ts'],
  {
    env: { ...process.env, UPDATE_TEMPLATES: '1' },
    stdio: 'inherit',
    shell: true,
  },
);
process.exit(r.status ?? 1);
