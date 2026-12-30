// Approved V2 front views, in original 1536 × 1024 source pixels [left, top, right, bottom).
// chest and split are shoulder / leg-root heights relative to the trimmed silhouette.
// The boulder and club stay in the illustrated hand throughout the stride.
module.exports={
    marcher:      {rect:[520,102,802,386], gait:'biped', chest:.64, split:.80},
    runner:       {rect:[616, 28,818,298], gait:'quad',  chest:.68, split:.80},
    thrower:      {rect:[610, 66,844,330], gait:'biped', chest:.68, split:.84},
    charger:      {rect:[580, 58,860,300], gait:'quad',  chest:.61, split:.76},
    striker:      {rect:[654, 86,972,324], gait:'biped', chest:.49, split:.77},
    weaver:       {rect:[561, 79,805,288], gait:'biped', chest:.74, split:.86},
    tide_film:    {rect:[486, 74,720,326], gait:'float', chest:.64, split:.81},
    frost_shell:  {rect:[ 34, 33,376,328], gait:'quad',  chest:.55, split:.75},
    flame_coat:   {rect:[596, 13,851,298], gait:'biped', chest:.70, split:.84},
    thunder_mark: {rect:[ 52, 24,351,348], gait:'quad',  chest:.67, split:.80},
    wind_sail:    {rect:[592, 34,882,289], gait:'wing',  chest:.61, split:.81},
    shifter:      {rect:[448, 90,624,344], gait:'biped', chest:.60, split:.80},
};
