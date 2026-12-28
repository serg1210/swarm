// Read from the owner on demand. Neither a page nor a board becomes a Swarm task.
import { canonical, positiveId, proposalRepo } from './proposal-repo.mjs';
import { esc, link } from './discovery-view.mjs';

const size = 50;
const modes = { all: 'All', open: 'Open', closed: 'Closed', pulls: 'Pull requests',
  milestones: 'Milestones', boards: 'Boards' };
// GitHub filters its issue and pull request pages to open items unless the link has a query.
const sources = { all: 'issues?q=is%3Aissue', open: 'issues', closed: 'issues?q=is%3Aissue+is%3Aclosed',
  pulls: 'pulls?q=is%3Apr' };
const button = (action, title, extra = '') =>
  `<button type="button" class="btn" data-browse="${action}" ${extra}>${esc(title)}</button>`;

function coordinates(meta) {
  const repo = meta.full_name.toLowerCase();
  if (!canonical(repo) || !positiveId(meta.id)) throw Error('Invalid project');
  const owner = repo.split('/')[0];
  const scope = meta.owner?.type === 'Organization' ? 'orgs' : 'users';
  return { repo, owner, scope, root: 'https://github.com/' + repo };
}

function pathFor(project, query) {
  const { repo, scope, owner } = project;
  const { mode, page, milestone, board, after } = query;
  if (mode === 'boards') {
    const suffix = board ? '/' + board + '/items' : '';
    return scope + '/' + owner + '/projectsV2' + suffix + '?per_page=' + size +
      (after ? '&after=' + encodeURIComponent(after) : '');
  }
  const type = mode === 'milestones' || mode === 'pulls' ? mode : 'issues';
  const state = mode === 'open' || mode === 'closed' ? mode : 'all';
  const sort = type === 'milestones' ? 'due_on' : 'created';
  return `repos/${repo}/${type}?state=${state}&sort=${sort}&direction=desc&per_page=${size}&page=${page}` +
    (milestone ? '&milestone=' + milestone : '');
}

// Parse the pagination coordinate only. Never follow an API-provided URL.
function nextPage(header, query, count) {
  const match = /<([^>]+)>;\s*rel="next"/.exec(header || '');
  if (!match) return !header && query.mode !== 'boards' && count === size ? query.page + 1 : null;
  if (query.mode !== 'boards') return query.page + 1;
  const cursor = new URL(match[1]).searchParams.get('after');
  if (!cursor || cursor === query.after) throw Error('Invalid next page');
  return cursor;
}

// Items of the repository being browsed need no repository name.
function issueRow(item, repo, type, named = false) {
  if (!positiveId(item?.number) || !['open','closed'].includes(item.state) || !item.title) return null;
  const pull = type === 'pulls' || type === 'PullRequest' || !!item.pull_request;
  const path = (pull ? '/pull/' : '/issues/') + item.number;
  const url = 'https://github.com/' + repo + path;
  if (item.html_url?.toLowerCase() !== url) return null;
  const assigned = (item.assignees || []).map(a => '@' + a.login).join(', ');
  const state = item.merged_at || item.pull_request?.merged_at ? 'merged' : item.state;
  const info = [pull ? 'Pull request' : 'Issue', state, item.draft && 'draft', item.locked && 'locked',
    item.milestone?.title, assigned].filter(Boolean);
  return `<li>${link(url, (named ? repo + ' ' : '') + '#' + item.number + ' ' + item.title)}<small>${esc(info.join(', '))}</small></li>`;
}

function workRow(item, project, query) {
  const { owner, root, repo, scope } = project;
  if (query.mode === 'milestones') {
    if (!positiveId(item?.number) || !item.title || !['open', 'closed'].includes(item.state)) return null;
    return `<li>${link(root + '/milestone/' + item.number, item.title)}
      <small>${item.state === 'closed' ? 'Milestone closed. ' : ''}${esc(item.open_issues)} open, ${esc(item.closed_issues)} closed</small>
      ${button('milestone', 'Show issues', 'data-number="' + item.number + '"')}</li>`;
  }
  if (query.mode !== 'boards') return issueRow(item, repo, query.mode);
  const base = 'https://github.com/' + scope + '/' + owner + '/projects/';
  if (!query.board) {
    if (item?.public !== true || !positiveId(item.number) || item.owner?.login?.toLowerCase() !== owner) return null;
    return `<li>${link(base + item.number, item.title)}
      <small>${esc(item.short_description)}</small>
      ${button('board', 'Show items', 'data-number="' + item.number + '"')}</li>`;
  }
  // An owner's board can span repositories. Keep each item's original destination.
  const data = item?.content;
  const slug = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/\d+$/i.exec(data?.html_url)?.[1];
  const source = slug && proposalRepo(slug);
  const row = source && issueRow(data, source, item.content_type, source !== repo);
  if (row) return row;
  if (!positiveId(item?.id)) return null;
  const draft = item.content_type === 'DraftIssue';
  return `<li>${link(base + query.board + '?pane=issue&itemId=' + item.id,
    draft ? data?.title || 'Draft' : 'View item on GitHub')}<small>${draft ? 'Board draft' : 'Details unavailable'}</small></li>`;
}

function view(project, query, content, next, last) {
  const { owner, scope, root } = project;
  const { mode, board, milestone, page } = query;
  const tabs = Object.entries(modes).map(([key, label]) =>
    `<button type="button" data-browse="${key}" aria-pressed="${mode === key && !milestone}">${esc(label)}</button>`).join('');
  const heading = board ? 'Board #' + board : milestone ? 'Milestone #' + milestone : '';
  const boardUrl = 'https://github.com/' + scope + '/' + owner + '/projects' + (board ? '/' + board : '');
  const source = mode === 'boards' ? boardUrl : milestone ? root + '/milestone/' + milestone :
    root + '/' + (sources[mode] || mode);
  const paging = [page > 2 && mode !== 'boards' ? button('first', 'First page') : '', page > 1 ? button('previous', 'Previous page') : '',
    next ? button('next', 'Next page') : '', last > page + 1 ? button('last', 'Last page') : '', button('refresh', 'Refresh')].join('');
  return `<h2>Issues and pull requests</h2>
    <div class="seg" role="group" aria-label="Kind of work">${tabs}</div>
    ${heading ? `<h3>${esc(heading)}</h3>` : ''}
    ${mode === 'boards' ? '<p>These boards belong to the GitHub owner and may include other repositories.</p>' : ''}
    ${content}
    <div class="work-tools">${paging}${next || page > 1 ? `<span class="muted">Page ${page}${last ? ' of ' + last : ''}</span>` : ''}${link(source, 'Open this list on GitHub')}</div>`;
}

export function browseWork(meta, panel, request, message) {
  const project = coordinates(meta);
  let query = { mode: 'all', page: 1 };
  let active, next, last;
  const cursors = [], cache = new Map();
  async function render(refresh = false) {
    active?.abort();
    const controller = active = new AbortController();
    const path = pathFor(project, query);
    let page = cache.get(path);
    next = last = null;
    panel.hidden = false;
    panel.innerHTML = view(project, query, '<p role="status">Loading GitHub items…</p>');
    try {
      if (refresh || !page || Date.now() - page.time > 60000) {
        const response = await request(path, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (!response.ok) throw Error('GitHub unavailable');
        const data = await response.json();
        if (controller.signal.aborted) return;
        const rows = Array.isArray(data) ? data : data?.items || data?.projects;
        if (!Array.isArray(rows)) throw Error('Unexpected response');
        const links = response.headers.get('link');
        const end = query.mode !== 'boards' && /<([^>]+)>;\s*rel="last"/.exec(links || '');
        const total = end ? Number(new URL(end[1]).searchParams.get('page')) : null;
        const items = rows.map(row => workRow(row, project, query)).filter(Boolean);
        const warning = items.length < rows.length ? '<p>Some items could not be verified. Check GitHub for details.</p>' : '';
        page = { time: Date.now(), last: positiveId(total) && total >= query.page ? total : null,
          next: nextPage(links, query, rows.length),
          html: warning + (rows.length ? '<ul>' + items.join('') + '</ul>' : '<p>No public items on this page.</p>') };
        if (cache.size >= 8) cache.delete(cache.keys().next().value);
        cache.set(path, page);
      }
      next = page.next;
      last = page.last;
      panel.innerHTML = view(project, query, page.html, next, last);
    } catch {
      if (!controller.signal.aborted) panel.innerHTML = view(project, query,
        '<p role="status">' + esc(message('Could not load GitHub items. Refresh, or open this list on GitHub.')) + '</p>');
    }
  }
  render();
  return {
    stop() { active?.abort(); panel.hidden = true; },
    select({ browse, number }) {
      if (Object.hasOwn(modes, browse)) {
        query = { mode: browse, page: 1 };
        cursors.length = 0;
      } else if (browse === 'board' && positiveId(Number(number))) {
        query = { mode: 'boards', page: 1, board: Number(number) };
        cursors.length = 0;
      } else if (browse === 'milestone' && positiveId(Number(number))) {
        query = { mode: 'all', page: 1, milestone: Number(number) };
      } else if (browse === 'first' && query.mode !== 'boards') {
        query.page = 1;
      } else if (browse === 'last' && last) {
        query.page = last;
      } else if (browse === 'next' && next) {
        if (query.mode === 'boards') {
          cursors.push(query.after);
          query.after = next;
        }
        query.page++;
      } else if (browse === 'previous' && query.page > 1) {
        if (query.mode === 'boards') query.after = cursors.pop();
        query.page--;
      } else if (browse !== 'refresh') return;
      render(browse === 'refresh');
      panel.focus({ preventScroll: true });
    },
  };
}
