/**
 * The `?output=1` popup: nothing but the composited output, filling the window (black bars keep 16:9).
 * The stream comes from the LiveLab window that opened it.
 */
export function mountOutput(root: HTMLElement): void {
  document.title = 'LiveLab Output';
  document.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
  root.innerHTML = '';
  const video = document.createElement('video');
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.setAttribute('aria-label', 'LiveLab output');
  video.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:#000';
  const msg = document.createElement('p');
  msg.style.cssText =
    'position:fixed;inset:0;margin:auto;height:2em;text-align:center;color:#9aa4b8;font:16px system-ui,sans-serif';
  root.append(video, msg);
  let current: MediaStream | null = null;
  const poll = () => {
    let s: MediaStream | null;
    try {
      s = (window.opener as Window | null)?.__livelabOutput?.stream ?? null;
    } catch {
      s = null; // opener gone or cross-origin
    }
    if (s !== current) {
      current = s;
      video.srcObject = s;
      if (s) void video.play().catch(() => undefined);
    }
    msg.textContent = s
      ? ''
      : 'Open this window from LiveLab: Help → Zoom / Meet / Teams → Open output window.';
    msg.hidden = !!s;
  };
  poll();
  window.setInterval(poll, 500);
}
