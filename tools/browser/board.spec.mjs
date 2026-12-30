import { test as base, expect } from 'playwright/test';
import { readFile } from 'node:fs/promises';
import { openLink, startNote } from '../../site/help.mjs';

// No sockets. Serve the actual Pages files at a virtual same-origin loopback
// address, including the paired start endpoint. Unexpected requests fail.
const origin = 'http://127.0.0.1:53001';
const repo = 'serg1210/swarm';
const start = '[data-action="contribute"]';
const second = 'core/ready';

function snapshot() {
  const at = Date.now();
  return {
    generatedAt: new Date(at).toISOString(), recent: [], byProject: {}, fame: [],
    activity: { comments: { at, rows: [] }, pulls: { at, rows: [] } },
    projects: [{
      id: 'core', name: 'Sample tools', repoId: 1461940868, tasks: [
        { ref: 'core/first', title: 'Initial task', state: 'open', size: 'S' },
        { ref: second, title: 'Observability', state: 'open', size: 'S' },
      ],
    }, { id: 'gtm', name: 'Communications', repoId: 1461940868, tasks: [] }],
  };
}

const test = base.extend({
  board: async ({ page }, use) => {
    const errors = [], launches = [], assets = new Set();
    page.on('pageerror', error => errors.push(error.message));
    // Deliberately draw the second task to catch the historical first-row mismatch.
    await page.addInitScript(() => { Math.random = () => 0.75; });
    async function open(query = '', blockVendors = false, data = snapshot()) {
      await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        const path = url.pathname;
        if (url.origin === origin && path === '/start' && request.method() === 'POST') {
          const authenticated = request.headers().authorization === 'Bearer ' + 'b'.repeat(64);
          if (!authenticated) errors.push('Expected the paired launch credential');
          launches.push(request.postDataJSON());
          return route.fulfill({ status: 202, json: { login: 'tester' } });
        }
        if (request.method() === 'GET') {
          if (url.origin === 'https://api.github.com' &&
              ['/issues', '/pulls', '/issues/comments'].some(p => path === '/repos/' + repo + p)) {
            return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [] });
          }
          if (url.origin === origin && path === '/swarm/data.json') return route.fulfill({ json: data });
          if (url.origin === origin && /^\/swarm\/projects\/[\w.-]+\.(css|woff2|svg|webp)$/.test(path)) {
            const body = await readFile(new URL('../../site/' + path.slice(7), import.meta.url));
            const types = { css:'text/css', woff2:'font/woff2', svg:'image/svg+xml', webp:'image/webp' };
            return route.fulfill({ body, contentType: types[path.split('.').at(-1)] });
          }
          if (url.origin === origin && /^\/swarm\/(?:(?:vendor\/)?[\w.-]+\.(?:mjs|css|html))?$/.test(path)) {
            const file = path.slice('/swarm/'.length) || 'index.html';
            if (file.startsWith('vendor/') && blockVendors) return route.abort();
            const contentType = file.endsWith('.css') ? 'text/css' :
              file.endsWith('.mjs') ? 'text/javascript' : 'text/html';
            try {
              const body = await readFile(new URL('../../site/' + file, import.meta.url));
              assets.add(file);
              return route.fulfill({ body, contentType });
            } catch (error) {
              errors.push(error.message);
              return route.abort();
            }
          }
        }
        errors.push(request.method() + ' ' + url.origin + path);
        return route.abort();
      });
      await page.goto(origin + '/swarm/' + (query || '?board=1'));
      await expect(page.locator('#project-rows ' + start)).toHaveCount(1);
    }
    await use({ open, launches, assets });
    expect(errors).toEqual([]);
  },
});

test('recommendation, Contribute and runner keep the same preview', async ({ page, board }) => {
  await board.open();
  await expect(page.locator('#help, #first-task, #adopt, #community-refresh, #community-status, #ask-ai, a[href="#help"]')).toHaveCount(0);
  await expect(page.getByText('How this is calculated')).toHaveCount(0);
  await expect(page.locator('#signals')).toBeVisible();
  await page.locator('#project-rows ' + start).click();
  await expect(page.locator('#cmd')).toContainText('connect --runner claude');
  await page.locator('#runner').selectOption('codex');
  await expect(page.locator('#cmd')).toContainText('connect --runner codex');
  await expect(page.locator('#preview-request')).toContainText('--task ' + second);
  expect(board.launches).toEqual([]);
});

test('shared tool links mount only the requested tool', async ({ page, board }) => {
  await board.open('#help');
  await expect(page.locator('#device-check')).toBeEnabled();
  await expect(page.locator('#first-task, #adopt')).toHaveCount(0);
  await page.goto(origin + '/swarm/#adopt');
  await expect(page.locator('#adopt summary')).toBeVisible();
  await expect(page.locator('#help, #first-task')).toHaveCount(0);
});

test('a missing deep link never silently substitutes an available task', async ({ page, board }) => {
  await board.open('?task=core/missing');
  await expect(page.locator('#first-task')).toContainText('missing or no longer open');
  await expect(page.locator('#dock')).toContainText('no longer open');
  await expect(page.locator('#cmd, #work')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

test('a connected computer starts the task chosen on the page and stays paired', async ({ page, board }) => {
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64));
  expect(new URL(page.url()).hash).toBe('');
  await page.locator('#project-rows ' + start).click();
  await expect(page.locator('#runner')).toHaveValue('codex');
  await page.locator('#work').evaluate(b => { b.click(); b.click(); });
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: second, runner: 'codex' }]);
  // A reload keeps the pairing for this tab, so the next task needs no new terminal command.
  await page.reload();
  await page.locator('#project-rows ' + start).click();
  await expect(page.locator('#work')).toBeEnabled();
});

test('paired consent starts once and waits for GitHub evidence', async ({ page, board }) => {
  await board.open('?task=core/first&runner=codex#pair=53001.' + 'b'.repeat(64));
  const button = page.locator('#work');
  await expect(button).toBeEnabled();
  expect(new URL(page.url()).hash).toBe('');
  expect(board.launches).toEqual([]);
  await button.evaluate(b => { b.click(); b.click(); });
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  await expect(page.locator('#join-status a, #work')).toHaveCount(0);
  expect(board.launches).toEqual([{ repo, ref: 'core/first', runner: 'codex' }]);
});

test('missing vendor assets preserve preview and literal search', async ({ page, board }) => {
  await board.open('', true);
  await page.locator('#project-search').fill('Observability');
  await expect(page.getByRole('button', { name: 'Communications', exact: true })).toHaveCount(0);
  await page.locator('#project-rows .sq[data-ref="core/ready"]').focus();
  await expect(page.locator('#task-tip')).toHaveAttribute('data-positioner', 'fallback');
  await page.keyboard.press('Escape');
  await page.locator('#project-rows ' + start).click();
  await expect(page.locator('#preview-request')).toContainText('--task ' + second);
  expect(board.launches).toEqual([]);
});

test('@vendor fuzzy search finds the project by a misspelled task title', async ({ page, board }) => {
  await board.open();
  const other = page.locator('#project-rows .pname', { hasText: 'Communications' });
  const match = page.locator('#project-rows .pname', { hasText: 'Sample tools' });
  const search = page.locator('#project-search');
  await expect(other).toBeVisible();
  await search.fill('Observabilty');
  await expect(other).toBeHidden();
  await expect(match).toBeVisible();
  await search.clear();
  await expect(other).toBeVisible();
  expect(board.assets.has('vendor/fuse.mjs')).toBe(true);
});

test('@vendor task popover survives scroll and resize, then returns focus', async ({ page, board }) => {
  await board.open();
  const square = page.locator('#project-rows .sq[data-ref="core/ready"]');
  const tip = page.locator('#task-tip');
  await square.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await square.focus();
  await page.keyboard.press('Enter');
  await expect(tip).toBeVisible();
  await expect(tip).toHaveAttribute('data-positioner', 'floating');
  expect(board.assets.has('vendor/floating.mjs')).toBe(true);
  await page.evaluate(() => scrollBy(0, 25));
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width: width - 12, height: height - 30 });
  await expect(tip).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await expect(square).toBeFocused();
});

test('Copy and Contribute use the same task without starting a run', async ({ page, board }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async text => { window.lastCopy = text; },
    } });
  });
  await board.open('?task=' + second);
  await page.locator('#close-dock').click();
  await page.locator('#ask-ai').click();
  await expect(page.locator('#ai-status')).toContainText('Copied');
  expect(await page.evaluate(() => window.lastCopy)).toContain('--task ' + second);
  await page.locator('#project-rows ' + start).click();
  await expect(page.locator('#preview-request')).toContainText('--task ' + second);
  expect(board.launches).toEqual([]);
});

// Exercise the shipped view in a sandboxed MCP host. No external service,
// browser account, local connector, donation or public GitHub write is needed.
base('Claude project board follows the current run and explores tasks inline', async ({ page }) => {
  const { projectHtml } = await import('../../plugin/skills/swarm/scripts/swarm/src/project-app.mjs');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const data = {
    repo, name: 'Swarm core', at: new Date().toISOString(), boardAvailable: true,
    focus: 'core/title', running: true, stage: 2, status: 'Writing changes', refresh: { job: 'demo' },
    milestone: { title: 'v1.0 Promises', done: 1, total: 2, percent: 28, benefit: 'See the forecast' },
    tasks: [
      { ref: 'core/title', state: 'working', title: 'Remove invisible characters from task titles', mine: true },
      { ref: 'core/draft', state: 'open', title: 'Keep hidden characters out of task drafts', milestone: true },
      { ref: 'core/done', state: 'done', title: '<b>Plain text</b>', milestone: true },
    ],
  };
  await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}iframe{width:100%;border:none;height:780px}</style><iframe sandbox="allow-scripts"></iframe>');
  await page.evaluate(({ html, data }) => {
    const frame = document.querySelector('iframe');
    window.calls = [];
    window.addEventListener('message', ({ data: msg }) => {
      const respond = m => frame.contentWindow.postMessage({ jsonrpc: '2.0', ...m }, '*');
      if (msg.method === 'ui/initialize') respond({ id: msg.id, result: { hostContext: { theme: 'dark' } } });
      if (msg.method === 'ui/notifications/initialized') respond({ method: 'ui/notifications/tool-result', params: { structuredContent: data } });
      if (msg.method === 'tools/call') {
        window.calls.push(msg.params);
        Object.assign(data, { running: false, submitted: true, stage: 4, focusPr: 244, status: 'GitHub verification is pending.' });
        Object.assign(data.tasks[0], { state: 'review', pr: 244 });
        respond({ id: msg.id, result: { structuredContent: data } });
      }
    });
    frame.srcdoc = html;
  }, { html: projectHtml(), data });
  const card = page.frameLocator('iframe');
  await expect(card.locator('h1')).toHaveText('Swarm core');
  await expect(card.locator('#track .now')).toHaveText('Build');
  await expect(card.locator('#percent')).toHaveText('28%');
  await card.locator('#release').click();
  await expect(card.locator('.tile')).toHaveCount(2);
  await card.locator('.tile.done').click();
  await expect(card.locator('#selected')).toHaveText('<b>Plain text</b>');
  await expect(card.locator('#selected b')).toHaveCount(0);
  await card.locator('#mine').click();
  await expect(card.locator('.tile')).toHaveCount(1);
  await card.locator('#refresh').click();
  await expect(card.locator('#pr')).toHaveAttribute('href', 'https://github.com/serg1210/swarm/pull/244');
  await expect(card.locator('#track .past')).toHaveCount(4);
  await expect(card.locator('#status')).toContainText('verification is pending');
  expect(await card.locator('body').evaluate(b => b.scrollWidth <= b.clientWidth)).toBe(true);
  expect(await page.evaluate(() => window.calls)).toEqual([{ name: 'swarm_project', arguments: { job: 'demo' } }]);
  expect(errors).toEqual([]);
});

for (const size of [62, 1200]) {
  test('horizontal progress and exact task inspection at ' + size + ' tasks', async ({ page, board }) => {
    const data = snapshot();
    data.projects[0].tasks = Array.from({ length: size }, (_, i) => ({
      ref: 'core/item-' + i, title: 'Item ' + i, state: i % 2 ? 'done' : 'open', size: 'S',
    }));
    await board.open('', false, data);
    const row = page.locator('#project-rows .prow').filter({ hasText: 'Sample tools' });
    const strip = row.locator('.bar-sq');
    await expect(row.locator('.progress-text')).toContainText(size / 2 + ' / ' + size + ' done');
    expect(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= 34 &&
      el.querySelector('.bin').offsetHeight >= (innerWidth <= 940 ? 24 : 22))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (page.viewportSize().width >= 1200) {
      expect(await strip.evaluate(el => el.offsetWidth)).toBeGreaterThanOrEqual(300);
    }
    const target = strip.locator('input');
    await expect(target).toHaveAttribute('max', String(size - 1));
    expect(await target.evaluate(el => el.offsetHeight >= 24 && el.offsetWidth >= 24)).toBe(true);
    if (size === 62) await expect(strip.locator('.slice.o').first()).not.toHaveCSS('box-shadow', 'none');
    await target.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#piece-title')).toHaveText('Item 1');
    await page.keyboard.press('Escape');
    await page.locator('#stacked').click();
    await expect(page.locator('#stacked')).toHaveAttribute('aria-pressed', 'true');
    await target.focus();
    await page.keyboard.press('Home');
    await expect(page.locator('#piece-title')).toHaveText('Item 1');
    await page.keyboard.press('End');
    await expect(page.locator('#piece-title')).toHaveText('Item ' + (size - 2));
    await page.locator('#task-tip [data-task]').click();
    await expect(page.locator('#preview-request')).toContainText('--task core/item-' + (size - 2));
    expect(board.launches).toEqual([]);
  });
}

test('inline project cards filter with the row and open the exact chosen task', async ({ board, page }) => {
  const data = snapshot();
  data.projects[0].tasks.push({ ref: 'core/third', title: 'Third', state: 'open' });
  await board.open('', false, data);
  const drawer = page.locator('#project-rows .drawer');
  await expect(drawer.locator('.assignment')).toHaveCount(2);
  await drawer.getByText('Show 1 more').click();
  await expect(drawer.locator('.assignment')).toHaveCount(3);
  await page.locator('#project-search').fill('Communications');
  await expect(drawer).toBeHidden();
  await page.locator('#project-search').clear();
  await drawer.locator('[data-view-task="core/third"]').click();
  await expect(page.locator('#preview-request')).toContainText('--task core/third');
  expect(board.launches).toEqual([]);
});

test('real check-in format streams in the drawer and collapsed row, then disappears on stop', async ({ page, board }) => {
  const data = snapshot();
  const at = new Date(Date.now() - 5000).toISOString();
  const comment = { id: 555, created_at: at, updated_at: at, user: { login: 'example-worker' },
    issue_url: 'https://api.github.com/repos/' + repo + '/issues/120', body: 'Swarm active core codex coding' };
  const marker = (kind, props = {}) => '<!-- swarm:' + kind + ' ' + Buffer.from(JSON.stringify({
    task: 'core/first', signer: { id: 'test-user-1' }, kind, ...props,
  })).toString('base64') + ' -->';
  const claim = { ...comment, id: 558, issue_url: 'https://api.github.com/repos/' + repo + '/issues/52', body: marker('claim') };
  const progress = { ...claim, id: 559, body: marker('progress', { phase: 'checking', status: 'Checking links', step: 2, total: 4 }) };
  data.activity.comments.rows = [comment, claim, progress];
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await board.open('', false, data);
  const row = page.locator('#project-rows .prow').filter({ hasText: 'Sample tools' });
  const drawer = page.locator('#project-rows .drawer');
  await expect(drawer.locator('[data-line]')).toHaveCount(2);
  await expect(drawer.locator('a .ll-status')).toHaveText('Codex · coding');
  await expect(drawer.locator('.ll-task', { hasText: 'Initial task' })).toBeVisible();
  await expect(row.locator('.pulse')).toHaveCSS('animation-name', 'beat');
  await drawer.locator('[data-pin]').click();
  await expect(row.locator('.pin')).toBeVisible();
  await page.locator('#stacked').click();
  await expect(drawer.locator('[data-pin]')).toHaveAttribute('aria-pressed', 'true');
  await drawer.getByText('Clear highlight').click();
  await expect(row.locator('.pin')).toHaveCount(0);
  await row.locator('.pname').click();
  await expect(drawer).toHaveCount(0);
  await expect(row.locator('.ll-step')).toHaveText('step 2 of 4');
  await expect(row.locator('.ll-task', { hasText: 'Initial task' })).toBeVisible();
  await expect(page.locator('#dock')).not.toHaveClass(/\bon\b/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(row.locator('.pulse')).toHaveCSS('animation-name', 'none');
  comment.body = 'Swarm active core codex reviewing';
  data.activity.comments.at += 1000;
  await page.clock.fastForward(11000);
  const status = row.locator('.ll-status', { hasText: 'Codex · reviewing' });
  await expect(status).toBeVisible();
  expect(await status.evaluate(el => el.offsetHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  data.activity.comments.rows = [];
  data.activity.comments.at += 1000;
  await page.clock.fastForward(11000);
  await expect(page.locator('#project-rows [data-line], #project-rows .pulse')).toHaveCount(0);
  await row.locator('.pname').click();
  await drawer.getByText('All tasks →').click();
  await expect(page.locator('#tab-Tasks')).toHaveAttribute('aria-selected', 'true');
});

test('project disclosure, active reports and GitHub totals stay distinct', async ({ page, board }) => {
  const data = snapshot();
  const when = new Date(Date.now() - 10000).toISOString();
  const tasks = data.projects[0].tasks;
  tasks.push({ ref: 'core/manual', title: 'Manual', state: 'done', deliveredBy: 'maintainer' },
    { ref: 'core/built', title: 'Built', state: 'done' });
  data.merges = { at: Date.now(), total: 123, tasks: [{ ref: 'core/built', n: 23, merged: when, who: 'dev' }] };
  const user = { login: 'dev' };
  data.activity.pulls.rows.push({ number: 41, created_at: when, user, state: 'open', head: { ref: 'swarm/core/first/1234abcd' } });
  data.activity.comments.rows.push({ id: 3, user, created_at: when, updated_at: when, body: 'Swarm active core codex testing',
    issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/120' });
  await board.open('', false, data);
  const row = page.locator('.prow').filter({ hasText: 'Sample tools' });
  await expect(row.locator('.progress-text')).toContainText('2 / 4 done');
  await expect(row.locator('.breakdown')).toHaveText('1 merged · 1 by maintainer');
  await expect(page.locator('#bar-pace')).toContainText('123 merged PRs');
  await expect(page.locator('#report .ll-status')).toHaveText('Codex · testing');
  const drawer = page.locator('.drawer');
  await expect(drawer.locator('[data-line]')).toBeVisible();
  await row.locator('.pname').click();
  await expect(drawer).toHaveCount(0);
  await row.locator('.pr-count').click();
  await expect(drawer.locator('.assignment')).toHaveCount(1);
  await expect(drawer.locator('a')).toHaveAttribute('href', 'https://github.com/serg1210/swarm/pull/41');
  await drawer.locator('[data-pin]').click();
  await expect(row.locator('.pin')).toBeVisible();
  await row.locator('.sq').first().focus();
  await page.keyboard.press('End');
  await expect(row.locator('.sq').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await page.locator('#project-search').fill('Communications');
  await expect(drawer).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('one click on Contribute opens the chosen AI app with the task request', async ({ page, board, isMobile }) => {
  await board.open();
  await page.goto(origin + '/swarm/');
  const app = page.locator('#projects-app');
  const open = app.locator('a[data-open]').first();
  if (isMobile) {
    await expect(app.locator('[data-act=join]').first()).toHaveText('Contribute');
    await expect(open).toHaveCount(0);
    return;
  }
  // Keep the operating system out of the test: record the address instead of leaving the page.
  await page.evaluate(() => document.addEventListener('click', ev => {
    const link = ev.composedPath().find(el => el.matches?.('a[data-open]'));
    if (link) { window.opened = link.href; ev.preventDefault(); }
  }));
  await expect(open).toHaveText('Contribute with Claude');
  await open.click();
  await expect(app).toContainText('Claude opens with the request filled in');
  expect(await page.evaluate(() => window.opened)).toBe(openLink('core/first', repo, 'claude'));
  await app.locator('[data-agent=codex]').click();
  await expect(open).toHaveAttribute('href', openLink('core/first', repo, 'codex'));
  await app.locator('[data-agent=opencode]').click();
  await expect(open).toHaveCount(0);
  await expect(app.locator('[data-copy]').first()).toHaveText('Copy request for OpenCode');
  await expect(app).toContainText('OpenCode bills your provider for one task');
  expect(board.launches).toEqual([]);
});

test('an unconfirmed start asks before a second attempt', async ({ page, board, isMobile }) => {
  await board.open('?runner=claude#device=53001.' + 'b'.repeat(64));
  await page.clock.install();
  await page.goto(origin + '/swarm/');
  const app = page.locator('#projects-app');
  await app.getByRole('button', { name: /^Start with Claude/ }).first().click();
  await expect(app).toContainText('Waiting for GitHub');
  const copy = app.locator('[data-copy^="Preview one Swarm task"]');
  const expectAsk = async () => {
    await expect(app).toContainText('You already started “Initial task”.');
    await expect(copy).toHaveAttribute('data-copy', startNote('core/first', repo, 'claude', true));
    if (isMobile) await expect(app.locator('a[data-open]')).toHaveCount(0);
    else {
      await expect(app.locator('a[data-open]')).toHaveAttribute('href', openLink('core/first', repo, 'claude', true));
      await expect(app).toContainText('It asks you before starting.');
    }
  };
  // Reopening the page directly while the first start is still waiting.
  await page.goto(origin + '/swarm/?view=setup&id=' + encodeURIComponent(repo + '#core') + '&ref=core/first');
  await expectAsk();
  await page.goto(origin + '/swarm/?view=explore');
  await page.clock.fastForward(240000);
  await app.getByText('Check contribution', { exact: true }).first().click();
  await expect(app).toContainText('Start unconfirmed. Check your terminal');
  await expectAsk();
  expect(board.launches).toHaveLength(1);
});

test('the project gallery hands off to the chosen AI without starting work', async ({ page, board }) => {
  await board.open();
  await page.goto(origin + '/swarm/?view=setup&id=' + encodeURIComponent(repo + '#core') + '&ref=core/first');
  const app = page.locator('#projects-app');
  await app.locator('[data-agent=claude]').click();
  await expect(app.locator('[data-copy]').first()).toContainText('Copy request for Claude');
  await expect(app.locator('[data-copy]').first()).toHaveAttribute('data-copy', /core\/first/);
  await app.getByText('Open task details').click();
  await expect(page.locator('#dock')).toContainText('Initial task');
  expect(board.launches).toEqual([]);
});

test('one paired gallery start waits for confirmation and never duplicates the run', async ({ page, board }) => {
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64));
  await page.goto(origin + '/swarm/');
  const app = page.locator('#projects-app');
  await expect(app).toContainText('may publish');
  const action = app.getByRole('button', {name:'Start with Codex'}).first();
  await action.evaluate(el=>{ el.click(); el.click(); });
  await expect(app).toContainText('Waiting for GitHub');
  await page.reload();
  await expect(app).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref:'core/first', runner:'codex' }]);
});

test('a refused gallery start offers the connect command and keeps the connection for a retry', async ({ page, board }) => {
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64));
  await page.goto(origin + '/swarm/');
  const app = page.locator('#projects-app');
  const command = app.getByText('npx github:serg1210/swarm connect --runner codex', {exact:true});
  // A closed terminal and a blocked local network look the same to the page.
  const refuse = route => route.abort('connectionrefused');
  await page.route(origin + '/start', refuse);
  await app.locator('[data-act=join]').first().click();
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(command).toBeVisible();
    await expect(app).toContainText('allow local network access for this page');
    await expect(app).not.toContainText('Computer connected');
    await expect(app.locator('[data-copy^="Preview one Swarm task"]')).toHaveAttribute('data-copy', startNote('core/first', repo, 'codex', true));
  }
  expect(board.launches).toEqual([]);
  await page.unroute(origin + '/start', refuse);
  await app.getByText('View project',{exact:true}).click();
  await app.locator('[data-act=join]').first().click();
  await expect(app).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref:'core/first', runner:'codex' }]);
  await app.getByText('Connection settings',{exact:true}).click();
  await expect(app).toContainText('Computer connected');
  await expect(command).toHaveCount(0);
});

test('demo joins and pauses independently and can open a new project in the queue', async ({ page, board }) => {
  await board.open();
  await page.goto(origin + '/swarm/demo.html');
  const app = page.locator('#projects-app');
  await app.locator('[data-act=join]').first().click();
  await app.getByText('Connect and contribute').click();
  await app.getByText('Pause', {exact:true}).click();
  await app.getByText('Explore', {exact:true}).click();
  await app.locator('[data-act=join]').first().click();
  await expect(app.locator('[data-act=toggle]')).toHaveCount(2);
  await app.getByText('Create project', {exact:true}).click();
  await app.locator('[name=name]').fill('Bike routes');
  await app.locator('[name=goal]').fill('Save a place to meet');
  await app.locator('form .primary').click();
  await app.getByText('My projects',{exact:true}).click();
  await page.reload();
  await expect(app).toContainText('Created by you');
  await expect(app.locator('[data-act=toggle]')).toHaveCount(2);
  expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true);
  expect(board.launches).toEqual([]);
});

test('a repeat join shows the commitment and a waiting project still shows Following', async ({ page, board }) => {
  await board.open();
  await page.goto(origin + '/swarm/demo.html');
  const app = page.locator('#projects-app');
  await app.locator('[data-id="afterhours"][data-act=join]').click();
  await app.locator('[name=freq]').selectOption({label:'Until this version ships'});
  await app.getByText('Connect and contribute').click();
  await expect(app.locator('#notice')).toBeEmpty();
  await app.getByText('Explore', {exact:true}).click();
  const join = app.locator('[data-id="looproom"][data-act=join]');
  await expect(join).toHaveText('Contribute 5 credits until release');
  await join.click();
  await app.getByText('Simulate acceptance').click();
  await app.getByText('Follow version 1.2', {exact:true}).click();
  await app.getByText('Following in My projects').click();
  await page.reload();
  const selected = app.locator('.row.selected');
  await expect(selected).toContainText('Following version 1.2');
  await expect(selected).toContainText('Waiting for the next task');
  await app.getByText('Release remaining credits').click();
  await expect(selected).toContainText('Following version 1.2');
  await expect(app).toContainText('6 of 100');
  expect(board.launches).toEqual([]);
});

test('live project follows persist and version invitations stay separate from the demo', async ({ page, board }) => {
  const data = snapshot();
  data.projects[0].milestones=[{id:'3.1',benefit:'Save the route offline',tasks:[{ref:second}]}];
  await board.open('',false,data);
  await page.goto(origin+'/swarm/');
  const app=page.locator('#projects-app');
  await expect(app).not.toContainText('Afterhours');
  await app.getByText('Save the route offline').click();
  await app.getByText('Follow project',{exact:true}).click();
  await app.getByText('Invite people',{exact:true}).click();
  const url=new URL(await app.locator('[data-copy]').getAttribute('data-copy'));
  expect(url.searchParams.get('version')).toBe('3.1');
  expect(url.searchParams.get('id')).toBe(repo+'#core');
  await page.goto(url.href);
  await expect(app).toContainText('invited to help build');
  await app.getByText('My projects',{exact:true}).click();
  await page.reload();
  await expect(app.locator('.row')).toContainText('Following');
  await app.locator('[data-act=select]').click();
  await app.getByText('Unfollow project').click();
  await expect(app.locator('.row')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

test('stale data cannot start a task on a connected computer', async ({ page, board }) => {
  const data=snapshot();
  data.projects[0].tasks[0].published=true;
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64),false,data);
  await page.clock.install();
  await page.goto(origin+'/swarm/');
  const app=page.locator('#projects-app');
  await expect(app.locator('[data-act=join]')).toHaveText('Start with Codex');
  await page.route('https://api.github.com/**',r=>r.fulfill({status:403,headers:{'access-control-allow-origin':'*'},json: {}}));
  await page.clock.fastForward(240000);
  await app.getByText('Preview task',{exact:true}).click();
  await expect(app).toContainText('Availability is unknown');
  await expect(app.locator('[data-act=join]')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

test('gallery tracks a real claim after launch and survives returning from the board', async ({ page, board }) => {
  const data=snapshot();
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64),false,data);
  await page.goto(origin+'/swarm/');
  const app=page.locator('#projects-app');
  await app.getByText('Start with Codex').click();
  await expect(app).toContainText('Waiting for GitHub');
  const at=new Date().toISOString();
  data.generatedAt=at;
  data.activity.comments={at:Date.now(),rows:[{
    id:123,created_at:at,updated_at:at,user:{login:'tester'},
    issue_url:'https://api.github.com/repos/'+repo+'/issues/52',
    body:'<!-- swarm:claim '+Buffer.from(JSON.stringify({task:'core/first',signer:{id:'worker-key'}})).toString('base64')+' -->'
  }]};
  await page.reload();
  await expect(app.locator('.row')).toContainText(/Claim recorded|GitHub confirmed/);
  await app.getByText('Project tools',{exact:true}).click();
  await expect(page.locator('#dock')).toContainText('Sample tools');
  await page.getByLabel('Explore Swarm projects',{exact:true}).click();
  await app.getByText('My projects',{exact:true}).click();
  await expect(app.locator('.row')).toContainText(/Claim recorded|GitHub confirmed/);
  expect(board.launches).toHaveLength(1);
});

test('a changed recommendation cannot silently replace the preview in setup', async ({ page, board }) => {
  const data=snapshot();
  await board.open('',false,data);
  await page.goto(origin+'/swarm/');
  const app=page.locator('#projects-app');
  await page.goto(origin + '/swarm/?view=setup&id=' + encodeURIComponent(repo + '#core') + '&ref=core/first');
  await expect(app).toContainText('Initial task');
  data.projects[0].tasks[0].state='done';
  data.generatedAt=new Date().toISOString();
  await page.reload();
  await expect(app).toContainText('Task availability changed');
  await expect(app.locator('[data-copy]')).toHaveCount(0);
  await app.getByText('Check project').click();
  const next=app.locator('a[data-open], [data-act=join]');
  await expect(next).toHaveText(/^Contribute/);
  const href=await next.getAttribute('href');
  if (href) expect(decodeURIComponent(href)).not.toContain('core/first');
  expect(board.launches).toEqual([]);
});

test('a real GitHub project handoff carries the requested outcome into the existing form', async ({ page, board }) => {
  await board.open();
  await page.goto(origin+'/swarm/?view=create&tab=github');
  const app=page.locator('#projects-app');
  await app.locator('[name=repo]').fill('https://github.com/serg1210/swarm');
  await app.locator('[name=v]').fill('1.3');
  await app.locator('[name=goal]').fill('Read progress on a phone');
  await app.getByText('Check project').click();
  await expect(page.locator('#add-url')).toHaveValue(repo);
  await expect(page.locator('#project-goal')).toHaveValue('1.3 Read progress on a phone');
  await expect(page.locator('#project-preview')).toBeVisible();
  expect(board.launches).toEqual([]);
});
