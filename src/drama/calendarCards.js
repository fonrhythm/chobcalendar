// Merge platform airings only in the calendar presentation, not the source rules.
export function calendarCards(rows) {
  const cards = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.dramaId, row.date, row.episode, row.status]);
    const existing = cards.get(key);
    if (existing) existing.airings.push({...row});
    else cards.set(key, {...row, airings: [{...row}]});
  }
  return [...cards.values()];
}
