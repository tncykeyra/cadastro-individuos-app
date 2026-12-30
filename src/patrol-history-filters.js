const normalize = value => String(value ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();

export function matchesPatrolHistoryQuery(value, query = '') {
  const needle = normalize(query);
  return !needle || normalize(value).includes(needle);
}

export function comparePatrolSessionOrder(leftTimestamp, rightTimestamp, direction = 'newest') {
  const left = Number(leftTimestamp) || 0;
  const right = Number(rightTimestamp) || 0;
  return direction === 'oldest' ? left - right : right - left;
}
