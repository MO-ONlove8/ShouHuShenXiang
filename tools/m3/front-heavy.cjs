// Approved V2 turnaround sheets, 1536 × 1024. Pixel bounds use [L,T,R,B).
// chest and split are normalized shoulder / leg-root heights from the top
// of the visible silhouette. The wing and float rows use the tail root.
module.exports={
    shield:   {rect:[548,50,817,313],gait:'biped',chest:.49,split:.81},
    stubborn: {rect:[676,16,898,309],gait:'quad',chest:.60,split:.72},
    steady:   {rect:[548,35,811,301],gait:'biped',chest:.31,split:.73},
    // The V2 front body plates retain a turned head on these two sheets.
    recoil:   {rect:[658,14,887,297],gait:'biped',chest:.34,split:.58},
    healer:   {rect:[591,21,910,363],gait:'biped',chest:.43,split:.88},
    reviver:  {rect:[592,27,917,349],gait:'biped',chest:.40,split:.76},

    // Folded ear armor and open ear armor are separate frontal illustrations.
    bulwark:  {rect:[696,372,994,695],gait:'quad',chest:.53,split:.73,
               open:[997,363,1504,698]},
    tempest:  {rect:[673,53,1021,324],gait:'wing',chest:.51,split:.63,
               exclude:[[673,53,721,100]]},
    raider:   {rect:[640,45,880,379],gait:'quad',chest:.64,split:.76},
    tide_thunder:{rect:[682,49,1000,331],gait:'float',chest:.56,split:.72},
    siege:    {rect:[614,27,922,322],gait:'biped',chest:.44,split:.75,
               exclude:[[614,27,621,174]]},
    magma_frost:{rect:[630,45,918,323],gait:'quad',chest:.60,split:.72}
};
