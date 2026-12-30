// Serialized into Douyin game.js before Creator or any subpackage. Keep self-contained.
// D365. Only a new onShow can establish a visit. The navigation callback cannot.
export function installSidebar(tt, amount) {
    if (typeof tt.onShow !== 'function' || typeof tt.checkScene !== 'function' ||
        typeof tt.navigateToScene !== 'function') return;
    const scenes = ['021036', '101036', '181036', '261036'];
    let request = 0;
    const bridge = {
        supported: false, visitAt: 0, amount,
        open(fail) {
            if (!bridge.supported) return fail();
            const id = ++request;
            function reject() {
                if (id === request) { request++; fail(); }
            }
            try {
                tt.navigateToScene({scene:'sidebar', fail:reject});
            } catch { reject(); }
        }
    };
    try {
        tt.onShow(info => {
            request++;
            bridge.visitAt = info && scenes.includes(info.scene) ? Date.now() : 0;
        });
        tt.checkScene({
            scene:'sidebar',
            success(result) { bridge.supported = result?.isExist === true; },
            fail() { bridge.supported = false; }
        });
    } catch { return; }
    if (typeof GameGlobal !== 'undefined') GameGlobal.__m5Sidebar = bridge;
    if (typeof globalThis !== 'undefined') globalThis.__m5Sidebar = bridge;
}
