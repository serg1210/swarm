export function proposalHistory(key, rows, complete) {
  if (!complete) return {state:'unknown', record:null};
  const matches = rows.filter(row => row.repo === key.repo && row.id === key.id).sort((a,b) => a.number - b.number);
  const pending = matches.find(row => row.state === 'open');
  if (pending) return {state:'pending', record:pending};
  if (matches.length) return {state:'closed', record:matches.at(-1)};
  return {state:'missing', record:null};
}
