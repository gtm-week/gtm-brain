import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { api } from '../helpers.ts';

export async function recoverViews({ local, rep, ctx, shot }) {
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  const nav = (p, name) => p.locator('.gb nav').getByText(name, { exact: true }).click();
  const see = (p, text) => expect(p.locator('.gb main')).toContainText(text, { timeout: 8500 });
  const row = (p, text) => p.locator('.rt-row').filter({ hasText: text });
  const step = async (p, label, input = {}) => {
    const form = p.locator('.ds form');
    if (!(await form.isVisible())) await button(p, label).first().click();
    for (const [name, value] of Object.entries(input))
      await form.locator('[name="' + name + '"]').fill(value);
    await form.locator('button.gb-primary').click();
    await expect(form).toHaveCount(0, { timeout: 8500 });
  };
  for (const p of [rep, local]) {
    await nav(p, 'Calls');
    await p.getByPlaceholder('Search calls').fill('Nina Hill');
    await button(p, 'Transcript').click();
    await p.getByPlaceholder('Find exact words').fill('central team');
    await see(p, '1 of 5 turns');
    await see(p, '0:08');
    await button(p, 'Next call prep').click();
    await see(p, 'Verify before the call');
    await nav(p, 'Inbound');
    await see(p, 'Maya Singh');
    await row(p, 'Maya Singh').click();
    await see(p, 'Battlecard');
    await see(p, 'Confirm the current workflow');
    await button(p, 'Back').first().click();
    await expect(row(p, 'Maya Singh')).toBeVisible();
  }
  await shot(local, 'inbound-queue');
  await button(local, 'New request').click();
  await local.locator('select[name=target]').selectOption('clover');
  const buyer = 'Ellis Lake';
  await step(local, 'Save request', { buyer, text: 'Can we see one complete handoff?' });
  await row(local, buyer).click();
  const target = new URLSearchParams(new URL(local.url()).hash.slice(1)).get('id');
  await button(local, 'Assign owner').click();
  await local.locator('select[name=owner]').selectOption(ctx.rep);
  await step(local, 'Assign owner');
  await see(local, 'Casey Reed');
  await expect(row(rep, buyer)).toContainText('Casey Reed', { timeout: 8500 });
  await nav(rep, 'Operating Day');
  const decision = rep.locator('.gb-card').filter({ hasText: buyer });
  await expect(decision).toContainText('Can we see one complete handoff?');
  await decision.getByText('Open brief').click();
  const keys = [];
  await rep.route('**/desk', async (route) => {
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) {
      assert.equal((await route.fetch()).status(), 200);
      await route.abort('failed');
    } else await route.continue();
  });
  await button(rep, 'Record booking').click();
  await rep.locator('input[name=start]').fill('2026-12-14T08:30');
  await rep.locator('input[name=proof]').fill('Confirmed by Ellis in writing');
  await rep.locator('.ds form button.gb-primary').click();
  await see(rep, 'Confirmation unavailable');
  await step(rep, 'Record booking');
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  await rep.unrouteAll({ behavior: 'wait' });
  await step(rep, 'Prepare call', { text: 'Confirm who accepts a missed handoff.' });
  await see(rep, 'Attendance unconfirmed');
  await button(rep, 'Save notes').click();
  await rep.getByRole('checkbox', { name: 'I confirm the buyer attended this call.' }).check();
  await step(rep, 'Save notes', { text: 'Ellis asked for an example before deciding.' });
  await see(rep, 'No transcript linked');
  await step(rep, 'Save proposal draft', { text: 'Pilot one shared queue for two weeks.' });
  await see(local, 'Pilot one shared queue');
  await step(local, 'Mark reviewed');
  await see(rep, 'Reviewed internally');
  await see(rep, 'Delivery unverified · CRM update unverified');
  const denied = await api(ctx.repToken, ctx.root + 'desk', {
    action: 'assign',
    target,
    owner: ctx.engineer,
    revision: 6,
  });
  assert.equal(denied.status, 403);
  assert.equal(
    (
      await api(ctx.token, ctx.root + 'desk', {
        action: 'notes',
        attendance: 'attended',
        target,
        text: 'stale',
        revision: 1,
      })
    ).status,
    409,
  );
  await nav(local, 'Revenue health');
  await see(local, '2 reviewed');
  await nav(rep, 'Calls');
  await rep.getByPlaceholder('Search calls').fill(buyer);
  await see(rep, 'Clover Labs · Ellis Lake');
  await see(rep, 'Ellis asked for an example before deciding.');
  await button(rep, 'Next call prep').click();
  await see(rep, 'Can we see one complete handoff?');
  await nav(rep, 'Inbound');
  await row(rep, 'Omar Wells').click();
  await step(rep, 'Record booking', {
    start: '2026-12-14T08:15',
    proof: 'Omar confirmed by email.',
  });
  await step(rep, 'Report missed call', { text: 'Omar did not join.' });
  await see(rep, 'Confirm a new time to resume preparation.');
  await expect(button(rep, 'Save proposal draft')).toHaveCount(0);
  await expect(button(rep, 'Reschedule')).toBeVisible();
  await nav(local, 'Inbound');
  await expect(row(local, 'Omar Wells')).toContainText('Missed call', { timeout: 8500 });
  await row(local, 'Omar Wells').click();
  await see(local, 'Omar did not join.');
  await nav(rep, 'Signals');
  assert.equal(
    (
      await api(ctx.repToken, ctx.root + 'desk', {
        action: 'outbound',
        target: 'expansion',
        revision: 0,
        text: 'Unverified referral',
      })
    ).status,
    422,
  );
  await row(rep, 'Ridge Works').getByText('Prepare outbound').click();
  await step(rep, 'Save outbound draft', {
    text: 'Would it help to compare regional ownership rules?',
  });
  await see(rep, 'Would it help');
  await nav(local, 'Runs');
  await local.getByPlaceholder('Search runs').fill('December qualification');
  await see(local, 'succeeded');
  await see(local, '5 qualified · 2 drafts · 0 enrollments · 0 sends');
  await see(local, 'Review the drafts for Liv and Val');
  await see(local, 'Audience review report');
  await local.getByPlaceholder('Search runs').fill(buyer);
  await see(local, 'Mark reviewed');
  await shot(local, 'run-history');
  await nav(local, 'Sources');
  await local.getByText('Company identities and domains').click();
  await see(local, 'Attio · ridge.example');
  await local.keyboard.press('Meta+k');
  await local.getByLabel('Search activity').fill('Signals');
  await local.keyboard.press('Enter');
  await expect(local.getByRole('heading', { name: 'Signals', exact: true })).toBeVisible();
  await nav(local, 'Accounts');
  await row(local, 'Northwind Studio').click();
  await button(local, 'Private review').click();
  const note = 'Device only. Confirm a follow-up privately.';
  await local.getByLabel('Private notes').fill(note);
  await local.getByLabel('Find a reference').fill('Three introductions sent');
  await local.locator('.ds-picker label:visible input').first().check();
  await local.getByLabel('Review status').selectOption('Kept');
  await button(local, 'Save privately').click();
  await see(local, 'Saved privately');
  await local.reload();
  await expect(local.getByLabel('Private notes')).toHaveValue(note);
  await local.getByLabel('Private notes').fill(note + ' Second revision.');
  await button(local, 'Save privately').click();
  await see(local, 'Revision 2');
  await expect(rep.locator('.gb')).not.toContainText(note);
  await expect(rep.locator('.gb nav[aria-label=Operations]')).not.toContainText('Private reviews');
  const snapshot = (await api(ctx.token, ctx.root + 'export')).body;
  assert.ok(!JSON.stringify(snapshot).includes(note));
  const receipt = snapshot.records.find(
    (r) => r.kind === 'preparation' && r.data.sourceId === target,
  );
  assert.equal(receipt.data.events.length, 6);
  assert.equal(receipt.data.owner, ctx.rep);
  assert.equal(receipt.data.start, '2026-12-14T07:30:00.000Z');
  assert.equal(receipt.data.stage, 'Reviewed internally');
  assert.equal(receipt.data.attendance, 'attended');
  assert.equal(receipt.data.reviewedBy, ctx.engineer);
  await nav(local, 'Operating Day');
  await button(local, 'kept').click();
  await see(local, note);
  await button(local, 'open').click();
  await local.locator('[data-item="fit-review"]').getByText('Mark reviewed').click();
  await button(local, 'reviewed').click();
  await see(local, 'Conflicting fit scores');
  await local.locator('[data-item="fit-review"]').getByText('Reopen').click();
  await button(local, 'open').click();
  await local.setViewportSize({ width: 390, height: 844 });
  await local.getByRole('button', { name: /Schedule \(/ }).click();
  await expect(local.locator('#ds-schedule h2').first()).toBeInViewport();
  await local.setViewportSize({ width: 1420, height: 980 });
  console.log(
    'Verified queue, owner handoff, replay, meeting brief, notes, proposal review, archive search, outbound draft, run events, private revisions, shortcuts and mobile schedule',
  );
}
