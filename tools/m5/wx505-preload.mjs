/**
 * Single-threaded WeChat bridge. Inject the function body once per game process.
 * Example: installBattlePreload(wx, globalThis); globalThis.__prefetchArena();
 * StageArt calls globalThis.__loadArena(onMounted, onFailure, 'arena') on demand.
 * StageArt.dispose calls globalThis.__cancelArena() after settling the scene's
 * own pending promises. Keep this function self-contained for packaging.
 */
export function installBattlePreload(host, target) {
  const packs = new Map();
  let canPrefetch = true;

  function failure() {
    const error = new Error('Battle pack unavailable');
    error.kind = 'download';
    return error;
  }

  function begin(name, waiters) {
    packs.set(name, waiters);
    waiters.timer = setTimeout(() => finish(false), 30000);
    function finish(success) {
      if (packs.get(name) !== waiters) return;
      clearTimeout(waiters.timer);
      if (success) packs.set(name, true);
      else packs.delete(name);
      // A callback can request a retry synchronously. Detach the old job first.
      let threw = false, firstError;
      for (const waiter of waiters) {
        try {
          if (success) waiter.ok();
          else waiter.fail(failure());
        } catch (error) {
          if (!threw) firstError = error;
          threw = true;
        }
      }
      waiters.length = 0;
      if (threw) throw firstError;
    }
    try {
      host.loadSubpackage({name, success:() => finish(true), fail:() => finish(false)});
    } catch (error) {
      if (packs.get(name) !== waiters) throw error;
      finish(false);
    }
  }

  target.__loadArena = function (ok, fail, name) {
    if (name !== 'arena' && name !== 'foes' && name !== 'chapters') return fail(failure());
    canPrefetch = false;
    const job = packs.get(name);
    if (job === true) return ok();
    if (job) job.push({ok, fail});
    else begin(name, [{ok, fail}]);
  };
  target.__prefetchArena = function () {
    if (!canPrefetch) return;
    canPrefetch = false;
    begin('arena', []);
    if (!packs.has('foes')) begin('foes', []);
  };
  target.__cancelArena = function () {
    for (const [name, job] of packs) {
      if (job === true) continue;
      clearTimeout(job.timer);
      job.length = 0;
      packs.delete(name);
    }
  };
}
