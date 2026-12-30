interface WindowMetrics {
    windowWidth?: number;
    windowHeight?: number;
    screenWidth?: number;
    screenHeight?: number;
    statusBarHeight?: number;
    safeArea?: {top?: number};
}
// One coordinate system for hit testing, the two ranks and spell origins.
export const rankPitch=46;
export const boardBottom=86;
export const seatX=(slot:number)=>37.5+52.5*(slot%7);
export const seatY=(slot:number,h:number)=>h-boardBottom-rankPitch*(1.5-Math.floor(slot/7));
export const castY=(slot:number,h:number)=>seatY(slot,h)-15;
export const summonOffset=244;
interface Host {
    getWindowInfo?: () => WindowMetrics;
    getSystemInfoSync?: () => WindowMetrics;
}
declare const wx: Host;
declare const tt: Host;
function platform(): Host | undefined {
    if (typeof wx !== 'undefined') return wx;
    if (typeof tt !== 'undefined') return tt;
    return undefined;
}
const valid = (n?:number): n is number => typeof n==='number' && Number.isFinite(n) && n>=0;

/** Called only on layout. Use the same centred, 390-wide stage as Battle.resize. */
export function battleHeaderOffset(height: number, host = platform()): number {
    if (!host) return 0;
    let info: WindowMetrics | undefined;
    try { info=host.getWindowInfo?.(); } catch { /* Older clients use system info. */ }
    if (!info) {
        try { info=host.getSystemInfoSync?.(); } catch { /* Use a compact fallback. */ }
    }
    const bar=info?.statusBarHeight, safe=info?.safeArea?.top;
    if (!valid(bar) && !valid(safe)) return 24;
    const inset=Math.max(valid(bar)?bar:0,valid(safe)?safe:0);
    const w=info?.windowWidth || info?.screenWidth;
    const h=info?.windowHeight || info?.screenHeight;
    const scale=valid(w) && w && valid(h) && h ? Math.min(w/390,h/height) : 1;
    const margin=valid(h) ? Math.max(0,(h/scale-height)/2) : 0;
    return Math.min(64,Math.max(0,Math.round(inset/scale-margin)));
}
