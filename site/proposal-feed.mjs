export async function readProposals(get, parse) {
  const records = new Map();
  try {
    for (let page = 1; page <= 100; page++) {
      const batch = await get(page);
      if (!Array.isArray(batch)) break;
      for (const issue of batch) {
        const record = parse(issue);
        if (record) records.set(record.number, record);
      }
      if (batch.length < 100) return {records:[...records.values()], complete:true};
    }
  } catch { /* Keep partial rows for diagnostics. Only a complete feed establishes status. */ }
  return {records:[...records.values()], complete:false};
}
