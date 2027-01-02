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
          if (url.origin === origin && /^\/swarm\/(?:(?:(?:vendor|join)\/)?[\w.-]+\.(?:mjs|css|html))?$/.test(path)) {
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
  await expect(app.locator('#notice')).toContainText('Send the prompt in Claude');
  await expect(app.locator('#notice [data-copy]')).toHaveAttribute('data-copy', startNote('core/first', repo, 'claude'));
  await expect(app.locator('article').first()).toBeVisible();
  expect(page.url()).not.toContain('setup');
  expect(await page.evaluate(() => window.opened)).toBe(openLink('core/first', repo, 'claude'));
  await app.locator('.provider').click();
  await app.locator('[data-agent=codex]').click();
  await app.getByText('Explore', { exact: true }).click();
  await expect(open).toHaveAttribute('href', openLink('core/first', repo, 'codex'));
  await app.locator('.provider').click();
  await app.locator('[data-agent=opencode]').click();
  await expect(app).toContainText('OpenCode bills your provider for one task');
  await app.getByText('Explore', { exact: true }).click();
  await expect(open).toHaveCount(0);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } }));
  await app.getByRole('button', { name: 'Copy prompt for OpenCode' }).click();
  expect(await page.evaluate(() => window.copied)).toBe(startNote('core/first', repo, 'opencode'));
  await expect(app.locator('#notice')).toContainText('Paste it into OpenCode');
  await app.locator('article .tile').first().click();
  await expect(app.locator('.project')).toBeVisible();
  expect(board.launches).toEqual([]);
});

test('an unconfirmed start asks before a second attempt', async ({ page, board, isMobile }) => {
  await board.open('?runner=claude#device=53001.' + 'b'.repeat(64));
  await page.clock.install();
  await page.goto(origin + '/swarm/');
  const app = page.locator('#projects-app');
  await readOffer(page);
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

// A start button that has just appeared, changed or moved ignores clicks for a second.
async function readOffer(page) {
  await expect(page.locator('#projects-app .start button').first()).toBeVisible();
  await page.waitForTimeout(1200);
}

// Deliver new data to a page with a paused clock. No page time passes between the redraw and the next click.
async function refresh(page, data) {
  data.generatedAt = new Date(await page.evaluate(() => Date.now())).toISOString();
  const read = page.waitForResponse(r => r.url().endsWith('/data.json'));
  await page.clock.fastForward(21000);
  await read;
  await page.evaluate(() => fetch('data.json').then(r => r.json()));
}

// The middle of an element in page coordinates, and a real mouse click there without scrolling to it.
const middle = async (page, target) => {
  const box = await target.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 + await page.evaluate(() => scrollY) };
};
const clickAt = async (page, at) => page.mouse.click(at.x, at.y - await page.evaluate(() => scrollY));

test('one paired gallery start waits for confirmation and never duplicates the run', async ({ page, board }) => {
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64));
  await page.goto(origin + '/swarm/');
  const app = page.locator('#projects-app');
  await expect(app).toContainText('may publish');
  const action = app.getByRole('button', {name:'Start with Codex'}).first();
  await readOffer(page);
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
  await readOffer(page);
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
  await readOffer(page);
  await app.locator('[data-act=join]').first().click();
  await expect(app).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref:'core/first', runner:'codex' }]);
  await app.getByText('Connection settings',{exact:true}).click();
  await expect(app).toContainText('Computer connected');
  await expect(command).toHaveCount(0);
});

test('a connected start names the task and OpenCode billing beside its button before the click', async ({ page, board }) => {
  await board.open('?runner=opencode#device=53001.' + 'b'.repeat(64));
  const id = encodeURIComponent(repo + '#core');
  for (const path of ['', '?layout=queue', '?view=project&id=' + id]) {
    await page.goto(origin + '/swarm/' + path);
    const offer = page.locator('#projects-app .start');
    await expect(offer).toHaveCount(1);
    const action = offer.getByRole('button', { name: 'Start with OpenCode: Initial task', exact: true });
    await expect(action).toHaveAccessibleDescription(/OpenCode bills your provider.*public pull request/);
    await action.scrollIntoViewIfNeeded();
    for (const text of ['Initial task', /OpenCode bills your provider for one attempt.*per-attempt budget.*a fork, a task claim and progress updates.*public pull request/]) {
      await expect(offer.getByText(text)).toBeInViewport({ ratio: 1 });
    }
    await expect(action).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(board.launches).toEqual([]);
  await readOffer(page);
  await page.locator('#projects-app .start button').click();
  await expect(page.locator('#projects-app')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: 'core/first', runner: 'opencode' }]);
});

async function pausedGallery(page, board, data) {
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64), false, data);
  await page.clock.install();
  return async () => {
    await page.goto(origin + '/swarm/');
    await expect(page.locator('#projects-app article')).toHaveCount(2);
    await page.clock.pauseAt(Date.now() + 5000);
  };
}

for (const change of ['taken', 'renamed']) for (const typing of [true, false]) {
  test('a task ' + change + ' before the click starts nothing until the new one is clicked, ' + (typing ? 'while searching' : 'after a refresh'), async ({ page, board }) => {
    const data = snapshot();
    const show = await pausedGallery(page, board, data);
    await show();
    const app = page.locator('#projects-app');
    const offer = app.locator('.start');
    await expect(offer).toContainText('Initial task');
    // The page does not redraw while the visitor types, so the old task stays on screen.
    if (typing) await app.locator('#find').focus();
    const task = data.projects[0].tasks[0];
    if (change === 'taken') task.state = 'done';
    else task.title = 'Renamed task';
    const [title, ref] = change === 'taken' ? ['Observability', second] : ['Renamed task', 'core/first'];
    await refresh(page, data);
    await expect(offer.locator('b')).toHaveText(typing ? 'Initial task' : title);
    await offer.locator('button').scrollIntoViewIfNeeded();
    // The second click of a double click must not start the task that replaced the first one.
    const at = await middle(page, offer.locator('button'));
    await clickAt(page, at);
    await clickAt(page, at);
    await expect(offer.locator('b')).toHaveText(title);
    await expect(app.locator('#notice')).toHaveText('The page just changed. Nothing started. Check the task, then click again.');
    expect(board.launches).toEqual([]);
    await page.clock.runFor(1500);
    await clickAt(page, await middle(page, offer.locator('button')));
    await expect(app).toContainText('Waiting for GitHub');
    expect(board.launches).toEqual([{ repo, ref, runner: 'codex' }]);
  });
}

test('a start button that replaces Follow project ignores a click aimed at the old button', async ({ page, board, isMobile }) => {
  const data = snapshot();
  const show = await pausedGallery(page, board, data);
  await show();
  const card = page.locator('#projects-app article').nth(1);
  const old = card.getByText('Follow project', { exact: true });
  await old.scrollIntoViewIfNeeded();
  const aimed = await middle(page, old);
  data.projects[1].tasks.push({ ref: 'gtm/post', title: 'Write a post', state: 'open', size: 'S' });
  await refresh(page, data);
  const button = card.getByRole('button', { name: 'Start with Codex: Write a post', exact: true });
  await expect(button).toBeVisible();
  // On a phone the card grows downwards, so the button does not land on the old one.
  if (isMobile) await button.scrollIntoViewIfNeeded();
  const at = await middle(page, button);
  if (!isMobile) expect(Math.abs(at.y - aimed.y)).toBeLessThan(5);
  await clickAt(page, isMobile ? at : aimed);
  await expect(page.locator('#projects-app #notice')).toContainText('Nothing started');
  expect(board.launches).toEqual([]);
  await page.clock.runFor(1500);
  await clickAt(page, await middle(page, button));
  await expect(page.locator('#projects-app')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: 'gtm/post', runner: 'codex' }]);
});

test('a start button that moves under a tap for another project starts nothing', async ({ page, board, isMobile }) => {
  const data = snapshot();
  const show = await pausedGallery(page, board, data);
  // Without a recent read, the page opens with availability unknown.
  await page.evaluate(() => localStorage.clear());
  await page.route('https://api.github.com/**', r => r.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' }, json: {} }));
  for (const feed of Object.values(data.activity)) feed.at -= 3600000;
  await show();
  const cards = page.locator('#projects-app article');
  await expect(cards.first()).toContainText('Follow project');
  await expect(page.locator('#projects-app .start')).toHaveCount(0);
  const tile = await cards.nth(1).locator('.tile').boundingBox();
  const top = tile.y + await page.evaluate(() => scrollY);
  for (const feed of Object.values(data.activity)) feed.at = await page.evaluate(() => Date.now());
  await page.evaluate(y => scrollTo(0, y - 300), top);
  await refresh(page, data);
  const button = cards.first().getByRole('button', { name: 'Start with Codex: Initial task', exact: true });
  await expect(button).toBeVisible();
  const at = await middle(page, button);
  if (isMobile) expect(at.y > top && at.y < top + tile.height).toBe(true);
  else await button.scrollIntoViewIfNeeded();
  await clickAt(page, at);
  await expect(page.locator('#projects-app #notice')).toContainText('Nothing started');
  expect(board.launches).toEqual([]);
  await page.clock.runFor(1500);
  await clickAt(page, await middle(page, button));
  await expect(page.locator('#projects-app')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: 'core/first', runner: 'codex' }]);
});

// A reservation alone cannot stand in for a worker. Use the two issue comments
// a running agent produces, with distinct ids even within the same GitHub second.
function taskSignals(task, issue, claimId, at, login, update = {}) {
  const signer = { id: '0123456789abcdef' };
  const comment = (id, kind, extra) => ({
    id, user: { login }, created_at: at, updated_at: at,
    issue_url: 'https://api.github.com/repos/' + repo + '/issues/' + issue,
    body: '<!-- swarm:' + kind + ' ' + Buffer.from(JSON.stringify({ task, signer, ...extra })).toString('base64') + ' -->',
  });
  return [
    comment(claimId, 'claim', {}),
    comment(claimId + 1, 'progress', { kind: 'progress', agent: 'Codex', claimId,
      phase: 'checking', step: 3, total: 6, status: 'Running checks', ...update }),
  ];
}

test('a start button that a shorter page pulls under the pointer starts nothing', async ({ page, board, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1000, height: 620 });
  const data = snapshot(), at = new Date().toISOString();
  data.activity.comments.rows = taskSignals(second, 52, 7, at, 'tester');
  const show = await pausedGallery(page, board, data);
  data.projects[1].tasks.push({ ref: 'gtm/post', title: 'Write a post', state: 'open', size: 'S' });
  await show();
  await expect(page.locator('#projects-app .now')).toHaveCount(1);
  await page.evaluate(() => scrollTo(0, 1e6));
  await page.clock.runFor(3000);
  const button = page.locator('#projects-app .start button').last();
  const before = await button.boundingBox();
  data.activity.comments = { at: await page.evaluate(() => Date.now()) + 20000, rows: [] };
  await refresh(page, data);
  await expect(page.locator('#projects-app .now')).toHaveCount(0);
  const after = await button.boundingBox();
  expect(after.y - before.y).toBeGreaterThan(20);
  expect(after.y).toBeGreaterThan(0);
  await page.mouse.click(after.x + after.width / 2, after.y + after.height / 2);
  await expect(page.locator('#projects-app #notice')).toContainText('Nothing started');
  expect(board.launches).toEqual([]);
});

test('a task that changed in a hidden tab needs reading before the click', async ({ page, board }) => {
  const data = snapshot();
  const show = await pausedGallery(page, board, data);
  await show();
  await page.clock.runFor(1500);
  const hide = hidden => page.evaluate(hidden => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  // Another tab shares the claim. This one redraws, but nobody sees it.
  await page.evaluate(([row]) => {
    const key = 'serg1210/swarm/activity/v3', saved = JSON.parse(localStorage.getItem(key)) || {}, at = Date.now() - 1;
    saved.samples = { comments: { at, rows: [row], source: 'github' }, pulls: { at, rows: [], source: 'github' } };
    localStorage.setItem(key, JSON.stringify(saved));
    window.dispatchEvent(new StorageEvent('storage', { key }));
  }, [{ id: 8, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), user: { login: 'tester' },
    issue_url: 'https://api.github.com/repos/' + repo + '/issues/52',
    body: '<!-- swarm:claim ' + Buffer.from(JSON.stringify({ task: 'core/first', signer: { id: 'worker-key' } })).toString('base64') + ' -->' }]);
  await expect(page.locator('#projects-app .start b')).toHaveText('Observability');
  await page.clock.runFor(5000);
  await hide(false);
  const button = page.locator('#projects-app .start button');
  await button.scrollIntoViewIfNeeded();
  await clickAt(page, await middle(page, button));
  await expect(page.locator('#projects-app #notice')).toContainText('Nothing started');
  expect(board.launches).toEqual([]);
});

test('a start button that a late font moves starts nothing', async ({ page, board, isMobile }) => {
  test.skip(isMobile, 'The page grows with the text there, which the first check covers.');
  let release;
  const font = new Promise(done => { release = done; });
  const data = snapshot();
  data.projects[0].tasks[0].title = 'Long title '.repeat(40);
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64), false, data);
  await page.route('**/inter.woff2', async route => { await font; await route.fallback(); });
  // A long title in a wide fallback takes more lines on every system, so the real font moves the button.
  const css = await readFile(new URL('../../site/projects/ui.css', import.meta.url), 'utf8');
  expect(css).toContain('system-ui,');
  await page.route('**/projects/ui.css', route => route.fulfill({ body: css.replace('system-ui,', 'monospace,'), contentType: 'text/css' }));
  await page.setViewportSize({ width: 1170, height: 1500 });
  await page.goto(origin + '/swarm/?view=project&id=' + encodeURIComponent(repo + '#core'));
  await readOffer(page);
  const button = page.locator('#projects-app .start button'), before = await button.boundingBox();
  release();
  await expect.poll(async () => (await button.boundingBox()).y).not.toBe(before.y);
  await clickAt(page, await middle(page, button));
  await expect(page.locator('#projects-app #notice')).toContainText('Nothing started');
  expect(board.launches).toEqual([]);
});

test('a start button that stayed put still starts when another project changes', async ({ page, board }) => {
  const data = snapshot();
  const show = await pausedGallery(page, board, data);
  await show();
  await page.clock.runFor(1500);
  data.projects[1].tasks.push({ ref: 'gtm/post', title: 'Write a post', state: 'open', size: 'S' });
  await refresh(page, data);
  await expect(page.locator('#projects-app .start')).toHaveCount(2);
  const button = page.locator('#projects-app .start button').first();
  await button.scrollIntoViewIfNeeded();
  await clickAt(page, await middle(page, button));
  await expect(page.locator('#projects-app')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: 'core/first', runner: 'codex' }]);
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
  const invite = app.getByRole('link', { name: 'Invite people on X' });
  const href = await invite.getAttribute('href');
  const intent = new URL(href);
  expect(intent.origin + intent.pathname).toBe('https://x.com/intent/tweet');
  expect(intent.searchParams.get('text')).toContain('Sample tools');
  expect(intent.searchParams.get('text')).toMatch(/^I am building Sample tools with people I’ve never met/);
  await expect(app.getByRole('link', { name: 'Download project image' })).toHaveAttribute('href', './join/core.png');
  await page.context().route('https://x.com/intent/tweet**', route => route.fulfill({ body: 'Draft' }));
  const before = page.url();
  const [composer] = await Promise.all([page.waitForEvent('popup'), invite.click()]);
  await composer.waitForURL(href);
  await composer.close();
  expect(page.url()).toBe(before);
  const url = new URL(intent.searchParams.get('url'));
  expect(url.origin + url.pathname).toBe('https://serg1210.github.io/swarm/join/core.html');
  expect(await app.getByRole('button', { name: 'Copy invitation link' }).getAttribute('data-copy')).toBe(url.href);
  expect(url.searchParams.get('version')).toBe('3.1');
  await page.goto(origin + url.pathname + url.search + '&id=bad&redirect=https://example.org');
  await page.waitForURL(origin + '/swarm/?view=project**');
  const landing = new URL(page.url());
  expect(landing.searchParams.get('via')).toBe('invite');
  expect(landing.searchParams.get('id')).toBe(repo+'#core');
  expect(landing.searchParams.get('version')).toBe('3.1');
  expect(landing.searchParams.has('redirect')).toBe(false);
  await expect(app).toContainText('invited to help build');
  await app.getByText('My projects',{exact:true}).click();
  await page.reload();
  await expect(app.locator('.row')).toContainText('Following');
  await app.locator('[data-act=select]').click();
  await expect(invite).toHaveAttribute('href', href);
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
  await expect(app).not.toContainText('Preview task');
  const card = app.locator('article').first();
  if (page.viewportSize().width < 600) {
    await card.locator('button[data-act=join]').click();
    await expect(app).toContainText('Availability is unknown');
  } else {
    await expect(card.locator('a[data-open]')).toHaveAttribute('href', openLink('core/first', repo, 'codex', true));
  }
  await expect(app.locator('[data-act=join]')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

test('gallery tracks a real claim after launch and survives returning from the board', async ({ page, board }) => {
  const data=snapshot();
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64),false,data);
  await page.goto(origin+'/swarm/');
  const app=page.locator('#projects-app');
  await readOffer(page);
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
  await app.locator('form summary').click();
  await app.locator('[name=v]').fill('1.3');
  await app.locator('[name=goal]').fill('Read progress on a phone');
  await app.getByText('Check project').click();
  await expect(page.locator('#add-url')).toHaveValue(repo);
  await expect(page.locator('#project-goal')).toHaveValue('1.3 Read progress on a phone');
  await expect(page.locator('#project-preview')).toBeVisible();
  expect(board.launches).toEqual([]);
});

test('the front page opens on live work and one click joins a project', async ({ page, board }) => {
  const data = snapshot(), at = new Date().toISOString();
  data.activity.comments.rows = [{ id: 9, user: { login: 'ada' }, body: 'Swarm active core claude testing',
    issue_url: 'https://api.github.com/repos/' + repo + '/issues/120', created_at: at, updated_at: at }];
  await board.open('?board=1', false, data);
  await page.goto(origin + '/swarm/');
  const app = page.locator('#projects-app');
  await expect(app.locator('.pulsebar')).toContainText('1 agent working now');
  await expect(app.locator('#beat')).toContainText('ada');
  await expect(app.locator('.pulsebar')).toBeInViewport();
  const join = app.locator('a[data-join]').first();
  if (page.viewportSize().width < 600) { // A phone cannot open the desktop app. It hands the link to a computer.
    await expect(join).toHaveCount(0);
    await app.locator('button[data-act=join]').first().click();
    await expect(app.getByRole('button', { name: 'Send link to my computer' })).toBeVisible();
    await app.getByRole('button', { name: 'My projects', exact: true }).click();
    await expect(app.locator('.row')).toContainText('Start it from your computer');
    return;
  }
  await page.evaluate(() => addEventListener('click', ev => ev.target.closest('a[data-open]') && ev.preventDefault(), true));
  await join.click();
  await expect(app.locator('#notice')).toContainText('Send the prompt in Claude');
  await page.reload();
  await app.getByRole('button', { name: 'My projects', exact: true }).click();
  await expect(app.locator('.row')).toContainText(/sent to Claude/);
  expect(board.launches).toEqual([]);
});

test('a pasted GitHub link lands on a page about that project alone', async ({ page, board }) => {
  await board.open();
  await page.goto(origin + '/swarm/');
  await page.locator('#bring-repo').fill('not a project');
  await page.getByText('Bring it in').click();
  await expect(page.locator('#bring-repo')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#bring-repo').fill('github.com/' + repo + '/issues/4');
  await page.getByText('Bring it in').click();
  await expect(page.locator('#project-preview')).toBeVisible();
  await expect(page.locator('#repo-link')).toHaveText(repo);
  await expect(page.locator('#project-rows')).toBeHidden();
  await page.locator('#cancel-project').click();
  await expect(page.locator('#projects-app #bring')).toBeVisible();
});

test('a project brought from GitHub stays on the front page until it is removed', async ({ page, board }) => {
  await board.open();
  await page.route('https://api.github.com/repos/octo/widgets**', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: /\/widgets$/.test(new URL(route.request().url()).pathname) ? { id: 4242, full_name: 'octo/widgets', private: false,
      archived: false, disabled: false, default_branch: 'main', has_issues: true, owner: { login: 'octo' } } : [],
  }));
  // Opening a link somebody shared is not bringing a project in.
  await page.goto(origin + '/swarm/?project=octo%2Fwidgets');
  await expect(page.locator('#proposal-title')).toHaveText('Ready to add');
  const invite = new URL(await page.locator('#project-x-invite').getAttribute('href'));
  expect(invite.searchParams.get('text')).toContain('octo/widgets');
  expect(invite.searchParams.get('url')).toBe('https://serg1210.github.io/swarm/?project=octo%2Fwidgets&repositoryId=4242');
  await page.goto(origin + '/swarm/?view=explore');
  const own = page.locator('.others').getByText('octo/widgets');
  await expect(page.locator('.others')).toBeVisible();
  await expect(own).toHaveCount(0);
  await page.locator('#bring-repo').fill('octo/widgets');
  await page.getByText('Bring it in').click();
  await expect(page.locator('#proposal-title')).toHaveText('Ready to add');
  await page.goto(origin + '/swarm/?view=explore');
  await expect(own).toBeVisible();
  await page.goto(origin + '/swarm/?view=mine');
  await expect(own).toBeVisible();
  const row = page.locator('.others .other').filter({ hasText: 'octo/widgets' });
  const remove = page.getByRole('button', { name: 'Remove', exact: true });
  await remove.click();
  await expect(row).toHaveCount(0);
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(row).toHaveCount(1);
  await remove.click();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'My projects' })).toBeVisible();
  await expect(own).toHaveCount(0);
});

test('keyboard focus survives filters and moves to the heading of a new page', async ({ page, board, isMobile }) => {
  test.skip(isMobile, 'Keyboard journey');
  await board.open();
  await page.goto(origin + '/swarm/');
  const app = page.locator('#projects-app');
  const queue = app.getByRole('button', { name: 'Queue' });
  await queue.focus();
  await page.keyboard.press('Enter');
  await expect(app.locator('.table')).toBeVisible();
  await expect(queue).toBeFocused();
  await app.getByRole('button', { name: 'Activity', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(app.getByRole('heading', { level: 1, name: 'Activity' })).toBeFocused();
  await page.goBack();
  await expect(app.locator('.table')).toBeVisible();
  await expect(app.locator('main h1')).toBeFocused();
});

test('an old activity sample shows loading until GitHub answers, never unknown activity first', async ({ page, board }) => {
  const data = snapshot(), at = Date.now() - 10 * 60000;
  data.activity = { comments: { at, rows: [] }, pulls: { at, rows: [] } };
  await board.open('?board=1');
  await page.evaluate(() => localStorage.clear());
  await page.route('**/swarm/data.json', route => route.fulfill({ json: data }));
  await page.route('https://api.github.com/**', async route => {
    await new Promise(resolve => setTimeout(resolve, 300));
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [] });
  });
  await page.addInitScript(() => {
    window.seen = [];
    setInterval(() => {
      const text = document.querySelector('#project-host')?.shadowRoot?.querySelector('main')?.innerText;
      if (text) window.seen.push(text);
    }, 10);
  });
  await page.goto(origin + '/swarm/?view=explore');
  await expect(page.locator('#projects-app article').first()).toContainText('Contribute');
  const seen = await page.evaluate(() => window.seen);
  expect(seen.some(t => t.includes('Reading live activity'))).toBe(true);
  expect(seen.filter(t => /No live data|Preview task/.test(t))).toEqual([]);
});

test('the board uses the AI chosen on the front page, and a phone can join from it', async ({ page, board, isMobile }) => {
  await board.open();
  await page.evaluate(() => localStorage.setItem('swarm.projects.v1.board', JSON.stringify({ agent: 'codex' })));
  await page.goto(origin + '/swarm/?board=1&view=contribute&task=core/first');
  await expect(page.locator('#runner')).toHaveValue('codex');
  const away = page.locator('[data-join-away]').first();
  if (!isMobile) {
    await expect(away).toBeHidden();
    // Starting an app from the board joins the project, as it does on the front page.
    const start = page.locator('[data-join-app]').first();
    await start.evaluate(el => el.addEventListener('click', event => event.preventDefault()));
    await start.click();
    await expect(page.getByText('Sent to your AI.')).toBeVisible();
    await page.goto(origin + '/swarm/?view=mine');
    await expect(page.locator('#projects-app')).not.toContainText('Your first project goes here');
    await expect(page.locator('#projects-app')).toContainText('Sample tools');
    await page.goto(origin + '/swarm/?board=1&view=contribute&task=core/first');
    await page.locator('#runner').selectOption('claude');
    await page.goto(origin + '/swarm/?view=explore');
    return expect(page.locator('#projects-app article').first()).toContainText('Contribute with Claude');
  }
  await away.click();
  await expect(page.locator('#projects-app')).toContainText('Send link to my computer');
  await page.goto(origin + '/swarm/?view=mine');
  await expect(page.locator('#projects-app')).toContainText('is saved. Start it from your computer.');
});

test('a slow feed still allows a prompt for one published task within five seconds', async ({ page, board, isMobile }) => {
  const data = snapshot(), at = Date.now() - 600000;
  data.projects[0].tasks[0].published = true;
  data.activity = { comments: { at, rows: [] }, pulls: { at, rows: [] } };
  await board.open();
  await page.evaluate(() => localStorage.clear());
  await page.route('**/swarm/data.json', route => route.fulfill({ json: data }));
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('https://api.github.com/**', async route => {
    await held;
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [] });
  });
  try {
    await page.goto(origin + '/swarm/?view=explore');
    const app = page.locator('#projects-app'), card = app.locator('article').first();
    await expect(card).toContainText('Contribute', { timeout: 4000 });
    await expect(card).not.toContainText('Preview task');
    await expect(app.locator('article').nth(1).locator('[data-open]')).toHaveCount(0);
    if (!isMobile) {
      const link = card.getByRole('link', { name: 'Contribute with Claude' });
      await expect(link).toHaveAttribute('href', openLink('core/first', repo, 'claude', true));
      await link.evaluate(el => el.addEventListener('click', event => event.preventDefault()));
      await link.click();
      await expect(app.locator('#notice [data-copy]')).toHaveAttribute('data-copy', startNote('core/first', repo, 'claude', true));
      expect(page.url()).toContain('view=explore');
      await app.getByRole('button', { name: 'My projects', exact: true }).click();
      await expect(app.locator('.row')).toContainText('Initial task');
    }
    expect(board.launches).toEqual([]);
  } finally { release(); }
});

test('while pull requests are still loading no task is called taken or offered from an old sample', async ({ page, board }) => {
  const data = snapshot(), at = Date.now() - 10 * 60000;
  data.activity = { comments: { at, rows: [] }, pulls: { at, rows: [] } };
  await board.open('?board=1');
  await page.evaluate(() => localStorage.clear());
  await page.route('**/swarm/data.json', route => route.fulfill({ json: data }));
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('https://api.github.com/**', async route => {
    if (route.request().url().includes('/pulls')) await held;
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [] });
  });
  await page.goto(origin + '/swarm/?view=explore');
  const app = page.locator('#projects-app');
  await expect(app.getByRole('button', { name: 'Checking tasks…' }).first()).toBeDisabled();
  await expect(app).not.toContainText('Every open task is taken');
  await expect(app).not.toContainText('Preview task');
  release();
  await expect(app.locator('article').first()).toContainText('Contribute');
});

test('a quiet reservation and an unmetered PR never invent activity or measurements', async ({ page, board }) => {
  const data = snapshot(), user = { login: 'ada' };
  const when = new Date(Date.now() - 20 * 60000).toISOString();
  const claim = { task: 'core/first', signer: { id: 'abcdef12' } };
  data.activity.comments.rows.push({
    id: 8, user, created_at: when, updated_at: when,
    issue_url: 'https://api.github.com/repos/' + repo + '/issues/10',
    body: '<!-- swarm:claim ' + Buffer.from(JSON.stringify(claim)).toString('base64') + ' --> lapses after 60 minutes',
  });
  data.projects[0].tasks.push({ ref: 'core/third', title: 'Third', state: 'open', size: 'S' });
  data.activity.pulls.rows.push({
    number: 41, created_at: new Date().toISOString(), user, state: 'open', head: { ref: 'swarm/core/ready/1234abcd' },
  });
  await board.open('', false, data);
  const feed = page.locator('#feed li');
  await expect(feed.filter({ hasText: 'core/first' })).toContainText('claimed');
  await expect(page.locator('#bar-work')).toContainText(/no active signals/i);
  const pr = feed.filter({ hasText: '#41' });
  await expect(pr).toContainText('ada');
  await expect(pr).not.toContainText(/\b0 lines?\b|\$0\.00/);
});

test('four simultaneous sessions and a direct check-in share one contributor across project views', async ({ page, board }) => {
  const data = snapshot(), at = new Date().toISOString();
  for (let i = 1; i <= 4; i++) {
    const task = 'core/change-' + i;
    data.projects[0].tasks.push({ ref: task, title: 'Change ' + i, state: 'open', size: 'S' });
    data.activity.comments.rows.push(...taskSignals(task, i, 2 * i, at, 'ada'));
  }
  await page.clock.install();
  await board.open('', false, data);
  await expect(page.locator('#stream')).toContainText('Running checks');
  const app = page.locator('#projects-app');
  for (const query of ['', '?view=project&id=' + encodeURIComponent(repo + '#core')]) {
    await page.goto(origin + '/swarm/' + query);
    if (!query) await expect(app.locator('.pulsebar')).toContainText(/4 (?:agents|sessions)/i);
    const stats = app.locator('.stats span').filter({ hasText: /4 (?:active )?sessions/i });
    await expect(stats).toContainText(/1 contributor\b/i);
    await expect(stats).toBeVisible();
  }
  await page.clock.pauseAt(Date.now() + 5000);
  const direct = { id: 100, created_at: at, updated_at: at, user: { login: 'ada' },
    issue_url: 'https://api.github.com/repos/' + repo + '/issues/120' };
  const tasks = data.activity.comments.rows;
  for (const [state, count] of [['active', 5], ['stopped', 4]]) {
    const body = 'Swarm ' + state + ' core codex testing';
    data.activity.comments = { at: data.activity.comments.at + 1000, rows: [...tasks, { ...direct, body }] };
    await refresh(page, data);
    const total = app.locator('.stats span').filter({ hasText: new RegExp(count + ' (?:active )?sessions') });
    await expect(total).toContainText(/1 contributor\b/i);
  }
  expect(board.launches).toEqual([]);
});

test('an older activity snapshot cannot revive a stopped session on a newer page build', async ({ page, board }) => {
  const data = snapshot();
  const active = { ...data.activity.comments, rows: taskSignals(second, 52, 7, new Date().toISOString(), 'tester') };
  data.activity.comments = active;
  const show = await pausedGallery(page, board, data);
  await show();
  const app = page.locator('#projects-app');
  const strip = app.locator('.pulsebar');
  await expect(strip).toContainText(/1 (agent|session) working now/i);
  data.activity.comments = { at: active.at + 1000, rows: [] };
  await refresh(page, data);
  await expect(strip).toContainText(/quiet right now/i);
  // Make the ledger newer while replaying the old comments. Wait for the new
  // title so a slow or missed render cannot let the negative assertion pass.
  data.projects[0].name = 'Updated tools';
  data.activity.comments = active;
  await refresh(page, data);
  await expect(app.locator('article').filter({ hasText: 'Updated tools' })).toBeVisible();
  await expect(strip).toContainText(/quiet right now/i);
  await expect(app.locator('.now')).toHaveCount(0);
  // A reload can hit a different Pages cache, even in this same tab.
  await page.reload();
  await expect(app.locator('article').filter({ hasText: 'Updated tools' })).toBeVisible();
  await expect(strip).toContainText(/quiet right now/i);
  await expect(app.locator('.now')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

test('a reservation cannot appear as work until the matching worker reports', async ({ page, board }) => {
  const data = snapshot();
  const [claim, progress] = taskSignals(second, 52, 7, new Date().toISOString(), 'tester', {
    phase: 'claimed', step: 1, status: 'Agent starting',
  });
  data.activity.comments.rows = [claim];
  const show = await pausedGallery(page, board, data);
  await show();
  const card = page.locator('#projects-app article').filter({ hasText: 'Sample tools' });
  await expect(card).toBeVisible();
  await expect(card.locator('.stats span').filter({ hasText: /\b(?:1 task open|0 (?:active )?sessions)\b/i })).toBeVisible();
  data.activity.comments = { at: data.activity.comments.at + 1000, rows: [progress, claim] };
  await refresh(page, data);
  await expect(page.locator('#projects-app .now')).toContainText('Agent starting');
  await expect(card.locator('.stats')).toContainText(/1 (?:active )?session/i);
  expect(board.launches).toEqual([]);
});

test('project activity changes in place when the same task moves to another check', async ({ page, board }) => {
  const data = snapshot(), at = new Date().toISOString();
  data.activity.comments.rows = taskSignals(second, 52, 7, at, 'tester');
  await board.open('', false, data);
  await page.clock.install();
  await page.goto(origin + '/swarm/?view=project&id=' + encodeURIComponent(repo + '#core') + '&tab=activity');
  const app = page.locator('#projects-app');
  await expect(app).toContainText('Running checks');
  await page.clock.pauseAt(Date.now() + 5000);
  const rows = taskSignals(second, 52, 7, at, 'tester', { step: 4, status: 'Checking links' });
  rows[1].updated_at = new Date(Date.parse(at) + 1000).toISOString();
  data.activity.comments = { at: data.activity.comments.at + 1000, rows };
  await refresh(page, data);
  await expect(app).toContainText('Checking links');
  await expect(app).toContainText('Observability');
  const count = app.locator('.stats span').filter({ hasText: /1 (?:active )?session\b/i });
  await expect(count).toContainText(/1 contributor\b/i);
  expect(board.launches).toEqual([]);
});

test('the detailed board reservation cannot appear as work until the matching worker reports', async ({ page, board }) => {
  const data = snapshot();
  const [claim, progress] = taskSignals(second, 52, 7, new Date().toISOString(), 'tester');
  data.activity.comments.rows = [claim];
  await page.clock.install();
  await board.open('', false, data);
  const active = page.locator('#stream [data-line]');
  await expect(page.locator('#feed')).toContainText('claimed');
  await expect(active).toHaveCount(0);
  await expect(page.locator('#project-rows .pulse')).toHaveCount(0);
  await expect(page.locator('#bar-work')).toContainText(/no active signals/i);
  await page.clock.pauseAt(Date.now() + 5000);
  data.activity.comments = { at: data.activity.comments.at + 1000, rows: [progress, claim] };
  await refresh(page, data);
  await expect(active).toHaveCount(1);
  await expect(active).toContainText('Running checks');
  await expect(active).toContainText('Observability');
  await expect(active).toContainText(/3\s*(?:of|\/)\s*6/);
  expect(board.launches).toEqual([]);
});

test('stale Pages and a denied GitHub read leave activity unknown until a newer sample arrives', async ({ page, board }) => {
  const data = snapshot(), at = new Date().toISOString();
  const rows = taskSignals(second, 52, 7, at, 'tester');
  data.activity.comments.rows = rows;
  const show = await pausedGallery(page, board, data);
  await show();
  const app = page.locator('#projects-app');
  const stats = app.locator('article').filter({ hasText: 'Sample tools' }).locator('.stats');
  await expect(stats).toContainText(/1 (?:active )?session/i);
  const denied = page.waitForResponse(r => r.url().includes('/issues/comments?') && r.status() === 403);
  await page.route('https://api.github.com/**', route => route.fulfill({
    status: 403, headers: { 'access-control-allow-origin': '*', 'retry-after': '300' }, json: {},
  }));
  // A different Pages cache returns an older observation during a worker run.
  data.activity.comments = { at: data.activity.comments.at - 1000, rows: [] };
  await page.clock.fastForward(125000);
  await denied;
  await expect(stats).toContainText(/No live data|Activity unavailable/i);
  await expect(stats).not.toContainText(/\d+ (?:active )?sessions?/i);
  // A newer Pages observation is usable even during GitHub's retry interval.
  const recovered = await page.evaluate(() => Date.now());
  data.activity.comments = { at: recovered, rows };
  await refresh(page, data);
  await expect(stats).toContainText(/1 (?:active )?session/i);
  await expect(app.locator('.now')).toContainText('Running checks');
  expect(board.launches).toEqual([]);
});

test('a missing community feed leaves confirmed core sessions visible', async ({ page, board }) => {
  const data = snapshot(), at = new Date().toISOString();
  data.projects[1].repo = 'example/community';
  data.activity.comments.rows = [41, 42, 43].map(id => ({
    id, created_at: at, updated_at: at, user: { login: 'ada' },
    issue_url: 'https://api.github.com/repos/' + repo + '/issues/120',
    body: 'Swarm active core codex coding',
  }));
  const show = await pausedGallery(page, board, data);
  await page.route('https://api.github.com/repos/example/community/**', route =>
    route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' }, json: {} }));
  await show();
  const app = page.locator('#projects-app');
  await expect(app.locator('article').filter({ hasText: 'Communications' })).toContainText('Activity unavailable');
  await expect(app.locator('article').filter({ hasText: 'Sample tools' })).toContainText(/3 sessions.*1 contributor/);
  const banner = app.locator('.pulsebar button');
  await expect(banner).toHaveAccessibleName(/At least 3 sessions working now/);
  await expect(app.locator('.now a[href*="issuecomment-"]')).toHaveCount(3);
  data.activity.comments = { at: data.activity.comments.at + 1000, rows: [] };
  await refresh(page, data);
  await expect(banner).toContainText(/activity unavailable/i);
  await expect(app.locator('.now a[href*="issuecomment-"]')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});
