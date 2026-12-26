import { test as base, expect } from 'playwright/test';
import { readFile } from 'node:fs/promises';

// No sockets. Serve the actual Pages files at a virtual same-origin loopback
// address, including the paired start endpoint. Unexpected requests fail.
const origin = 'http://127.0.0.1:53001';
const repo = 'serg1210/swarm';
const second = 'core/ready';
const core = '?projectKey=serg1210/swarm%23core';
const row = (page, name = 'Sample tools') => page.locator('#project-rows .prow').filter({ hasText: name });
const open = (page, name) => row(page, name).locator('.pname').click();
const count = (page, state) => row(page).locator('[data-show="' + state + '"]');
const filled = page => page.locator('.btn.primary:visible');
// A phone has no terminal. It offers the task's link first and keeps the command under Other ways to start.
const start = isMobile => isMobile ? 'Copy link for your computer' : 'Copy command';
const showCommand = async (page, isMobile) => { if (isMobile) await page.locator('.start summary').click(); };
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

const others = Array.from({ length: 8 }, (_, i) => ({ id: 'extra-' + i, name: 'Other ' + i, repoId: 1461940868, tasks: [] }));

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
          // Only the owner's picture loads from GitHub, without a referrer or cookies to this fixture.
          if (url.origin === 'https://github.com' && /^\/[\w-]+\.png$/.test(path)) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
          if (url.origin === origin && path === '/swarm/data.json') return route.fulfill({ json: data });
          if (url.origin === origin && /^\/swarm\/(?:(?:vendor\/)?[\w.-]+\.(?:mjs|css))?$/.test(path)) {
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
      await page.goto(origin + '/swarm/' + query);
      await expect(page.locator('#project-rows a.pname').first()).toBeAttached();
    }
    await use({ open, launches, assets });
    expect(errors).toEqual([]);
  },
});

test('one click on a project shows its next task and one filled button', async ({ page, board, isMobile }) => {
  await board.open();
  await expect(page.locator('#help, #adopt')).toHaveCount(0);
  await expect(count(page, 'o')).toHaveText('2 open');
  await open(page);
  await expect(page.locator('.task-title')).toHaveText('Initial task');
  await expect(page.locator('#cmd')).toHaveText('npx github:serg1210/swarm connect --runner claude');
  await expect(filled(page)).toHaveText([start(isMobile)]);
  await expect(filled(page)).toBeInViewport({ ratio: 1 });
  await page.locator('#runner [data-runner=\"codex\"]').click();
  await expect(page.locator('#cmd')).toHaveText('npx github:serg1210/swarm connect --runner codex');
  await expect(page.locator('.task-title')).toHaveText('Initial task');
  await expect(page).toHaveURL(/[?&]runner=codex/);
  await page.goBack();
  await expect(row(page)).toBeVisible();
  expect(board.launches).toEqual([]);
});

test('shared tool links mount only the requested tool', async ({ page, board }) => {
  await board.open('#help');
  await expect(page.locator('#device-check')).toBeEnabled();
  await expect(page.locator('#adopt')).toHaveCount(0);
  await page.goto('about:blank');
  await page.goto(origin + '/swarm/#adopt');
  await expect(page.locator('#adopt-repo')).toBeVisible();
  await expect(page.locator('#help')).toHaveCount(0);
});

test('Add a project opens on your own repository without a reload, and each choice has an address', async ({ page, board }) => {
  await board.open();
  await page.evaluate(() => { globalThis.kept = true; });
  await page.locator('#nav-add').click();
  await expect(page).toHaveURL(origin + '/swarm/#adopt');
  await page.locator('#adopt-repo').fill('org/app');
  await expect(page.locator('#c-adopt')).toHaveText(/ adopt org\/app$/);
  await page.locator('#adopt-pr').check();
  await expect(page.locator('#c-adopt')).toHaveText(/ adopt org\/app --open-pr$/);
  await page.locator('[data-from="github"]').click();
  await expect(page.locator('#add-url')).toBeVisible();
  await expect(page.locator('#adopt-repo')).toBeHidden();
  await expect(page).toHaveURL(origin + '/swarm/?view=add');
  await page.locator('[data-from="own"]').click();
  await expect(page.locator('#adopt-repo')).toHaveValue('org/app');
  await page.goBack();
  await expect(row(page)).toBeVisible();
  expect(await page.evaluate(() => globalThis.kept)).toBe(true);
});

test('the device test opens from a project, and leaving it clears the address', async ({ page, board }) => {
  await board.open(core);
  await Promise.all([page.waitForEvent('load'), page.locator('footer a[href="#help"]').click()]);
  await expect(page.locator('#device-check')).toBeVisible();
  await page.locator('#nav-projects').click();
  await expect(page).toHaveURL(origin + '/swarm/');
  await page.reload();
  await expect(row(page)).toBeVisible();
});

test('a project without open tasks leads back to the project list', async ({ page, board }) => {
  const data = snapshot();
  data.projects[0].tasks = [{ ref: 'core/done', title: 'Done', state: 'done' }];
  await board.open(core, false, data);
  await page.locator('#project-page a[href="#rows"]').click();
  await expect(row(page)).toBeVisible();
  await expect(page).toHaveURL(origin + '/swarm/');
});

test('a missing deep link never silently substitutes an available task', async ({ page, board }) => {
  await board.open('?task=core/missing');
  await expect(page.getByText(/no longer open|not listed/).filter({ visible: true })).toHaveCount(1);
  await expect(page.locator('#cmd, #work, .task-title')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

test('a connected computer starts the task chosen on the page and stays paired', async ({ page, board }) => {
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64));
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.locator('#list-note')).toContainText('Codex is connected');
  await open(page);
  await expect(page.locator('#runner [data-runner=\"codex\"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#project-panel [data-task="' + second + '"]').click();
  await expect(page.locator('.task-title')).toHaveText('Observability');
  await expect(filled(page)).toHaveText(['Contribute']);
  await page.locator('#work').evaluate(b => { b.click(); b.click(); });
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: second, runner: 'codex' }]);
  // A reload keeps the pairing for this tab, so the next task needs no new terminal command.
  await page.goto(origin + '/swarm/');
  await open(page);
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

test('a task pairing survives another tab and a reload', async ({ page, board }) => {
  // The connect command prints the project key too.
  await board.open('?task=core%2Ffirst&projectKey=serg1210%2Fswarm%23core&runner=claude#pair=53001.' + 'b'.repeat(64));
  await expect(page.locator('#work')).toBeEnabled();
  await page.locator('#tab-Overview').click();
  await page.reload();
  await expect(page.locator('#work')).toBeEnabled();
  expect(board.launches).toEqual([]);
});

test('a pairing for one task never starts another', async ({ page, board, isMobile }) => {
  await board.open('?task=core%2Ffirst&projectKey=serg1210%2Fswarm%23core&runner=claude#pair=53001.' + 'b'.repeat(64));
  await expect(page.locator('#work')).toBeEnabled();
  await page.locator('#project-panel [data-task="' + second + '"]').click();
  await expect(page.locator('.task-title')).toHaveText('Observability');
  await expect(page.locator('#work')).toHaveCount(0);
  await showCommand(page, isMobile);
  await expect(page.locator('#cmd')).toBeVisible();
  // Another agent is not the one that connected either.
  await page.goBack();
  await expect(page.locator('#work')).toBeEnabled();
  await page.locator('#runner [data-runner=\"codex\"]').click();
  await expect(page.locator('#work')).toHaveCount(0);
  await page.locator('#runner [data-runner=\"claude\"]').click();
  await page.locator('#work').click();
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: 'core/first', runner: 'claude' }]);
});

test('views open from a task link before the project list loads', async ({ page, board }) => {
  await board.open();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/swarm/data.json*', async route => { await held; await route.fulfill({ json: snapshot() }); });
  await page.goto(origin + '/swarm/?task=core/first');
  await page.locator('#nav-setup').click();
  await expect(page.locator('#start')).toBeVisible();
  release();
  await page.waitForResponse('**/swarm/data.json*');
  await page.locator('#nav-projects').click();
  await expect(row(page)).toBeVisible();
  await expect(page).toHaveURL(origin + '/swarm/');
});

test('a repository check that finishes late leaves another view alone', async ({ page, board }) => {
  await board.open('?view=add');
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('https://api.github.com/repos/org/app', async route => {
    await held;
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { id: 72, full_name: 'org/app', private: false, archived: false, disabled: false } });
  });
  await page.locator('#add-url').fill('org/app');
  await page.locator('#check-project').click();
  await page.locator('#nav-projects').click();
  release();
  await expect(page.locator('#project-preview')).not.toHaveAttribute('hidden', '');
  await expect(page).toHaveURL(origin + '/swarm/');
});

test('missing vendor assets preserve preview and literal search', async ({ page, board }) => {
  const data = snapshot();
  data.projects.push(...others);
  await board.open('', true, data);
  await page.locator('#project-search').fill('Observability');
  await expect(row(page, 'Communications')).toBeHidden();
  await open(page);
  await page.locator('#project-page .sq[data-ref="' + second + '"]').focus();
  await expect(page.locator('#task-tip')).toHaveAttribute('data-positioner', 'fallback');
  await page.locator('#task-tip [data-task]').click();
  await expect(page.locator('.task-title')).toHaveText('Observability');
  expect(board.launches).toEqual([]);
});

test('@vendor fuzzy search finds the project by a misspelled task title', async ({ page, board }) => {
  const data = snapshot();
  data.projects.push(...others);
  await board.open('', false, data);
  const search = page.locator('#project-search');
  await expect(row(page, 'Communications')).toBeVisible();
  await search.fill('Observabilty');
  await expect(row(page, 'Communications')).toBeHidden();
  await expect(row(page)).toBeVisible();
  await search.clear();
  await expect(row(page, 'Communications')).toBeVisible();
  expect(board.assets.has('vendor/fuse.mjs')).toBe(true);
});

test('@vendor task popover survives scroll and resize, then returns focus', async ({ page, board }) => {
  await board.open(core);
  const square = page.locator('#project-page .sq[data-ref="' + second + '"]');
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

test('copying the command or the task link starts nothing', async ({ page, board, isMobile }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async text => { window.lastCopy = text; },
    } });
  });
  await board.open('?task=' + second);
  await expect(page.locator('.task-title')).toHaveText('Observability');
  await showCommand(page, isMobile);
  await page.locator('[data-copy="cmd"]').click();
  await expect(page.locator('[data-copy="cmd"]')).toHaveText('Copied');
  expect(await page.evaluate(() => window.lastCopy)).toBe('npx github:serg1210/swarm connect --runner claude');
  expect(await page.evaluate(() => localStorage.getItem('serg1210/swarm/chosen-task/v1'))).toContain(second);
  if (!isMobile) await page.getByText('Other ways to start').click();
  await page.locator('[data-copy="desktop-link"]').first().click();
  await expect.poll(() => page.evaluate(() => window.lastCopy)).toContain('?task=' + second);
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
  test('the task map fits and reaches each task at ' + size + ' tasks', async ({ page, board }) => {
    const data = snapshot();
    data.projects[0].tasks = Array.from({ length: size }, (_, i) => ({
      ref: 'core/item-' + i, title: 'Item ' + i, state: i % 2 ? 'done' : 'open', size: 'S',
    }));
    await board.open('', false, data);
    await expect(row(page).locator('.cap')).toContainText(size / 2 + ' of ' + size + ' done');
    expect(await fits(page)).toBe(true);
    await open(page);
    const strip = page.locator('#project-page .map');
    await expect(page.locator('.count > span').first()).toHaveText(size / 2 + ' of ' + size + ' tasks done');
    expect(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= el.offsetWidth)).toBe(true);
    expect(await fits(page)).toBe(true);
    const target = strip.locator('input');
    await expect(target).toHaveAttribute('max', String(size - 1));
    const tall = page.viewportSize().width < 760 ? 44 : 24;
    expect(await target.evaluate((el, tall) => el.offsetHeight >= tall && el.offsetWidth >= 24, tall)).toBe(true);
    await target.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#piece-title')).toHaveText('Item 1');
    await page.keyboard.press('Home');
    await expect(page.locator('#piece-title')).toHaveText('Item 0');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#piece-title')).toHaveText('Item ' + (size - 2));
    // Up and down move one line. A press picks the square under the pointer.
    await page.keyboard.press('ArrowUp');
    const cols = await strip.evaluate(el => Number(getComputedStyle(el).getPropertyValue('--cols')));
    await expect(page.locator('#piece-title')).toHaveText('Item ' + (size - 2 - cols));
    await page.keyboard.press('Escape');
    const at = size - 2, box = await strip.locator('.sq').nth(at).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#piece-title')).toHaveText('Item ' + at);
    await page.locator('#task-tip [data-task]').click();
    await expect(page.locator('.task-title')).toHaveText('Item ' + at);
    // A long list starts short.
    await expect(page.locator('#project-panel .task')).toHaveCount(8);
    await page.locator('#show-more').click();
    await expect(page.locator('#project-panel .task')).toHaveCount(size / 2);
    expect(board.launches).toEqual([]);
  });
}

test('agents at work show under Activity and on their task, then disappear on stop', async ({ page, board }) => {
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
  await board.open('?view=activity', false, data);
  const lines = page.locator('#stream [data-line]');
  await expect(lines).toHaveCount(2);
  await expect(lines.filter({ hasText: 'Initial task' })).toContainText('Checking links step 2 of 4');
  await expect(lines.filter({ hasText: 'Codex, coding' })).toBeVisible();
  comment.body = 'Swarm active core codex reviewing';
  data.activity.comments.at += 1000;
  await page.clock.fastForward(11000);
  await expect(lines.filter({ hasText: 'Codex, reviewing' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.locator('#nav-projects').click();
  await open(page);
  // The next open task is offered, never the one an agent holds.
  await expect(page.locator('.task-title')).toHaveText('Observability');
  await page.locator('[data-state="w"]').click();
  await expect(page.locator('#project-panel .task')).toContainText('Checking links, step 2 of 4');
  await expect(page.locator('#project-panel [data-line]')).toContainText('Codex, reviewing');
  data.activity.comments.rows = [];
  data.activity.comments.at += 1000;
  await page.clock.fastForward(11000);
  await expect(page.locator('[data-state="w"]')).toHaveCount(0);
  await page.locator('#nav-activity').click();
  await expect(page.locator('#stream')).toContainText('No agents are checked in');
});

test('task states stay distinct, link to their pull request and survive a reload', async ({ page, board }) => {
  const data = snapshot();
  const when = new Date(Date.now() - 10000).toISOString();
  data.projects[0].tasks.push({ ref: 'core/manual', title: 'Manual', state: 'done', deliveredBy: 'maintainer' },
    { ref: 'core/built', title: 'Built', state: 'done' });
  data.activity.pulls.rows.push({ number: 41, created_at: when, user: { login: 'dev' }, state: 'open', head: { ref: 'swarm/core/first/1234abcd' } });
  await board.open('', false, data);
  await expect(count(page, 'o')).toHaveText('1 open');
  await expect(count(page, 'r')).toHaveText('1 in review');
  await open(page);
  await expect(page.locator('.count > span').first()).toHaveText('2 of 4 tasks done');
  const items = page.locator('#project-panel .task');
  await expect(items.locator('.t')).toHaveText(['Observability']);
  await page.locator('[data-state="r"]').click();
  await expect(items).toHaveAttribute('href', 'https://github.com/serg1210/swarm/pull/41');
  await page.reload();
  await expect(page.locator('[data-state="r"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(items).toHaveCount(1);
  await page.locator('[data-state="m"]').click();
  await expect(items).toHaveCount(2);
  const squares = page.locator('#project-page .sq');
  await squares.first().focus();
  await page.keyboard.press('End');
  await expect(squares.last()).toBeFocused();
  expect(await fits(page)).toBe(true);
});

// Everything below is reached from the first screen, at every size the suite runs.
test('one click before GitHub answers still starts exactly one task on a connected computer', async ({ page, board }) => {
  let answer;
  const reads = new Promise(done => { answer = done; });
  await board.open('?runner=codex');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('about:blank');
  // A saved copy without recent GitHub reads: nothing is confirmed until GitHub answers.
  await page.route(origin + '/swarm/data.json', route => route.fulfill({ json: { ...snapshot(), activity: undefined, generatedAt: new Date(Date.now() - 864e5).toISOString() } }));
  await page.route('https://api.github.com/repos/' + repo + '/**', async route => { await reads; await route.fallback(); });
  await page.goto(origin + '/swarm/?runner=codex#device=53001.' + 'b'.repeat(64));
  await row(page).locator('[data-contribute]').click();
  await expect(page.locator('#join-status')).toContainText('Starts in a few seconds.');
  expect(board.launches).toEqual([]);
  answer();
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  expect(board.launches).toHaveLength(1);
});

test('the list starts a task only after it says what a connected computer may do', async ({ page, board }) => {
  // A link for one task shows its terms on the project page, so the list only opens that page.
  await board.open('?task=core/first&runner=codex#pair=53001.' + 'c'.repeat(64));
  await expect(page.locator('#work')).toBeVisible();
  await page.locator('#nav-projects').click();
  await expect(page.locator('#list-note')).toBeHidden();
  await row(page).locator('[data-contribute]').click();
  await expect(page.locator('#project-page .consent').first()).toBeVisible();
  await expect(page.locator('.task-title')).toBeVisible();
  expect(board.launches).toEqual([]);
  // OpenCode bills a provider, so the list names the cost before the first click.
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('about:blank');
  await board.open('?runner=opencode#device=53001.' + 'd'.repeat(64));
  await expect(page.locator('#list-note')).toContainText('OpenCode bills your provider for one attempt');
  await expect(page.locator('#list-note')).toContainText('$3.00');
});

// A connected computer, a saved copy of the board from yesterday, and no answer from GitHub.
async function withoutGitHub(page, board, change = data => data, saved = []) {
  await board.open('?runner=codex');
  await page.evaluate(runs => {
    localStorage.clear();
    sessionStorage.clear();
    if (runs.length) localStorage.setItem('serg1210/swarm/runs/v1', JSON.stringify(runs));
  }, saved);
  await page.goto('about:blank');
  await page.route(origin + '/swarm/data.json', route => route.fulfill({ json: change({ ...snapshot(), activity: undefined, generatedAt: new Date(Date.now() - 864e5).toISOString() }) }));
  await page.route('https://api.github.com/repos/' + repo + '/**', route => route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, json: {} }));
  await page.goto(origin + '/swarm/?runner=codex#device=53001.' + 'b'.repeat(64));
}

test('one click still reaches a connected computer when GitHub fails, even after a tab change', async ({ page, board }) => {
  await withoutGitHub(page, board);
  await row(page).locator('[data-contribute]').click();
  await expect(page.locator('#join-status')).toHaveText('Starts in a few seconds.');
  await page.getByRole('tab', { name: 'Overview' }).click();
  await expect(page.locator('#join-status')).toContainText('Delivered to your computer', { timeout: 12_000 });
  expect(board.launches).toHaveLength(1);
});

test('leaving the project cancels a start that waits for GitHub, and its message goes too', async ({ page, board }) => {
  await withoutGitHub(page, board);
  await row(page).locator('[data-contribute]').click();
  await expect(page.locator('#join-status')).toHaveText('Starts in a few seconds.');
  await page.locator('#nav-projects').click();
  await row(page).locator('.pname').click();
  await expect(page.locator('#project-name')).toBeVisible();
  await expect(page.locator('#join-status')).toBeHidden();
  await page.waitForTimeout(8500);
  expect(board.launches).toEqual([]);
});

test('a contribution keeps an honest status without GitHub, and a closed one can start again', async ({ page, board }) => {
  const run = ref => ({ repo, ref, runner: 'codex', login: 'dev', sentAt: Date.now() - 600000 });
  await withoutGitHub(page, board, data => {
    data.projects[0].tasks.find(t => t.ref === 'core/first').state = 'done';
    return data;
  }, [run('core/first')]);
  await expect(page.locator('#runs .meta')).toHaveText('Done');
  // The pull request was closed without merging, and its task is open again.
  await page.unrouteAll();
  await page.goto('about:blank');
  const data = snapshot(), ago = ms => new Date(Date.now() - ms).toISOString();
  data.activity.pulls.rows.push({ number: 41, created_at: ago(300000), closed_at: ago(120000), merged_at: null, updated_at: ago(120000),
    user: { login: 'dev' }, state: 'closed', head: { ref: 'swarm/core/first/1234abcd' } });
  await board.open('?runner=codex', false, data);
  await expect(page.locator('#runs .meta')).toHaveText('Closed without merging #41');
  await page.locator('#runs a').click();
  await expect(page.locator('.steps [aria-current]')).toHaveText('Closed');
  await expect(page.locator('#project-page [data-copy="cmd"], #project-page .phone').first()).toBeAttached();
});

test('any square in a large map opens on the first press, and another mouse button does not hold it', async ({ page, board, isMobile }) => {
  const data = snapshot();
  data.projects[0].tasks = Array.from({ length: 200 }, (_, i) => ({ ref: 'core/t' + i, title: 'Item ' + i, state: 'open' }));
  await board.open(core, false, data);
  const map = page.locator('#project-page .map'), square = await map.locator('.sq').first().boundingBox();
  const x = square.x + square.width / 2, y = square.y + square.height / 2;
  if (isMobile) await page.touchscreen.tap(x, y);
  else {
    await page.mouse.click(x, y, { button: 'right' });
    await page.keyboard.press('Escape');
    await map.locator('.scrub').focus();
  }
  await expect(page.locator('#piece-title')).toHaveText('Item 0');
  if (isMobile) return;
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#piece-title')).toHaveText('Item 1');
});

test('the idea request never makes the page wider than the screen', async ({ page, board }) => {
  await board.open('?view=add&from=idea');
  expect(await fits(page)).toBe(true);
  await page.locator('#idea-name').fill('x'.repeat(200));
  expect(await fits(page)).toBe(true);
  await page.locator('#idea-goal').fill('Build a cabin');
  await page.locator('#idea-name').fill('   ');
  await page.locator('#idea-form button[type="submit"]').click();
  await expect(page.locator('#idea-msg')).toHaveText('Fill in both fields.');
});

test('one click on a connected computer starts the named task, and its status survives a reload', async ({ page, board }) => {
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64));
  await expect(page.locator('#agent')).toHaveValue('codex');
  await expect(row(page).locator('.desc')).toHaveText(/^Next task: (Initial task|Observability)$/);
  const title = (await row(page).locator('.desc').textContent()).replace('Next task: ', '');
  await row(page).locator('[data-contribute]').click();
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: title === 'Initial task' ? 'core/first' : second, runner: 'codex' }]);
  await page.reload();
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  await page.locator('#nav-projects').click();
  await expect(page.locator('#runs li')).toHaveCount(1);
  await expect(page.locator('#runs')).toContainText(title);
  // The task just sent is not offered again.
  await expect(row(page).locator('[data-contribute]')).toHaveAttribute('data-contribute', title === 'Initial task' ? second : 'core/first');
  await page.locator('#runs a').click();
  await expect(page.locator('.task-title')).toHaveText(title);
  expect(await fits(page)).toBe(true);
  expect(board.launches).toHaveLength(1);
});

test('one click copies the connect command or the plugin command', async ({ page, board, context, isMobile }) => {
  test.skip(isMobile, 'A phone has no terminal to paste into.');
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await board.open();
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  await page.locator('#agent').selectOption('codex');
  await page.locator('#pick-task').click();
  await expect(page.locator('#join-status')).toHaveText('Command copied.');
  expect(await copied()).toBe('npx github:serg1210/swarm connect --runner codex');
  // Another agent needs another command, so the page no longer says it was copied.
  await page.locator('#runner [data-runner="claude"]').click();
  await expect(page.locator('#join-status')).toBeHidden();
  await page.locator('#runner [data-runner="codex"]').click();
  await page.locator('#nav-projects').click();
  await page.locator('#install-plugin').click();
  await expect(page.locator('[data-copy="c-main"]')).toHaveText('Copied');
  // The command follows the chosen agent.
  expect(await copied()).toBe('npm install -g github:serg1210/swarm && codex mcp add swarm -- swarm mcp');
  await expect(page.locator('#start .ways dt:visible')).toHaveCount(0);
  await page.locator('#setup-agent [data-runner="claude"]').click();
  await expect(page.locator('#c-main')).toHaveText('claude plugin install swarm --marketplace serg1210/swarm');
  await expect(page.locator('#start h1')).toHaveText('Install Swarm for Claude Code');
  expect(board.launches).toEqual([]);
});

test('one click picks a small open task with its command ready', async ({ page, board, context, isMobile }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await board.open();
  await expect(filled(page)).toHaveText(['Contribute']);
  await expect(filled(page)).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.actions a[href="?view=setup"]')).toBeInViewport({ ratio: 1 });
  await filled(page).click();
  await expect(page.locator('.task-title')).toHaveText(/Initial task|Observability/);
  await expect(filled(page)).toHaveText(['Copied']);
  await expect(page).toHaveURL(/[?&]task=core\//);
  await page.goto(origin + '/swarm/');
  await expect(page.locator('#nav-add')).toBeInViewport({ ratio: 1 });
  await page.locator('.actions a[href="?view=setup"]').click();
  await expect(page.locator('#start h1')).toBeVisible();
  await expect(filled(page)).toHaveText([isMobile ? start(true) : 'Copy command']);
  expect(board.launches).toEqual([]);
});

test('a search and a project idea survive a reload', async ({ page, board }) => {
  await board.open();
  await page.locator('#project-search').fill('Observability');
  await expect(page).toHaveURL(/[?&]q=Observability/);
  await page.reload();
  await expect(page.locator('#project-search')).toHaveValue('Observability');
  await page.locator('#nav-add').click();
  await page.locator('[data-from="idea"]').click();
  await page.locator('#idea-name').fill('Little Wilds');
  await page.locator('#idea-goal').fill('Build a cabin with a friend.');
  await expect(page.locator('#idea-request')).toContainText('called Little Wilds. Goal of the first version: Build a cabin with a friend. Build a small version');
  await page.reload();
  await expect(page.locator('#idea-form')).toBeVisible();
  await expect(page.locator('#idea-name')).toHaveValue('Little Wilds');
  await expect(filled(page)).toHaveText(['Copy request']);
  expect(await fits(page)).toBe(true);
  expect(board.launches).toEqual([]);
});

test('projects sort and group from the page and keep it in the address', async ({ page, board }) => {
  const data = snapshot();
  data.projects[0].tasks.unshift({ ref: 'core/old', title: 'Old', state: 'open', size: 'S' }, { ref: 'core/done', title: 'Done', state: 'done' });
  await board.open('', false, data);
  const names = page.locator('#project-rows .pname');
  await expect(names).toHaveText(['Sample tools', 'Communications']);
  const menu = page.locator('#view-options summary');
  await menu.click();
  await page.locator('#sort-by').selectOption('name');
  await expect(page).toHaveURL(/[?&]sort=name/);
  await expect(names).toHaveText(['Communications', 'Sample tools']);
  await expect(page.locator('#project-rows .sq').first()).toHaveClass(/\bo\b/);
  await page.locator('#view-projects [data-group]:visible').click();
  await expect(page.locator('#project-rows .sq').first()).toHaveClass(/\bm\b/);
  await page.reload();
  await expect(names).toHaveText(['Communications', 'Sample tools']);
  await menu.click();
  await expect(page.locator('#view-projects [data-group]:visible')).toHaveAttribute('aria-pressed', 'true');
  expect(await fits(page)).toBe(true);
});

test('a count opens those tasks, and a task can be highlighted in the map', async ({ page, board }) => {
  const data = snapshot();
  data.activity.pulls.rows.push({ number: 41, draft: true, created_at: new Date(Date.now() - 10000).toISOString(), user: { login: 'dev' }, state: 'open', head: { ref: 'swarm/core/first/1234abcd' } });
  await board.open('', false, data);
  await count(page, 'r').click();
  await expect(page.locator('[data-state="r"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#project-panel .task')).toContainText('Draft');
  await page.locator('[data-pin]').click();
  await expect(page.locator('#project-page .pin')).toBeVisible();
  await page.locator('[data-action="clear"]').click();
  await expect(page.locator('#project-page .pin')).toHaveCount(0);
});

test('the overview explains the project and plays its trailer', async ({ page, board }) => {
  const data = snapshot();
  data.projects[0].vision = 'Useful tools for everyone';
  await board.open(core + '&tab=overview', false, data);
  await expect(page.locator('.facts')).toContainText('Useful tools for everyone');
  await expect(page.locator('.pace-facts')).toContainText('Quota');
  await page.locator('[data-action="trailer"]').click();
  const slide = page.locator('#slide');
  await expect(slide).toContainText('Useful tools for everyone');
  await page.locator('#next-slide').click();
  await expect(slide).toContainText('0 of 2 tasks done');
  await page.locator('#previous').click();
  await expect(slide).toContainText('1 of 4');
  await page.keyboard.press('Escape');
  await expect(slide).toBeHidden();
  // Back closes the trailer together with the page it belongs to.
  await page.locator('#nav-projects').click();
  await open(page);
  await page.locator('#tab-Overview').click();
  await page.locator('[data-action="trailer"]').click();
  await page.goBack();
  await expect(row(page)).toBeVisible();
  await expect(slide).toBeHidden();
});

test('a redrawn list keeps focus on a count, and the menu closes on Escape', async ({ page, board }) => {
  await board.open();
  await count(page, 'o').focus();
  await page.evaluate(() => { document.activeElement.closest('tr').dataset.old = ''; });
  await page.locator('#sort-by').evaluate(el => { el.value = 'name'; el.dispatchEvent(new Event('change')); });
  await expect(page.locator('tr[data-old]')).toHaveCount(0);
  await expect(count(page, 'o')).toBeFocused();
  await page.locator('#view-options summary').click();
  await expect(page.locator('#view-options .info')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#view-options .info')).toBeHidden();
  expect(await fits(page)).toBe(true);
});

test('Activity keeps pull requests, contributors and totals in shareable tabs', async ({ page, board }) => {
  const data = snapshot();
  data.fame = [{ handle: 'dev', rank: 1, tasks: 3, linesChanged: 40, costUsd: 1.5, badges: ['regular'], ids: [] }];
  data.activity.pulls.rows.push({ number: 41, title: '[swarm] core/first: Initial task', html_url: 'https://github.com/serg1210/swarm/pull/41',
    created_at: new Date(Date.now() - 10000).toISOString(), user: { login: 'dev' }, state: 'open', head: { ref: 'swarm/core/first/1234abcd' } });
  await board.open('?view=activity', false, data);
  await expect(page.locator('#check-now')).toBeVisible();
  await expect(page.locator('#live')).toContainText('Checked');
  const tab = name => page.getByRole('tab', { name, exact: true });
  await tab('Pull requests').click();
  await expect(page.locator('#repo-pulls')).toContainText('Initial task');
  await expect(page.locator('#repo-pulls')).not.toContainText('[swarm]');
  await expect(page.locator('#repo-pulls a[href$="/pull/41/checks"]')).toBeVisible();
  await tab('Contributors').click();
  await expect(page.locator('#fame')).toContainText('3 tasks, 40 lines, $1.50 of quota');
  await expect(page.locator('#fame')).toContainText('Your name here');
  await expect(page.locator('#fame a[href*="x.com/intent/tweet"]')).toBeVisible();
  await tab('Totals').click();
  await expect(page.locator('#impact-review')).toHaveText('1');
  await page.reload();
  await expect(tab('Totals')).toHaveAttribute('aria-selected', 'true');
  expect(await fits(page)).toBe(true);
});
