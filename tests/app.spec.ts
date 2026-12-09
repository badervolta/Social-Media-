// Browser tests for Streamline. Each test name starts with its ID in tests/TEST-MATRIX.md.
// The page runs for real in Chromium; the database is an in-memory copy (support/backend.ts).
import { test, expect, type Page } from '@playwright/test';
import { FakeSupabase, sessionFor, SITE, STORAGE_KEY } from './support/backend';
import { tables, NOW, MATT, AMY, BADER } from './support/fixtures';

type Opts = { role?: 'admin' | 'member'; connected?: boolean; empty?: boolean; uninvited?: boolean; signedIn?: boolean; time?: number; hash?: string;
  setup?: (f: FakeSupabase) => void };

async function open(page: Page, o: Opts = {}) {
  const fake = new FakeSupabase(tables(o));
  o.setup?.(fake);
  await fake.install(page);
  await page.clock.install({ time: o.time ?? NOW });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const me = o.role === 'member' ? AMY : MATT;
  if (o.signedIn !== false) {
    await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem('signed-out')) localStorage.setItem(k, v); },
      [STORAGE_KEY, JSON.stringify(sessionFor(me, o.time ?? NOW))]);
  }
  await page.goto(`${SITE}/${o.hash ?? ''}`);
  if (o.signedIn !== false && !fake.failReads) await expect(page.locator('#list .row, #list .empty').first()).toBeAttached();
  return { fake, me };
}
const rows = (page: Page) => page.locator('#list .row');
const rowIds = (page: Page) => rows(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));
const toast = (page: Page) => page.locator('#toast');
const detail = (page: Page) => page.locator('#detail');
async function pick(page: Page, id: string) { await page.locator(`#list .row[data-id="${id}"]`).click(); }
const clip = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

/* ---------------- A. Sign-in ---------------- */
test.describe('A sign-in', () => {
  test('A1 signed-out visitors see only the sign-in screen', async ({ page }) => {
    const { fake } = await open(page, { signedIn: false });
    await expect(page.locator('body')).toHaveClass(/locked/);
    await expect(page.locator('#gate-form')).toBeVisible();
    await expect(page.locator('#view-inbox')).toBeHidden();
    expect(fake.writes).toHaveLength(0);
    await expect(rows(page)).toHaveCount(0);
  });
  test('A2 an invalid email is rejected without requesting a link', async ({ page }) => {
    const { fake } = await open(page, { signedIn: false });
    await page.fill('#gate-email', 'not-an-email');
    await page.click('#gate-submit');
    await expect(page.locator('#gate-msg')).toContainText('Enter a valid email address');
    expect(fake.otpRequests).toHaveLength(0);
  });
  test('A3 a valid email requests a link that never creates an account and returns here', async ({ page }) => {
    const { fake } = await open(page, { signedIn: false });
    await page.fill('#gate-email', '  Matt@VoltaEffect.com ');
    await page.click('#gate-submit');
    await expect(page.locator('#gate-msg')).toContainText('Check matt@voltaeffect.com for a sign-in link');
    expect(fake.otpRequests).toHaveLength(1);
    expect(fake.otpRequests[0].body.email).toBe('matt@voltaeffect.com');
    expect(fake.otpRequests[0].body.create_user).toBe(false);
    expect(fake.otpRequests[0].redirect).toBe(`${SITE}/`);
  });
  test('A4 an uninvited email is told it has not been invited', async ({ page }) => {
    await open(page, { signedIn: false, setup: (f) => { f.otpError = { status: 422, msg: 'Signups not allowed for otp' }; } });
    await page.fill('#gate-email', 'stranger@example.com');
    await page.click('#gate-submit');
    await expect(page.locator('#gate-msg')).toContainText('has not been invited');
  });
  test('A5 too many requests asks the person to wait', async ({ page }) => {
    await open(page, { signedIn: false, setup: (f) => { f.otpError = { status: 429, msg: 'For security purposes, you can only request this once every 60 seconds' }; } });
    await page.fill('#gate-email', 'matt@voltaeffect.com');
    await page.click('#gate-submit');
    await expect(page.locator('#gate-msg')).toContainText('Wait a few minutes');
  });
  test('A6 an expired link shows its error and asks for a new link', async ({ page }) => {
    await open(page, { signedIn: false, hash: '#error=access_denied&error_description=Email+link+is+invalid+or+has+expired' });
    await expect(page.locator('#gate-msg')).toContainText('Email link is invalid or has expired. Request a new link below.');
  });
  test('A7 Google sign-in appears only when it is switched on', async ({ page, browser }) => {
    await open(page, { signedIn: false });
    await expect(page.locator('#gate-google')).toBeHidden();
    const p2 = await browser.newPage();
    await open(p2, { signedIn: false, setup: (f) => { f.googleEnabled = true; } });
    await expect(p2.locator('#gate-google')).toBeVisible();
    await p2.close();
  });
  test('A8 signing in shows the dashboard; signing out returns to sign-in and clears the inbox', async ({ page }) => {
    await open(page);
    await expect(page.locator('body')).not.toHaveClass(/locked/);
    await expect(page.locator('#user-email')).toHaveText(MATT.email);
    await page.evaluate(() => sessionStorage.setItem('signed-out', '1'));
    await page.click('#sign-out');
    await expect(page.locator('body')).toHaveClass(/locked/);
    await expect(page.locator('#gate-msg')).toContainText('signed out');
    expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBeNull();
    await page.reload();
    await expect(page.locator('body')).toHaveClass(/locked/);
  });
  test('A11 someone signed in but not on the team is told they have not been invited, and sees no inbox', async ({ page }) => {
    await open(page, { role: 'member', uninvited: true });
    await expect(page.locator('#not-invited')).toContainText('You haven’t been invited to Streamline yet');
    await expect(page.locator('#not-invited')).toContainText(AMY.email);
    await expect(rows(page)).toHaveCount(0);
    await page.clock.runFor(61_000);
    await expect(page.locator('#not-invited')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
  });
  test('A9 if the sign-in service cannot load, the page says so', async ({ page }) => {
    await open(page, { signedIn: false, setup: (f) => { f.serveLibrary = false; } });
    await expect(page.locator('#gate-msg')).toContainText('could not load');
    await expect(page.locator('#gate-submit')).toBeDisabled();
  });
});

/* ---------------- B. Inbox ---------------- */
test.describe('B inbox', () => {
  test('B1 items are ordered by priority, then newest; reviewed last', async ({ page }) => {
    await open(page);
    expect(await rowIds(page)).toEqual(['media', 'abuse', 'billing', 'pii', 'access', 'xss', 'partner', 'event', 'thanks', 'tag', 'question', 'old']);
  });
  test('B2 sort by newest', async ({ page }) => {
    await open(page);
    await page.selectOption('#f-sort', 'newest');
    expect(await rowIds(page)).toEqual(['media', 'abuse', 'billing', 'pii', 'thanks', 'access', 'question', 'xss', 'partner', 'event', 'tag', 'old']);
  });
  test('B3 filters narrow the list and combine', async ({ page }) => {
    await open(page);
    await page.selectOption('#f-platform', 'linkedin');
    expect(await rowIds(page)).toEqual(['access', 'partner', 'thanks']);
    await page.selectOption('#f-priority', 'needs');
    expect(await rowIds(page)).toEqual(['access', 'partner']);
    await page.selectOption('#f-status', 'followup');
    expect(await rowIds(page)).toEqual(['access']);
    await page.click('[data-act="clear-all"]');
    await page.selectOption('#f-type', 'Tag');
    expect(await rowIds(page)).toEqual(['tag']);
    await page.selectOption('#f-type', '');
    for (const [status, n] of [['open', 10], ['new', 9], ['followup', 1], ['reviewed', 2]] as const) {
      await page.selectOption('#f-status', status);
      await expect(rows(page)).toHaveCount(n);
    }
  });
  test('B4 search matches sender, text, context and reason, ignoring case', async ({ page }) => {
    await open(page);
    for (const [q, ids] of [['WHEELCHAIR', ['access']], ['priya', ['thanks']], ['herald', ['media']], ['tagged @voltaeffect', ['tag']], ['media request', ['media']]] as const) {
      await page.fill('#f-q', q);
      expect(await rowIds(page)).toEqual(ids);
    }
  });
  test('B5 results line and filter chips are accurate', async ({ page }) => {
    await open(page);
    await expect(page.locator('#results-line')).toContainText('Showing 12 of 12');
    await page.selectOption('#f-platform', 'instagram');
    await page.fill('#f-q', 'charged');
    await expect(page.locator('#results-line')).toContainText('Showing 1 of 12');
    await expect(page.locator('.fchip')).toHaveCount(2);
    await page.locator('.fchip', { hasText: 'charged' }).locator('button').click();
    await expect(page.locator('#results-line')).toContainText('Showing 4 of 12');
    await expect(page.locator('#f-q')).toHaveValue('');
    await page.click('[data-act="clear-all"]');
    await expect(page.locator('#results-line')).toContainText('Showing 12 of 12');
    await expect(page.locator('#f-platform')).toHaveValue('');
  });
  test('B6 empty states', async ({ page, browser }) => {
    await open(page, { empty: true, connected: false });
    await expect(page.locator('#list')).toContainText("Connect Volta's accounts to get started");
    const p2 = await browser.newPage();
    await open(p2, { empty: true, connected: true });
    await expect(p2.locator('#list')).toContainText("You're all caught up");
    await p2.close();
    const p3 = await browser.newPage();
    await open(p3);
    await p3.fill('#f-q', 'zzzz-nothing');
    await expect(p3.locator('#list')).toContainText('Nothing matches these filters');
    await p3.locator('#list [data-act="clear-all"]').click();
    await expect(rows(p3)).toHaveCount(12);
    await p3.close();
  });
  test('B7 summary tiles show the right counts and filter the list', async ({ page }) => {
    await open(page);
    const v = (k: string) => page.locator(`.metric[data-k="${k}"] .v`);
    await expect(v('total')).toHaveText('12');
    await expect(v('urgent')).toHaveText('4');
    await expect(v('needs')).toHaveText('4');
    await expect(v('reviewed')).toHaveText('2');
    await page.click('.metric[data-k="urgent"]');
    expect(await rowIds(page)).toEqual(['media', 'abuse', 'billing', 'pii']);
    await page.click('.metric[data-k="needs"]');
    expect(await rowIds(page)).toEqual(['access', 'xss', 'partner', 'event']);
    await page.click('.metric[data-k="reviewed"]');
    expect(await rowIds(page)).toEqual(['question', 'old']);
    await page.click('.metric[data-k="total"]');
    await expect(rows(page)).toHaveCount(12);
  });
  test('B8 sidebar counts are right and a platform filters to its open items', async ({ page }) => {
    await open(page);
    await expect(page.locator('#c-inbox')).toHaveText('10');
    await expect(page.locator('#c-mod')).toHaveText('2');
    await expect(page.locator('#plat-list [data-p="linkedin"] .count')).toHaveText('3 open');
    await expect(page.locator('#plat-list [data-p="facebook"] .count')).toHaveText('4 open');
    await expect(page.locator('#plat-list [data-p="instagram"] .count')).toHaveText('3 open');
    await page.click('#plat-list [data-p="facebook"]');
    expect(await rowIds(page)).toEqual(['media', 'abuse', 'xss', 'event']);
  });
  test('B9 new items carry the new dot', async ({ page }) => {
    await open(page);
    await expect(page.locator('#list .row .new-dot')).toHaveCount(9);
  });
  test('B10 flagged comments are hidden in the list until revealed', async ({ page }) => {
    await open(page);
    const row = page.locator('#list .row[data-id="abuse"]');
    await expect(row).toContainText('Content hidden until reviewed');
    await expect(row).not.toContainText('idiots');
    await row.click();
    await page.click('#detail [data-act="reveal"]');
    await expect(row).toContainText('you idiots');
  });
  test('B11 social media text is shown as text and never runs as code', async ({ page }) => {
    await open(page);
    await pick(page, 'xss');
    await expect(page.locator('#list .row[data-id="xss"]')).toContainText('<script>window.__xss=2</script> hello?');
    await expect(detail(page)).toContainText('<img src=x onerror="window.__xss=1">');
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
    await expect(page.locator('#list img, #detail img')).toHaveCount(0);
  });
  test('B12 time labels: minutes, hours, then a date for older items', async ({ page }) => {
    await open(page);
    const when = (id: string) => page.locator(`#list .row[data-id="${id}"] .r-side span`).first();
    await expect(when('media')).toHaveText('30 min ago');
    await expect(when('billing')).toHaveText('2 h ago');
    await expect(when('tag')).toHaveText('yesterday');
    await expect(when('old')).not.toHaveText('yesterday'); // received 10 days ago
  });
  test('B13 the type filter offers exactly the types in the data', async ({ page }) => {
    await open(page);
    expect(await page.locator('#f-type option').allTextContents()).toEqual(['All types', 'Comment', 'Mention', 'Tag']);
  });
});

/* ---------------- C. Detail and status ---------------- */
test.describe('C detail and status', () => {
  test('C1 detail shows the item and why it was classified', async ({ page }) => {
    await open(page);
    await pick(page, 'media');
    const d = detail(page);
    for (const s of ['Facebook · Comment', 'Sarah Chen', 'On post: “Pitch night is back”', 'interview today?', 'Media request: mentions “reporter”.', 'Rule matched: media', 'on reporter', 'Tue, Dec 8']) {
      await expect(d).toContainText(s);
    }
  });
  test('C2 mark reviewed saves the status and logs it', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'media');
    await page.click('#detail [data-act="status"][data-s="reviewed"]');
    await expect(toast(page)).toContainText('Marked reviewed');
    await expect.poll(() => fake.writesTo('streamline_interactions', 'PATCH').length).toBe(1);
    const w = fake.writesTo('streamline_interactions', 'PATCH')[0];
    expect(w.query.id).toBe('eq.media');
    expect(w.body.status).toBe('reviewed');
    await expect.poll(() => fake.writesTo('streamline_activity_log').map((x) => x.body)).toEqual([
      { interaction_id: 'media', actor: MATT.id, actor_email: MATT.email, action: 'Marked reviewed' }]);
    await expect(page.locator('#list .row[data-id="media"] .st')).toHaveText('Reviewed');
  });
  test('C3 follow-up and reopen save and log', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'event');
    await page.click('#detail [data-act="status"][data-s="followup"]');
    await page.click('#detail [data-act="status"][data-s="new"]');
    await expect.poll(() => fake.writesTo('streamline_interactions', 'PATCH').map((w) => w.body.status)).toEqual(['followup', 'new']);
    await expect.poll(() => fake.writesTo('streamline_activity_log').map((w) => w.body.action)).toEqual(['Marked for follow-up', 'Reopened']);
  });
  test('C4 marking a flagged item reviewed records "Kept visible"', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'abuse');
    await page.click('#detail [data-act="status"][data-s="reviewed"]');
    await expect.poll(() => fake.writesTo('streamline_interactions', 'PATCH')[0]?.body.moderation).toBe('kept');
    await expect(page.locator('#c-mod')).toHaveText('1');
  });
  test('C5 reopening an item clears its moderation decision', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'abuse');
    await page.click('#detail [data-act="status"][data-s="reviewed"]');
    await page.click('#detail [data-act="status"][data-s="new"]');
    await expect.poll(() => fake.writesTo('streamline_interactions', 'PATCH').at(-1)?.body.moderation).toBe('pending');
    await expect(page.locator('#c-mod')).toHaveText('2');
  });
  test('C6 history lists actions newest first, with who did each', async ({ page }) => {
    await open(page);
    await pick(page, 'access');
    await page.click('#detail [data-act="status"][data-s="reviewed"]');
    const log = await page.locator('#detail .log li span').allTextContents();
    expect(log).toEqual([`Marked reviewed · ${MATT.email}`, `Marked for follow-up · ${BADER.email}`, 'Received']);
  });
  test('C7 on a wide screen the top item opens automatically', async ({ page }) => {
    await open(page);
    await expect(detail(page)).toContainText('Sarah Chen');
  });
  test('C8 a reviewed item still shows its original priority', async ({ page }) => {
    await open(page);
    await pick(page, 'question');
    await expect(detail(page)).toContainText('Was: Needs response');
  });
  test('C9 saving a status sends only workflow fields', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'billing');
    await page.click('#detail [data-act="status"][data-s="followup"]');
    await expect.poll(() => fake.writesTo('streamline_interactions').length).toBe(1);
    expect(Object.keys(fake.writesTo('streamline_interactions')[0].body).sort()).toEqual(['intent', 'moderation', 'status', 'updated_at']);
  });  test('C10 "Open in <platform>" opens the original post in a new tab, and only for links on that platform', async ({ page }) => {
    await open(page);
    await pick(page, 'event');
    const link = page.locator('#detail .d-top [data-open-link]');
    await expect(link).toHaveText('Open in Facebook');
    await expect(link).toHaveAttribute('href', 'https://www.facebook.com/1807496714173033/posts/1757442845845087?comment_id=1');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await pick(page, 'billing');
    await expect(page.locator('#detail [data-open-link]')).toHaveCount(0);
    await pick(page, 'xss');
    await expect(page.locator('#detail [data-open-link]')).toHaveCount(0);
  });
});

/* ---------------- D. Replies ---------------- */
test.describe('D replies', () => {
  const reply = (page: Page) => page.locator('#detail textarea');
  test('D1 the draft fits the item and greets by first name, or "there" when no name is known', async ({ page }) => {
    await open(page);
    await pick(page, 'event');
    await expect(reply(page)).toHaveValue(/^Hi Tom, thanks for asking!/);
    await pick(page, 'billing');
    await expect(reply(page)).toHaveValue(/^Hi there, I'm sorry about the double charge/);
    await pick(page, 'access'); // a LinkedIn commenter whose name LinkedIn doesn't share
    await expect(reply(page)).toHaveValue(/^Hi there, thank you for asking/);
  });
  test('D2 [bracketed] gaps block approval until removed', async ({ page }) => {
    await open(page);
    await pick(page, 'event');
    await expect(page.locator('#approve-btn')).toBeDisabled();
    await expect(page.locator('#ph-warn')).toContainText('Fill in or delete the [bracketed] parts');
    await reply(page).fill('Hi Tom, yes, it will be recorded and posted next week.');
    await expect(page.locator('#approve-btn')).toBeEnabled();
    await expect(page.locator('#ph-warn')).toBeEmpty();
  });
  test('D3 Friendly and Brief switch the draft', async ({ page }) => {
    await open(page);
    await pick(page, 'event');
    await page.click('#detail [data-act="tone"][data-v="1"]');
    await expect(reply(page)).toHaveValue(/^Hi Tom, thanks for checking\./);
    await page.click('#detail [data-act="tone"][data-v="0"]');
    await expect(reply(page)).toHaveValue(/^Hi Tom, thanks for asking!/);
  });
  test('D4 edits are saved automatically after a pause', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'event');
    await reply(page).fill('Hi Tom, it will be recorded.');
    await page.clock.runFor(800);
    await expect.poll(() => fake.writesTo('streamline_reply_drafts').at(-1)?.body).toMatchObject(
      { interaction_id: 'event', body: 'Hi Tom, it will be recorded.', state: 'edited', updated_by: MATT.id });
  });
  test('D5 approving records who and when, locks the text, and posts nothing', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'event');
    await reply(page).fill('Hi Tom, it will be recorded.');
    await page.click('#approve-btn');
    await expect(toast(page)).toContainText('Nothing was posted');
    await expect(detail(page)).toContainText(`Approved by ${MATT.email}`);
    await expect(detail(page)).toContainText('Not posted.');
    await expect(reply(page)).toHaveAttribute('readonly', '');
    await expect(page.locator('#detail .btn-row [data-open-link]')).toHaveText('Open in Facebook');
    await expect.poll(() => fake.writesTo('streamline_reply_drafts').at(-1)?.body).toMatchObject({ state: 'approved', approved_by: MATT.id });
    await expect.poll(() => fake.writesTo('streamline_activity_log').at(-1)?.body.action).toBe('Reply approved (not posted)');
  });
  test('D6 "Edit again" withdraws approval', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'partner'); // approved earlier by Bader
    await expect(detail(page)).toContainText(`Approved by ${BADER.email}`);
    await page.click('#detail [data-act="unapprove"]');
    await expect(reply(page)).not.toHaveAttribute('readonly', '');
    await expect.poll(() => fake.writesTo('streamline_reply_drafts').at(-1)?.body).toMatchObject({ state: 'edited', approved_by: null });
  });
  test('D7 "Copy reply" puts the reply on the clipboard', async ({ page }) => {
    await open(page);
    await pick(page, 'partner');
    await page.click('#detail [data-act="copy-reply"]');
    await expect(toast(page)).toContainText('Reply copied');
    expect(await clip(page)).toBe('Hi there, thanks! Send us your email.');
  });
  test('D8 "Restore suggestion" brings back the template', async ({ page }) => {
    await open(page);
    await pick(page, 'event');
    await reply(page).fill('something else');
    await page.click('#detail [data-act="regen"]');
    await expect(reply(page)).toHaveValue(/^Hi Tom, thanks for asking!/);
  });
  test('D9 informational items need no reply, with an option to thank anyway', async ({ page }) => {
    await open(page);
    await pick(page, 'thanks');
    await expect(detail(page)).toContainText('No reply needed');
    await page.click('#detail [data-act="write-anyway"]');
    await expect(reply(page)).toHaveValue(/^Thank you, Priya!/);
  });
  test('D10 flagged items: reply paused while pending, not recommended for abuse', async ({ page }) => {
    await open(page);
    await pick(page, 'abuse');
    await expect(detail(page)).toContainText('Reply paused');
    await page.click('#detail [data-act="status"][data-s="reviewed"]');
    await expect(detail(page)).toContainText('No reply recommended');
  });
  test('D11 an empty reply cannot be approved', async ({ page }) => {
    await open(page);
    await pick(page, 'event');
    await reply(page).fill('Hi Tom, yes.');
    await expect(page.locator('#approve-btn')).toBeEnabled();
    await reply(page).fill('   ');
    await expect(page.locator('#approve-btn')).toBeDisabled();
  });
});

/* ---------------- E. Moderation ---------------- */
test.describe('E moderation', () => {
  const card = (page: Page, text: string) => page.locator('.mcard', { hasText: text });
  test('E1 the queue lists flagged items, blurred, with "Show content"', async ({ page }) => {
    await open(page, { hash: '#moderation' });
    await expect(page.locator('#mod-pending .mcard')).toHaveCount(2);
    await expect(card(page, 'Troll Account').locator('.quote')).toHaveClass(/blur/);
    await card(page, 'Troll Account').locator('[data-act="reveal"]').click();
    await expect(card(page, 'Troll Account').locator('.quote')).not.toHaveClass(/blur/);
  });
  for (const [id, dec, status, text] of [
    ['E2', 'kept', 'reviewed', 'Kept visible'],
    ['E3', 'hide', 'followup', 'hide or delete it there'],
    ['E4', 'escalated', 'followup', 'Escalated to manager'],
  ] as const) {
    test(`${id} decision "${dec}" is saved and explained`, async ({ page }) => {
      const { fake } = await open(page, { hash: '#moderation' });
      await card(page, 'Troll Account').locator(`[data-act="mod"][data-d="${dec}"]`).click();
      await expect(page.locator('#mod-done')).toContainText(text);
      await expect(page.locator('#mod-pending .mcard')).toHaveCount(1);
      await expect.poll(() => fake.writesTo('streamline_interactions').at(-1)?.body).toMatchObject({ moderation: dec, status });
      await expect(toast(page)).toContainText('Nothing was changed on Facebook');
    });
  }
  test('E5 "Undo decision" returns the item to the queue', async ({ page }) => {
    const { fake } = await open(page, { hash: '#moderation' });
    await card(page, 'Troll Account').locator('[data-act="mod"][data-d="kept"]').click();
    await page.locator('#mod-done [data-act="mod-undo"]').click();
    await expect(page.locator('#mod-pending .mcard')).toHaveCount(2);
    await expect.poll(() => fake.writesTo('streamline_interactions').at(-1)?.body).toMatchObject({ moderation: 'pending', status: 'new' });
  });
  test('E6 "Open in inbox" opens that item with filters cleared', async ({ page }) => {
    await open(page);
    await page.selectOption('#f-platform', 'linkedin');
    await page.click('#nav a[data-view="moderation"]');
    await card(page, 'Jane Doe').locator('[data-act="open"]').click();
    await expect(page).toHaveURL(/#inbox$/);
    await expect(page.locator('#f-platform')).toHaveValue('');
    await expect(detail(page)).toContainText('Jane Doe');
  });
  test('E7 the sidebar moderation count is correct', async ({ page }) => {
    await open(page, { hash: '#moderation' });
    await expect(page.locator('#c-mod')).toHaveText('2');
    await card(page, 'Jane Doe').locator('[data-act="mod"][data-d="escalated"]').click();
    await expect(page.locator('#c-mod')).toHaveText('1');
  });
});

/* ---------------- F. Digest ---------------- */
test.describe('F digest', () => {
  const digest = (page: Page) => page.locator('#digest');
  const section = (page: Page, title: string) => page.locator('#digest .e-sec', { has: page.locator('h3', { hasText: title }) });
  test('F1 the digest covers only items since the digest time yesterday', async ({ page }) => {
    await open(page, { hash: '#digest' });
    await expect(digest(page)).toContainText('10 interactions since yesterday at 1:00 p.m. across LinkedIn (3), Facebook (4) and Instagram (3).');
    await expect(digest(page)).not.toContainText('@startup_hub'); // 26 hours old
  });
  test('F2 each section holds the right items', async ({ page }) => {
    await open(page, { hash: '#digest' });
    await expect(digest(page)).toContainText('2 urgent items need you first, starting with Sarah Chen. 4 need a reply and 2 comments are waiting in moderation.');
    await expect(section(page, 'Do first').locator('li')).toHaveCount(2);
    await expect(section(page, 'Moderation queue').locator('li')).toHaveCount(2);
    await expect(section(page, 'Reply when you can').locator('li')).toHaveCount(4);
    await expect(section(page, 'Good news').locator('li')).toHaveCount(1);
    await expect(section(page, 'Already handled')).toContainText('1 reviewed · 1 marked for follow-up · 1 reply approved');
  });
  test('F2 "Reply when you can" shows at most 8, then "plus n more"', async ({ page }) => {
    await open(page, { hash: '#digest', setup: (f) => {
      for (let n = 0; n < 7; n++) f.tables.streamline_interactions.push({ ...f.tables.streamline_interactions[5], id: 'extra' + n, external_id: 'x' + n, received_at: new Date(NOW - 3600e3).toISOString() });
    } });
    await expect(section(page, 'Reply when you can').locator('li')).toHaveCount(8);
    await expect(digest(page)).toContainText('Plus 3 more in the inbox.');
  });
  test('F3 the digest never shows flagged comment text', async ({ page }) => {
    await open(page, { hash: '#digest' });
    await expect(digest(page)).not.toContainText('idiots');
    await expect(digest(page)).not.toContainText('902-555-1234');
    await page.click('[data-act="copy-digest"]');
    const text = await clip(page);
    expect(text).not.toContain('idiots');
    expect(text).not.toContain('902-555-1234');
  });
  test('F4 "Copy as text" copies a plain-text version', async ({ page }) => {
    await open(page, { hash: '#digest' });
    await page.click('[data-act="copy-digest"]');
    const text = await clip(page);
    expect(text).toContain('YOUR 1:00 P.M. SOCIAL DIGEST');
    expect(text).toContain('DO FIRST (2)');
    expect(text).toContain('- [Facebook] Sarah Chen:');
    expect(text).not.toMatch(/<(li|p|span|section|button)\b/);
  });
  test('F5 "Generate digest" saves a copy for the team', async ({ page }) => {
    const { fake } = await open(page, { hash: '#digest' });
    await page.click('[data-act="gen-digest"]');
    await expect(toast(page)).toContainText('Digest regenerated');
    await expect.poll(() => fake.writesTo('streamline_digests').length).toBe(1);
    const body = fake.writesTo('streamline_digests')[0].body;
    expect(body.generated_by).toBe(MATT.id);
    expect(body.window_start).toBe('2026-12-07T17:00:00.000Z');
    expect(body.summary_text).toContain('DO FIRST (2)');
  });
  test('F6 F7 admins can change the digest time and it shows everywhere', async ({ page }) => {
    const { fake } = await open(page, { hash: '#digest' });
    await page.click('#dg-time-change');
    await page.selectOption('#dg-time-select', String(9 * 60));
    await page.click('[data-act="save-time"]');
    await expect(toast(page)).toContainText('Digest time set to 9:00 a.m.');
    await expect.poll(() => fake.writesTo('streamline_app_settings')[0]?.body).toMatchObject({ digest_hour: 9, digest_minute: 0, updated_by: MATT.id });
    for (const t of await page.locator('.dg-time').allTextContents()) expect(t).toBe('9:00 a.m.');
  });
  test('F6 members do not see the option to change the digest time', async ({ page }) => {
    await open(page, { role: 'member', hash: '#digest' });
    await expect(page.locator('#dg-time-change')).toBeHidden();
  });
  test('F8 at the digest time an open dashboard shows a notice', async ({ page }) => {
    await open(page, { time: Date.parse('2026-12-08T16:59:00Z') }); // 12:59 p.m. Atlantic
    await expect(page.locator('#c-digest')).toBeHidden();
    await page.clock.runFor(75_000);
    await expect(toast(page)).toContainText('1:00 p.m. digest is ready');
    await expect(page.locator('#c-digest')).toBeVisible();
  });
});

/* ---------------- G. Spoken catch-up (script only; audio is a manual check) ---------------- */
test.describe('G spoken catch-up', () => {
  const script = async (page: Page) => { await page.locator('.pod-script summary').click(); return page.locator('#pod-script').innerText(); };
  test('G1 one-host and two-host scripts follow the digest', async ({ page }) => {
    await open(page, { hash: '#digest' });
    const solo = await script(page);
    expect(solo).toContain('ten interactions have come in');
    expect(solo).not.toContain('Sam:');
    await page.click('[data-act="pod-hosts"][data-n="2"]');
    const duo = await page.locator('#pod-script').innerText();
    expect(duo).toContain('Maya:');
    expect(duo).toContain('Sam:');
  });
  test('G2 the script never reads links, emails, phone numbers, gaps or flagged comments', async ({ page }) => {
    await open(page, { hash: '#digest' });
    const s = await script(page);
    expect(s).toContain('an email address');
    for (const bad of ['mike@example.com', 'http', '902-555', 'idiots', 'scam', '[']) expect(s).not.toContain(bad);
  });
  test('G3 a quiet day gives a short "nothing new" script', async ({ page }) => {
    await open(page, { hash: '#digest', empty: true });
    expect(await script(page)).toContain('It’s been a quiet stretch');
  });
});

/* ---------------- H. Connected accounts and help ---------------- */
test.describe('H accounts and help', () => {
  test('H1 each platform shows its connection state', async ({ page }) => {
    await open(page, { hash: '#accounts' });
    const c = (n: number) => page.locator('#conn-list .conn').nth(n);
    await expect(c(0)).toContainText(`Connected to Volta by ${MATT.email}`);
    await expect(c(1)).toContainText('The connection expired');
    await expect(c(2)).toContainText('LinkedIn request failed (HTTP 500)');
  });
  test('H2 admins see connect buttons; members see "An admin can connect this"', async ({ page, browser }) => {
    await open(page, { hash: '#accounts' });
    await expect(page.locator('#conn-list [data-act="connect"]')).toHaveCount(3);
    const p2 = await browser.newPage();
    await open(p2, { role: 'member', hash: '#accounts' });
    await expect(p2.locator('#conn-list [data-act="connect"]')).toHaveCount(0);
    await expect(p2.locator('#conn-list')).toContainText('An admin can connect this');
    await p2.close();
    await page.locator('#conn-list [data-act="connect"]').first().click();
    await expect(toast(page)).not.toContainText('developer setup is finished');
  });
  test('H3 the "nothing connected" banner shows only when nothing is connected', async ({ page, browser }) => {
    await open(page);
    await expect(page.locator('#banner')).toBeHidden();
    const p2 = await browser.newPage();
    await open(p2, { connected: false });
    await expect(p2.locator('#banner')).toBeVisible();
    await p2.close();
  });
  test('H4 "How it works" describes what works today', async ({ page }) => {
    await open(page, { hash: '#about' });
    const about = page.locator('#view-about');
    await expect(about).not.toContainText('Nothing is synced today');
    await expect(about).not.toContainText('No social accounts connected yet');
  });
});

/* ---------------- I. Reliability ---------------- */
test.describe('I reliability', () => {
  test('I1 if the inbox cannot load, the page says so', async ({ page }) => {
    await open(page, { setup: (f) => { f.failReads = true; } });
    await expect(page.locator('#list')).toContainText('Couldn’t load the inbox');
  });
  test('I2 if a change cannot be saved, the person is told', async ({ page }) => {
    const { fake } = await open(page);
    fake.failWrites = true;
    await pick(page, 'media');
    await page.click('#detail [data-act="status"][data-s="reviewed"]');
    await expect(toast(page)).toContainText('Couldn’t save that change');
  });
  test('I3 the inbox refreshes every minute, but not while someone is typing', async ({ page }) => {
    const { fake } = await open(page);
    const add = (id: string) => fake.tables.streamline_interactions.push({ ...fake.tables.streamline_interactions[0], id, external_id: id, sender: 'Fresh ' + id });
    add('fresh1');
    await page.clock.runFor(61_000);
    await expect(page.locator('#list .row[data-id="fresh1"]')).toBeVisible();
    await pick(page, 'event');
    await page.locator('#detail textarea').focus();
    add('fresh2');
    await page.clock.runFor(61_000);
    await expect(page.locator('#list .row[data-id="fresh2"]')).toHaveCount(0);
  });
  test('I4 if the open item disappears on refresh, the detail closes cleanly', async ({ page }) => {
    const { fake } = await open(page);
    await pick(page, 'media');
    fake.tables.streamline_interactions = fake.tables.streamline_interactions.filter((r) => r.id !== 'media');
    await page.clock.runFor(61_000);
    await expect(detail(page)).toContainText('Select an interaction');
  });
  test('I5 the light/dark choice is remembered', async ({ page }) => {
    await open(page);
    await page.click('#theme-toggle');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
  test('I6 on a narrow screen the detail opens as a sheet and Escape closes it', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await open(page);
    await pick(page, 'media');
    await expect(page.locator('body')).toHaveClass(/sheet/);
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).not.toHaveClass(/sheet/);
  });
});
