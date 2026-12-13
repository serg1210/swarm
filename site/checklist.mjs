// A compact Markdown snapshot of one version. The caller displays this as text.
const line = value => String(value ?? '').replace(/\s+/gu, ' ').trim();

export function versionChecklist(ms) {
  if (!Array.isArray(ms?.tasks) || !ms.tasks.length) return '';
  const header = ['## ' + line(ms.title), line(ms.benefit)].filter(Boolean);
  const rows = ms.tasks.map(task => {
    const mark = task.state === 'm' || task.state === 'done' ? 'x' : ' ';
    const label = line(task.outcome) || line(task.title);
    return `- [${mark}] ${line(task.ref)} — ${label}`;
  });
  return [...header, '', ...rows].join('\n');
}
