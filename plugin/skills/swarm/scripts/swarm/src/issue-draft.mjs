import { validateRepo } from './sponsor.mjs';

function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(field + ' must be nonblank text');
}

export function metadata(value, field) {
  requireText(value, field);
  if (value.length > 120 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)) {
    throw new Error(field + ' must be one line of at most 120 characters without controls');
  }
  return value.trim();
}

// Bidi overrides, isolates, zero-width marks and other controls can make the text
// an agent follows differ from what a reviewer sees. `allowed` is removed first.
export function rejectHidden(value, field, allowed = /(?!)/g) {
  if (/[\p{Cc}\p{Cf}]/u.test(value.replace(allowed, ''))) {
    throw new Error(field + ' must not contain control or format characters');
  }
}

function editableFiles(paths) {
  if (!Array.isArray(paths) || !paths.length || paths.length > 10) {
    throw new RangeError('Supply 1 to 10 editable paths');
  }
  const files = new Set();
  for (const file of paths) {
    // Swarm interprets paths as globs. Allow only literal, non-hidden segments.
    if (typeof file !== 'string' || !/^(src|test)\//.test(file) || !/\.[cm]?js$/.test(file) ||
        !file.split('/').every(part => /^[\w-][\w.-]*$/.test(part))) {
      throw new Error('Expected a literal JavaScript file under src/ or test/');
    }
    if (files.has(file)) throw new Error('Editable paths must be distinct');
    files.add(file);
  }
  return [...files];
}

// Only the coordinates come from discovery. The maintainer supplies all task text
// and the offline test. The caller decides whether to save the proposed files.
export function issueDraft({ repo, issue, title, outcome, goal, acceptance, paths, testSource, taskProject = 'core', ready = false }) {
  validateRepo(repo);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(taskProject)) throw new Error('Expected a lowercase project id');
  if (!Number.isSafeInteger(issue) || issue < 1) throw new RangeError('Expected a positive issue number');
  requireText(goal, 'goal');
  rejectHidden(goal, 'goal', /\r\n|\n|\t/g);
  requireText(testSource, 'testSource');
  if (!Array.isArray(acceptance) || !acceptance.length) throw new TypeError('Supply acceptance criteria');
  const bullets = Array.from(acceptance, item => {
    requireText(item, 'acceptance item');
    if (/[\r\n\v\f\u0085\u2028\u2029]/.test(item)) throw new Error('Each acceptance item must fit on one line');
    rejectHidden(item, 'acceptance item');
    return '- ' + item.trim();
  });

  const id = 'issue-' + issue;
  const sourceIssue = 'https://github.com/' + repo + '/issues/' + issue;
  const meta = {
    title: metadata(title, 'title'), outcome: metadata(outcome, 'outcome'),
    status: ready === true ? 'ready' : 'draft', size: 'S', sourceIssue, paths: editableFiles(paths),
    verify: ['node --test .swarm/projects/' + taskProject + '/tasks/' + id + '.test.mjs'],
  };
  const fields = Object.entries(meta).map(([key, value]) => key + ': ' + JSON.stringify(value));
  const markdown = [
    '---', ...fields, '---', '', 'Source issue ' + sourceIssue, '',
    '## Goal', goal.trim(), '', '## Acceptance', ...bullets, '',
  ].join('\n');
  return { id, markdown, testSource };
}
