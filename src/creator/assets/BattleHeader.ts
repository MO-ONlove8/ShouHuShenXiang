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
// Palm / staff tips measured on the five front-facing release poses. Leave
// the tier badge and hit box in place even while the character springs up.
const handOffsets:Record<string,readonly [number,number]>={
    wind:[16,2],water:[-8,4],fire:[16,-3],thunder:[17,-5],ice:[17,-5]
};
/** Both the charge and the projectile use handX(unit.slot,unit.god). */
export const handX=(slot:number,god:string):number=>seatX(slot)+(handOffsets[god]?.[0]??0);
/** Example: handY(unit.slot,designHeight,unit.god). */
export const handY=(slot:number,h:number,god:string):number=>seatY(slot,h)+(handOffsets[god]?.[1]??-15);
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
