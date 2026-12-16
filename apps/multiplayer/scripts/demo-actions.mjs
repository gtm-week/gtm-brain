// Runs only after the launcher checks the local environment and starts Next.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import pg from 'pg';
import { pool, put, transaction, uid } from '../lib/db.ts';
import { api, waitFor } from '../test/helpers.ts';
import { scratch, start } from '../test/native-client.mjs';
import { provision, inbound, harbor, deliver } from '../test/native-fixture.mjs';
import { tableEvidence } from '../test/table-fixture.mjs';
import { deskFixture } from '../test/desk-fixture.mjs';

import { readPair, reservePair, stateFile } from './demo-state.mjs';

assert.equal(
  process.env.DEMO_ADMIN_DATABASE_URL,
  'postgresql://demo_owner@127.0.0.1:56528/brain_m1',
);
assert.equal(process.env.DATABASE_URL, 'postgresql://brain_app@127.0.0.1:56528/brain_m1');
assert.equal(process.env.DEMO_MODE, '0');
const [, , action, value, mode] = process.argv;
async function setup() {
  const { home, suffix } = reservePair();
  const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
  await db.connect();
  try {
    process.env.TMPDIR = home;
    console.log('Setting up Fern & Co and East Works in temporary folders.');
    const s = scratch(),
      other = scratch('east');
    const ctx = await provision(db, 'fern-' + suffix, s.entity, s.person);
    const a = await provision(db, 'east-' + suffix, other.entity, other.person);
    s.bind(ctx);
    other.bind(a);
    // No engineer process or dashboard runs during delivery.
    await inbound(ctx);
    await inbound(a);
    await harbor(ctx);
    await tableEvidence(ctx);
    await deskFixture(ctx);
    writeFileSync(stateFile, JSON.stringify({ s, ctx, other, a }), { flag: 'wx', mode: 0o600 });
  } finally {
    await db.end();
  }
}

async function openRep(profile, company) {
  const { repBrowser, repContext, tls } = await import('../test/rep-browser.mjs');
  const { server, browser } = await repBrowser(profile.home, mode === 'headless');
  try {
    const context = await repContext(browser, company.repToken);
    const page = await context.newPage();
    const me = await context.request.get(tls + '/api/session');
    assert.ok(
      me.ok() && (await me.json()).actor.id === company.rep,
      'Session expired. Run npm run demo -- --reset.',
    );
    await page.goto(tls);
    await page.getByRole('heading', { name: 'Operating Day' }).waitFor();
    console.log('Casey Reed opened Operating Day in ' + company.id + '.');
    if (mode !== 'headless') await once(page, 'close');
  } finally {
    await browser.close();
    server.close();
  }
}

async function engineer(profile) {
  const mcp = await start(profile);
  try {
    if (action === 'dashboard') {
      console.log('Company', await mcp.dashboard());
      console.log('Launch', await mcp.dashboard(profile.project));
      return;
    }
    const question = 'What happened with Nolan and what remains open?';
    for (const [folder, text, object] of [
      [profile.root, question, 'answer'],
      [profile.project, question, 'answer'],
      [profile.root, 'Northwind Studio', 'brief'],
      [profile.project, 'Nolan Moss', 'brief'],
    ])
      console.log(folder, object, '\n', await mcp.query(text, folder, object));
  } finally {
    await mcp.stop();
  }
}

async function signup(ctx) {
  const receipt = await deliver(ctx, JSON.parse(readFileSync(value, 'utf8')));
  console.log(receipt);
  if (!receipt.runId) return;
  const decision = await waitFor(async () => {
    const r = await api(ctx.token, ctx.root + 'day');
    assert.equal(r.status, 200);
    return r.body.records.find((x) => x.kind === 'decision' && x.data.run === receipt.runId);
  }, Boolean);
  console.log(decision.data.branch, decision.data.reasons, decision.data.handoffs);
}

async function main() {
  if (!existsSync(stateFile)) await setup();
  const { s, other, ctx, a } = readPair();
  if (action === 'clock') {
    assert.match(
      value,
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/,
      'Use UTC, for example 2026-12-15T08:00:00Z',
    );
    const at = new Date(value).toISOString();
    assert.equal(at, value.replace('Z', '.000Z'));
    for (const c of [ctx, a])
      await transaction(c.id, c.engineer, async (tx) => {
        await tx.query('UPDATE brain.companies SET clock=$2 WHERE id=$1', [c.id, at]);
        await put(tx, {
          id: uid('clock'),
          kind: 'activity',
          data: { text: 'Demo clock changed', at, author: c.engineer },
        });
      });
    console.log('Set both companies to', at);
    return;
  }
  if (action === 'signup') return signup(ctx);
  const [profile, company] = value === 'east' ? [other, a] : [s, ctx];
  if (action === 'open') return openRep(profile, company);
  if (action === 'query' || action === 'dashboard') return engineer(profile);
  console.log('Ready. Use these commands from apps/multiplayer. Each company has separate users.');
  for (const [team, name, p] of [
    ['fern', 'Fern & Co', s],
    ['east', 'East Works', other],
  ]) {
    console.log(`
${name}
  Casey in a browser        npm run demo -- --open=${team}
  Jo asks the plugin        npm run demo -- --query=${team}
  Jo opens the dashboard    npm run demo -- --dashboard=${team}
  Company folder            ${p.root}
  Linked project            ${p.project}`);
  }
  console.log(
    '\nKeep these scratch profiles private. Sessions last 24 hours.\nClose the browser before switching companies. Stop with npm run demo -- --stop.\nWalkthrough and reset instructions in ../../docs/multiplayer/demo.md',
  );
}
try {
  await main();
} finally {
  await pool.end();
}
