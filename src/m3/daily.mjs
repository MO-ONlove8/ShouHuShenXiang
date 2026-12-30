// design/daily-buff-execution-rules.md §§1–4 and FR-442/464.
// Applied to a private copy of the M2 tables, after the A01/A03 overlay.
import dailyRules from '../../data/m3_daily.json' with {type:'json'};

/** Attach the remaining item parameters to an existing battleTables() object. */
export function configureDaily(data) {
  const byId = new Map(data.dailyItems.items.map(item => [item.id, item]));
  if (dailyRules.schema_version !== 1) throw Error('Unsupported daily item tuning');
  for (const [id, spec] of Object.entries(dailyRules.items)) {
    const item = byId.get(id);
    if (!item) throw Error('Missing daily item '+id);
    Object.assign(item, spec, {implemented:true});
  }
  return data;
}
