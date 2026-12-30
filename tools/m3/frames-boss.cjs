// Source sheets: production/art/boss-character/生成图鉴-2026-12-14-v2/boss-<name>.png.
// All four face left. Rects are [left, top, right, bottom, bodyX?, exclusions?].
// All coordinates are absolute pixels in the original 1536 × 1024 sheet.
// Right and bottom are exclusive. Body anchors follow the torso, not the reach.
// Attack order is anticipation, wind-up, contact/release, recovery.

// The boar's ivory tips overlap the illustrated wall. Leave a short window for each.
const brace=[70,706,400,962,224,[[70,706,89,820],[70,820,77,884],[70,884,89,962]]];
const recover=[1231,713,1529,963,1387,[[1231,713,1249,830],[1231,830,1238,889],[1231,889,1249,963]]];
const halt=[1277,400,1526,655,1399];
const shoulder=[100,704,405,991,237];
const lower=[1239,696,1535,991,1377];
const closed=[1170,370,1530,671,1340];
const lava=[667,383,952,628,814];
const settled=[1193,700,1535,980,1362];

module.exports={
    raider:{
        hero:[9,32,637,630,335],
        walk:[
            [886,48,1281,377,1098,[[886,166,912,219]]],
            brace,halt,recover
        ],
        attack:[
            brace,
            [489,731,781,961,634],
            [867,684,1159,959,1013],
            recover
        ],
        // Telegraph, boar airborne, feet planted. The rider never strikes.
        special:[
            [657,435,941,655,805],
            [947,405,1264,646,1091,[[947,494,965,531],[1199,568,1264,646],[1091,606,1199,646]]],
            halt
        ]
    },
    siege:{
        hero:[5,4,621,630,285,[[600,430,621,585]]],
        walk:[
            [922,30,1196,315,1036],shoulder,
            [598,345,906,634,740],lower
        ],
        attack:[
            shoulder,
            [512,651,765,992,626],
            [861,722,1144,992,1020],
            lower
        ],
        // Lift and shoulder lock. Bind lock to the actual final armor window.
        special:[
            [925,338,1210,636,1056,[[925,492,936,519],[1176,482,1210,529]]],
            [1265,330,1527,636,1372,[[1265,452,1287,521],[1482,453,1527,532]]]
        ]
    },
    tide_thunder:{
        hero:[10,35,741,674,365,[[681,35,741,355]]],
        walk:[[18,726,353,963,178],closed,[1196,726,1530,963,1356]],
        attack:[
            [18,726,353,963,178],
            [408,725,745,964,571],
            // The detached orb belongs to the projectile renderer. Keep the lower tentacle.
            [820,725,1146,964,976,[[820,779,861,886]]],
            [1196,726,1530,963,1356]
        ],
        // Only expose after a real launch, then close.
        special:[[745,376,1164,670,952],closed]
    },
    magma_frost:{
        hero:[6,18,665,605,347,[[636,18,665,322]]],
        walk:[[918,61,1259,318,1092],lava,settled],
        // The drawing supplies lava strikes only. Ice stances use special[2].
        attack:[
            [10,681,405,980,222],
            [414,682,775,980,602],
            [800,682,1171,982,989,[[800,753,805,848],[800,848,844,982]]],
            settled
        ],
        // Magma, neutral during either transition, frost.
        special:[lava,[953,384,1240,628,1101],[1241,372,1528,628,1389]]
    }
};
