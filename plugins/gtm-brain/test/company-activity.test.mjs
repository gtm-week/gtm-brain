import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync, chmodSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { addName, writePointer, writeProjects } from '../lib/brain.mjs';
import { combinedRead, bindingFile, dashboardActivity } from '../lib/company-activity.mjs';
import { openDatabase } from '../lib/memory-index-store.mjs';
import { readActivity, runStatus } from '../lib/activity.mjs';

test('D5: a successful run says nothing about enrollment or delivery without reported results', async () => {
  const { reportedResults } = await import('../lib/activity.mjs');
  const data = { state: 'succeeded', evidence: ['report'] };
  const results = { qualified: 5, drafts: 2, enrollments: 0, sends: 0 };
  assert.equal(reportedResults(data), '');
  assert.equal(reportedResults({ ...data, results: { drafts: 1 } }), 'Reported results incomplete');
  assert.equal(reportedResults({ state: 'succeeded', results }), 'Reported results incomplete');
  assert.equal(reportedResults({ ...data, results: { ...results, drafts: -1 } }), 'Reported results incomplete');
  assert.equal(reportedResults({ ...data, results }), '5 qualified · 2 drafts · 0 enrollments · 0 sends');
});

function scratch(t) {
  const home=realpathSync(mkdtempSync(join(tmpdir(),'brain-activity-')));
  t.after(() => rmSync(home, { recursive:true, force:true }));
  process.env.HOME=home;
  process.env.CODEX_HOME=join(home,'.codex');
  const root=join(home,'private-folder');
  mkdirSync(root);
  execFileSync('bash',[fileURLToPath(new URL('../scripts/gtm-brain-setup/setup.sh',import.meta.url)),
    '--company','Rain Studio','--owner','Owner <owner@rain.example>','--one-liner','Example','--team','none','--dashboard','on-demand'],
    {cwd:root,env:{...process.env,GTM_BRAIN_NO_VERSION_CHECK:'1',GTM_BRAIN_NO_WATCH:'1'}});
  return { home, root };
}

test('a folder-only answer is unchanged and a verified link sends IDs and dates only', async t => {
  const {home, root} = scratch(t);
  const org=addName(root,'Moss Studio',{kind:'organization'});
  const args={brain:root,object:'answer',search:'What happened with Moss Studio today? confidential-words',today:'2026-12-14'};
  const empty={content:[{type:'text',text:'Not found: no note\nAnswer from all the notes shown: no evidence.'}]};
  const calls=[];
  const base='https://company.example/api/v1/companies/rain/activity';
  const page={version:1,seal:'current',actor:{id:'member'},company:{id:'rain'},roster:[],records:[
    {company_id:'rain',id:'moss',kind:'account',revision:1,data:{name:org.name,entityId:org.id}},
    {company_id:'rain',id:'r-1',account_id:'moss',kind:'outcome',revision:1,data:{text:'Confirmed a callback.',author:'member',verification:'reported'}}
  ]};
  t.mock.method(globalThis,'fetch',async (path,options)=>{
    calls.push({path,options});
    return Response.json(page);
  });
  assert.equal(await combinedRead(args,empty),empty);
  assert.equal(calls.length,0);
  const binding=bindingFile(root);
  mkdirSync(join(home,'.gtm-brain-devices'),{mode:0o700});
  writeFileSync(binding,JSON.stringify({version:1,origin:'https://company.example',company:'rain',actor:'member',token:'device-test',links:[{entity:org.id,account:'moss'}]}),{mode:0o600});
  const text=(await combinedRead(args,empty)).content[0].text;
  assert.match(text,/Confirmed a callback/);
  assert.doesNotMatch(text,/Not found|Answer from all/);
  assert.equal(calls.length,2);
  for(const {path,options} of calls){
    const u=new URL(path);
    assert.equal(u.origin+u.pathname,base);
    assert.equal(u.searchParams.get('entity'),org.id);
    assert.equal(u.searchParams.get('account'),'moss');
    assert.equal(u.searchParams.get('from'),'2026-12-14');
    assert.equal(u.searchParams.get('until'),'2026-12-15');
    assert.equal(options.body,undefined);
    assert.equal(options.redirect,'error');
    assert.deepEqual(options.headers,{authorization:'Bearer device-test'});
    assert.doesNotMatch(decodeURIComponent(path),/confidential|private-folder|Moss|device-test/);
  }
  page.records[0].data.entityId='e_wrong';
  const bad=(await combinedRead(args,empty)).content[0].text;
  assert.match(bad,/could not be verified/);
  assert.doesNotMatch(bad,/Confirmed a callback/);
  if(process.getuid){
    chmodSync(binding,0o644);
    assert.match((await combinedRead(args,empty)).content[0].text,/could not be verified/);
    assert.equal(calls.length,4);
  }
});

test('both clients reject stale data before showing a partial page or a delayed response',async()=>{
  for(const next of [null,'cursor']){
    const read=async path=>({version:1,records:[{id:'one'}],next,seal:path.includes('after=')?'changed':'first'});
    await assert.rejects(readActivity(read),/Activity changed/);
  }
});

test('a missing start needs evidence covering that exact instant',()=>{
  const now='2026-12-14T08:00:00Z';
  const data={expectedAt:'2026-12-14T06:00:00Z',coveredThrough:now};
  const record={kind:'occurrence',data};
  assert.equal(runStatus(record,now),'unknown');
  data.coveredFrom='2026-12-14T06:01:00Z';
  assert.equal(runStatus(record,now),'unknown');
  data.coveredFrom=data.expectedAt;
  assert.equal(runStatus(record,now),'missed');
  data.expectedAt='2026-12-15T06:00:00Z';
  assert.equal(runStatus(record,now),'scheduled');
});

test('both readers reject repeated pages and incomplete reads instead of duplicating or losing work', async () => {
  for (const bad of ['cycle', 'overlap', 'truncated']) {
    let calls = 0;
    await assert.rejects(
      readActivity(async (path) => {
        if (++calls > 4) throw Error('Cursor loop');
        const page = { version: 1, seal: 'stable', records: [{ id: 'one' }], next: 'page-two' };
        if (path.includes('check=')) return { seal: page.seal };
        if (bad === 'truncated') return { ...page, next: null, total: 2 };
        if (calls === 1) return page;
        return bad === 'cycle' ? { ...page, records: [{ id: 'two' }] } : { ...page, next: null };
      }),
      /Activity changed/,
      bad,
    );
  }
});

test('team questions surface relevant evidence first even after 4,001 records, with a way to read the rest', async (t) => {
  const { root, home } = scratch(t);
  const org = addName(root, 'Northwind Studio', { kind: 'organization' });
  const nolan = addName(root, 'Nolan Moss', { kind: 'person', aliases: ['Nolan'] });
  const binding = bindingFile(root);
  mkdirSync(join(home, '.gtm-brain-devices'), { mode: 0o700 });
  const b = {
    version: 1,
    origin: 'https://company.example',
    company: 'fern',
    actor: 'jo',
    token: 'device-test',
    links: [{ entity: org.id, account: 'northwind', people: [nolan.id] }],
  };
  const bind = (over = {}) => writeFileSync(binding, JSON.stringify({ ...b, ...over }), { mode: 0o600 });
  bind();
  const record = (id, kind, data, account_id = 'northwind') => ({
    company_id: 'fern',
    id,
    kind,
    data,
    account_id,
    revision: 1,
  });
  const filler = Array.from({ length: 4001 }, (_, i) =>
    record('account-' + i, 'account', { name: 'Account ' + i }, null),
  );
  const account = [
    record(
      'northwind',
      'account',
      { entityId: org.id, people: [nolan.id], name: org.name, dealOwner: 'jo', person: nolan.name },
      null,
    ),
    record('intro', 'evidence', { text: 'Three introductions sent.', source: 'Sent mail' }),
    record('reached', 'outcome', {
      kind: 'reached',
      verification: 'reported',
      text: 'Reached Nolan. Please call back.',
      author: 'casey',
      work: 'call-first',
      occurredAt: '2026-12-14T07:52:00Z',
      timeZone: 'Europe/Vienna',
      evidence: ['intro'],
    }),
    record('feedback-first', 'work', {
      title: 'Feedback still due',
      kind: 'feedback',
      status: 'open',
      owner: 'casey',
    }),
    record('callback', 'work', {
      title: 'Call back',
      kind: 'callback',
      status: 'open',
      owner: 'casey',
      dueAt: '2026-12-15T07:52:00Z',
      timeZone: 'Europe/Vienna',
      evidence: ['reached'],
    }),
    record('crm-task', 'work', {
      title: 'Verify completion',
      kind: 'crm-confirmation',
      status: 'open',
      owner: 'casey',
      crmStatus: 'open',
    }),
    record('score-review', 'case', {
      title: 'Conflicting scores',
      reason: 'Clay 62 vs CRM 85',
      state: 'open',
    }),
    record('harbor', 'campaign-review', {
      campaign: 'harbor',
      total: 72,
      counts: { finished: 53, failed: 9, excluded: 8, stopped: 2 },
      enrollments: 0,
      entries: [],
    }),
    record('future', 'occurrence', { title: 'Next enrichment', expectedAt: '2026-12-16T08:00:00Z' }),
    record('last', 'run', { title: 'November audience refresh', state: 'failed', owner: 'casey' }),
    record('withdrawn', 'claim', { state: 'withdrawn', text: 'No longer current' }),
  ];
  const pages = {
    version: 1,
    company: { id: 'fern', name: 'Fern', clock: '2026-12-14T08:00:00Z', timezone: 'Europe/Vienna' },
    actor: { id: 'jo' },
    roster: [
      { id: 'casey', name: 'Casey Reed' },
      { id: 'jo', name: 'Jo Chen' },
    ],
  };
  const calls = [];
  let seal = 'stable',
    disconnect = false;
  t.mock.method(globalThis, 'fetch', async (path) => {
    const params = new URL(path).searchParams;
    calls.push(params);
    if (params.has('check')) {
      if (disconnect) bind({ actor: 'casey' });
      return Response.json({ seal });
    }
    const scoped = params.has('account'),
      next = !scoped && !params.has('after');
    return Response.json({
      ...pages,
      seal,
      records: next ? filler : account,
      next: next ? 'page-two' : null,
    });
  });
  const question = async (search, object = 'answer', project = '') =>
    (
      await combinedRead(
        { brain: root, object, search, project, today: '2026-12-14' },
        { content: [{ type: 'text', text: 'Folder-only memo' }] },
      )
    ).content
      .map((x) => x.text)
      .join('\n');
  const cases = [
    ['What happened with Nolan and what remains open?', 'Reached Nolan.'],
    ['Did anyone reach Nolan, and who’s calling him back?', 'Reached Nolan.'],
    ['Did Casey call Nolan?', 'Reached Nolan.'],
    ['What happened while I was away this week?', '72 entries'],
    ['Which campaigns finished?', '72 entries'],
    ['How did Harbor perform?', '72 entries'],
    ['What broke?', 'November audience refresh'],
    ['What failed?', 'November audience refresh'],
    ['Do we have any contradictions?', 'Clay 62'],
    ['Are any scores in conflict?', 'Clay 62'],
    ['What remains open?', 'feedback-first'],
    ['What needs my attention?', 'feedback-first'],
    ['Show the next calls', 'Europe/Vienna'],
    ['Which workflows are scheduled?', 'Next enrichment'],
  ];
  for (const [q, expected] of cases)
    await t.test(q, async () => {
      const text = await question(q);
      assert.ok(text.slice(0, 2000).includes(expected), 'missing ' + expected + ' near the start');
      assert.doesNotMatch(text, /No longer current/);
    });
  await t.test('a question about a linked person surfaces the conversation before unrelated open cases', async () => {
    const n = account.length;
    try {
      for (let i = 0; i < 30; i++) {
        account.push(record('case-' + i, 'case', {
          title: 'Billing check',
          state: 'open',
          reason: 'Confirm the invoice with the billing contact.',
        }));
      }
      const answer = await question('What happened with Nolan and what remains open?');
      assert.match(answer.slice(0, 2000), /Reached Nolan\. Please call back\./);
      assert.match(answer.slice(0, 2000), /feedback-first/);
      assert.match(answer, /case-29/);
    } finally {
      account.length = n;
    }
  });
  await t.test(
    'a no-notes brief includes the actor, separate owners, evidence, and exact words',
    async () => {
      const text = await question('Nolan Moss', 'brief');
      for (const fact of [
        'deal owner Jo Chen',
        'owner Casey Reed',
        'Reached Nolan. Please call back.',
        'Three introductions sent.',
        'feedback-first',
        'crm-task',
        'Europe/Vienna',
        '2026-12-14T07:52:00Z',
      ])
        assert.ok(text.includes(fact), fact);
      assert.doesNotMatch(text, /No longer current|Account 123/);
    },
  );
  await t.test(
    'bounded replies can be continued, recheck access and allow direct record lookup',
    async () => {
      const q = 'What failed?';
      const first = await question(q);
      assert.ok(first.length < 37000);
      const next = first.match(/activity page \d+-[a-f0-9]+/)?.[0];
      assert.ok(next, 'missing continuation');
      const second = await question(q + ' ' + next);
      assert.ok(second.includes('Account ') && !second.includes('November audience refresh'));
      const direct = await question('Show team activity for record account-4000');
      assert.match(direct, /Account 4000/);
      assert.doesNotMatch(direct, /Reached Nolan/);
      seal = 'updated';
      const changed = await question(q + ' ' + next);
      assert.match(changed, /Coverage is incomplete/);
      assert.doesNotMatch(changed, /Account \d/);
    },
  );
  await t.test(
    'unrelated questions stay local, and unrecognized phrasing shows the shared search option',
    async () => {
      const n = calls.length;
      const text = await question('What should I cook for dinner?');
      assert.doesNotMatch(text, /live evidence/);
      assert.match(text, /Folder-only memo/);
      assert.match(text, /team activity/i);
      assert.equal(calls.length, n);
    },
  );
  await t.test('a single oversized source is bounded and readable to the end', async () => {
    account.push(record('long-source', 'evidence', { text: 'report '.repeat(6500) + 'last finding' }));
    try {
      const q = 'Show team activity for record long-source';
      const first = await question(q);
      assert.ok(first.length < 36000);
      const next = first.match(/activity page \d+-[a-f0-9]+/)?.[0];
      assert.ok(next);
      assert.match(await question(q + ' ' + next), /last finding/);
    } finally {
      account.pop();
    }
  });
  await t.test('the local ledger retains older reviews and requires current access to every reference', async () => {
    const reviews = join(home, 'reviews.sqlite');
    const db = openDatabase(reviews);
    try {
      db.exec('CREATE TABLE reviews(id TEXT, revision INTEGER, at TEXT, body TEXT, PRIMARY KEY(id,revision))');
      const add = db.prepare('INSERT INTO reviews VALUES(?,?,?,?)');
      const body = { target: 'northwind', company: 'fern', author: 'jo', references: ['intro'] };
      for (let revision = 1; revision <= 201; revision++) {
        const note = 'Private revision ' + revision;
        add.run('desk:fern:northwind', revision, '2026-12-14', JSON.stringify({ ...body, note }));
      }
      const refused = [{ references: ['revoked'] }, { author: 'casey' }, { company: 'east' }];
      for (const [index, change] of refused.entries())
        add.run('desk:fern:northwind', 202 + index, '2026-12-15', JSON.stringify({ ...body, ...change }));
    } finally { db.close(); }
    chmodSync(reviews, 0o600);
    bind({ reviews, reviewOwner: 'jo' });
    const data = await dashboardActivity(root);
    assert.equal(data.privateReviews.length, 201);
    assert.equal(data.privateReviews.at(-1).note, 'Private revision 1');
    assert.doesNotMatch(await question('What happened with Nolan?'), /Private revision/);
    for (const reviewOwner of ['casey', undefined]) {
      bind({ reviews, reviewOwner });
      assert.deepEqual((await dashboardActivity(root)).privateReviews, []);
    }
    bind();
  });
  await t.test('malformed project lists cannot grant a partial name match', async () => {
    const p = { slug: 'launch', title: 'Launch', path: join(home, 'launch'), contexts: ['company'] };
    mkdirSync(p.path);
    writePointer(p.path, { brain: root, company: 'Fern', ...p });
    writeProjects(root, [p]);
    const ask = () => question('What happened with Nolan?', 'answer', p.slug);
    bind({ links: [{ ...b.links[0], projects: ['launch'] }] });
    assert.match(await ask(), /Reached Nolan/);
    const n = calls.length;
    bind({ links: [{ ...b.links[0], projects: 'launch-private' }] });
    const text = await ask();
    assert.match(text, /Coverage is incomplete/);
    assert.equal(calls.length, n);
    bind();
  });
  await t.test('memory filters explain the local scope and never send a search to the service', async () => {
    const n = calls.length;
    const result = await combinedRead(
      { brain: root, object: 'answer', search: 'What broke?', filters: { kind: 'note' } },
      { content: [{ type: 'text', text: 'Folder-only memo' }] },
    );
    assert.match(result.content.map(x => x.text).join('\n'), /without filters/);
    assert.equal(calls.length, n);
  });
  await t.test('switching identities during a checked read clears the pending reply', async () => {
    disconnect = true;
    const text = await question('What happened with Nolan?');
    assert.doesNotMatch(text, /Reached Nolan/);
    assert.match(text, /Coverage is incomplete/);
  });
  for (const params of calls)
    for (const key of params.keys())
      assert.ok(['account', 'entity', 'from', 'until', 'check', 'after', 'desk'].includes(key));
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true }))
    if (f.isFile()) {
      const bytes = readFileSync(join(f.parentPath, f.name));
      for (const needle of ['Reached Nolan.', 'Clay 62', 'device-test'])
        assert.ok(!bytes.includes(needle), f.name);
    }
});
