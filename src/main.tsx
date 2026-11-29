const params = new URLSearchParams(location.search);
const root = document.getElementById('app')!;

if (params.has('output')) {
  import('./app/outputPage').then((m) => m.mountOutput(root));
} else if (params.has('snapshot')) {
  import('./app/snapshot').then((m) =>
    m.renderSnapshot(root, {
      theme: params.get('theme') ?? undefined,
      bigText: params.has('big'),
      colorBlind: params.has('cb'),
    }),
  );
} else {
  import('./app/boot').then((m) => m.boot(root));
}
