/** Shared wording for the in-battle field guide. Enemy copy lives in EnemyGuide. */
export const guideWords={
    first:(name:string)=>'初遇 · '+name,
    inspect:'查看图鉴',
    title:'本局怪物图鉴',
    trait:'特点',
    counter:'应对',
    previous:'上一只',
    next:'下一只',
    resume:'继续战斗',
    page:(index:number,count:number)=>(index+1)+' / '+count,
} as const;
