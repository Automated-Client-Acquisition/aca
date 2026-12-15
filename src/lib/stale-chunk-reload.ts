// Every deploy renames the hashed files under /assets and the previous build's
// files stop being served. A tab that was opened before the deploy still holds
// the old entry script, so the next lazy route it opens asks for chunks that now
// 404 and the page goes blank. Vite reports that as `vite:preloadError`; the fix
// is to load the new build. index.html is served `max-age=0, must-revalidate`,
// so a plain reload picks up the current asset names.

const RELOAD_KEY = "aca:stale-chunk-reload-at";
// One automatic reload per window of this length. If the chunk is still missing
// after a reload (a real outage, or an offline tab) we let the error surface
// instead of reloading in a loop.
const RELOAD_COOLDOWN_MS = 60_000;

function reloadedRecently(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    return Date.now() - last < RELOAD_COOLDOWN_MS;
  } catch {
    // No sessionStorage means no loop guard, so do not reload at all.
    return true;
  }
}

export function installStaleChunkReload(): void {
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadedRecently()) return;
    try {
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      return;
    }
    // Stops Vite rethrowing the import error while the page is being replaced.
    event.preventDefault();
    window.location.reload();
  });
}
