// A check-in is the first line of a comment on the presence issue. Some hosted agent sessions
// add their own lines below every comment they post, so anything after the first line break is
// ignored. The first line itself stays strict: no text before it and none after the time.
// Plain JavaScript with no imports, so the page and Node's tests load the same file.

const active = /^Swarm active (core|gtm) (codex|claude|hermes|opencode|other) (coding|testing|reviewing)(?: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z)?$/;

/** [line, project, agent, phase] when the comment opens with an active check-in, or null. */
export function checkIn(body) {
  return active.exec(String(body || '').trim().split(/\r\n?|\n/, 1)[0].trimEnd());
}
