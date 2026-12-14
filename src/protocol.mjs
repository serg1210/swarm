// The host checks the pinned commit, never the volunteer's mutable worktree.
// Repository text is only a presence test. Never run or copy it into a comment.
import { run } from './util.mjs';

export const protocolUrl = 'https://github.com/serg1210/swarm/blob/main/SWARM.md';
export const startHere = `**Start here.** This repository uses the [Swarm protocol](${protocolUrl}). Read it before coding.`;
export const guideTitle = 'Start here · This repository uses the Swarm protocol';
export const guideMarker = '<!-- swarm-protocol:v1 -->';
export const guideBody = [
  startHere,
  'Choose a published task and wait for Swarm to confirm your claim before editing.',
  'Swarm updates one signed progress comment on that task. Finish or release the task when you stop.',
  'Keep prompts, code, credentials and private details out of public updates.',
  guideMarker,
].join('\n\n');

export async function hasProtocolReference({ dir, base }) {
  if (!dir || !base) return false;
  const result = await run('git', [
    'grep', '--no-textconv', '-I', '-i', '-l', '-E',
    '-e', 'swarm[[:space:]-]+(communication[[:space:]-]+)?protocol|(^|[/( ])swarm(-protocol)?[.]md([)#[:space:]]|$)',
    base, '--', 'README*', 'AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING*', 'SWARM.md',
    '.github/README*', '.github/CONTRIBUTING*', '.github/copilot-instructions.md',
    'docs/README*', 'docs/SWARM*.md',
  ], { cwd: dir });
  if (result.code === 1) return false;
  if (result.code !== 0) throw new Error('Could not check the Swarm protocol at the task base.');
  return true;
}
