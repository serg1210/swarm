// A test reporter that fails the run when a test file prints a line to stdout that can corrupt its results.
//
// Under `node --test` each file sends its results over stdout. After a result, Node 22 reads the next bytes
// as another one: two of header, then a 32-bit size. When text follows in the same read and its third byte
// is not ASCII ("› step", "  ✓ ok"), the size is negative and the whole file fails with "Unable to
// deserialize cloned data". That needs unlucky timing, so this reports the line every time instead.

/** Whether the third byte of a line is not ASCII. */
export const risky = (line) => Buffer.from(line.slice(0, 3))[2] > 0x7f;

export default async function* cleanStdout(source) {
  const found = new Map();
  const midLine = new Map(); // a long line can arrive in pieces; only its start counts
  for await (const { type, data } of source) {
    if (type !== 'test:stdout') continue;
    const lines = data.message.split('\n');
    const line = lines.slice(midLine.get(data.file) ? 1 : 0).find(risky);
    midLine.set(data.file, lines.at(-1) !== '');
    if (line && !found.has(data.file)) found.set(data.file, line);
  }
  if (!found.size) return;
  process.exitCode = 1;
  yield '\nThese test files print a line to stdout that can corrupt their results. Send progress to stderr\n'
    + "with setLogSink((line) => process.stderr.write(line + '\\n')) from src/util.mjs, before the first test:\n";
  for (const [file, line] of found) yield `  ${file}: ${line.slice(0, 100)}\n`;
}
