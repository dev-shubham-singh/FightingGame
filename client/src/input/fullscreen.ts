type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

export const canFullscreen = () => !!(document.documentElement.requestFullscreen || (document.documentElement as FsEl).webkitRequestFullscreen);
export const isFullscreen = () => !!(document.fullscreenElement || (document as FsDoc).webkitFullscreenElement);
/** Launched from the home screen icon: already without browser bars. */
export const isInstalled = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Must be called from a tap or click. Locks landscape where the browser allows it. */
export async function enterFullscreen() {
  const el = document.documentElement as FsEl;
  try {
    if (!isFullscreen()) {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else el.webkitRequestFullscreen?.();
    }
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    // Denied or unsupported (iPhone Safari): the game still works in the page.
  }
}

export function toggleFullscreen() {
  if (!isFullscreen()) return void enterFullscreen();
  if (document.exitFullscreen) void document.exitFullscreen().catch(() => {});
  else (document as FsDoc).webkitExitFullscreen?.();
}
