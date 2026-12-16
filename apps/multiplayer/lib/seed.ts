import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { samplePublication } from './policy';
export const BASE_TIME = '2026-12-14T08:00:00.000Z';
export async function seed(
  reset = false,
  sample?: { id: string; engineer: string; rep: string; entity: string; person: string },
) {
  const port = process.env.DEMO_MODE === '1' ? '56530' : '56528';
  if (
    (sample && port !== '56528') ||
    process.env.DEMO_ADMIN_DATABASE_URL !== `postgresql://demo_owner@127.0.0.1:${port}/brain_m1`
  )
    throw Error('Wrong sandbox');
  const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
  await db.connect();
  try {
    await db.query('BEGIN');
    if (
      reset &&
      (sample ||
        process.env.DEMO_MODE !== '1' ||
        (await db.query("SELECT 1 FROM brain.companies WHERE id NOT IN ('relay','verdant')"))
          .rowCount)
    )
      throw Error('Reset is available only in the two-company component harness');
    if (reset)
      await db.query(
        'TRUNCATE brain.records,brain.versions,brain.commands,brain.changes,brain.deliveries,brain.outbox CASCADE',
      );
    const east = sample?.id.startsWith('east-');
    for (const [id, name] of sample
      ? [
          ['worker', 'Company worker'],
          [sample.engineer, 'Jo Chen'],
          [sample.rep, 'Casey Reed'],
        ]
      : [
          ['jo', 'Jo Chen'],
          ['alex', 'Alex Rivera'],
          ['riley', 'Riley Park'],
          ['worker', 'Company worker'],
        ])
      await db.query('INSERT INTO brain.identities VALUES($1,$2) ON CONFLICT DO NOTHING', [
        id,
        name,
      ]);
    for (const [id, name] of sample
      ? [[sample.id, east ? 'East Works' : 'Fern & Co']]
      : [
          ['relay', 'Relay Labs'],
          ['verdant', 'Verdant Works'],
        ]) {
      const numeric = !!sample || id === 'relay';
      const engineer = sample?.engineer ?? 'jo';
      const owner = sample?.rep ?? (numeric ? 'alex' : 'riley');
      const settings = {
        epoch: randomUUID(),
        cutover: BASE_TIME,
        activePublication: null,
        paused: false,
        dutyOwner: owner,
        fallbackOwner: engineer,
        outcomeWriters: [owner],
        deskWriters: [owner, engineer],
        grants: ['crm.read', 'submissions.read', 'enrichment.read', 'campaigns.read'],
        adapter: 'fixture-score',
        fault: null,
      };
      await db.query(
        `INSERT INTO brain.companies VALUES($1,$2,$6,$3,$4) ON CONFLICT(id) DO UPDATE SET clock=CASE WHEN $5 THEN excluded.clock ELSE brain.companies.clock END,settings=CASE WHEN $5 THEN excluded.settings ELSE brain.companies.settings END`,
        [id, name, BASE_TIME, settings, reset, east ? 'America/New_York' : 'Europe/Vienna'],
      );
      for (const [u, role] of [
        [engineer, 'engineer'],
        [owner, 'rep'],
        ['worker', 'worker'],
      ])
        await db.query(
          'INSERT INTO brain.memberships(company_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT(company_id,user_id) DO NOTHING',
          [id, u, role],
        );
      const put = async (
        rid: string,
        kind: string,
        data: any,
        account: string | null = null,
        visibility = 'shared',
        key: string | null = null,
      ) => {
        const inserted = await db.query(
          'INSERT INTO brain.records(company_id,id,kind,account_id,visibility,data,business_key) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id',
          [id, rid, kind, account, visibility, data, key],
        );
        if (inserted.rowCount) {
          await db.query(
            "INSERT INTO brain.versions(company_id,record_id,revision,actor,data) VALUES($1,$2,1,'fixture',$3)",
            [id, rid, data],
          );
          await db.query('INSERT INTO brain.changes(company_id,record_id) VALUES($1,$2)', [
            id,
            rid,
          ]);
        }
      };
      const accounts = numeric
        ? [
            [
              'northwind',
              'Northwind Studio',
              sample ? 'Nolan Moss' : 'Sam Taylor',
              sample ? 'nolan@northwind.example' : 'sam@northwind.example',
              85,
              'Waitlisted',
            ],
            ['orchard', 'Orchard Systems', 'Maya Singh', 'maya@orchard.example', null, 'Discovery'],
            ['fieldnote', 'Fieldnote', 'Robin Cole', 'robin@fieldnote.example', 72, 'Nurture'],
          ]
        : [
            [
              'atlas',
              'Atlas Robotics',
              'Jordan Lee',
              'jordan@atlas.example',
              'priority',
              'Evaluation',
            ],
          ];
      for (const [aid, name, person, email, score, stage] of accounts) {
        const account = String(aid);
        await put(account, 'account', {
          name,
          ...(sample && aid === 'northwind'
            ? { entityId: sample.entity, people: [sample.person] }
            : {}),
          person,
          email,
          phone: null,
          industry: aid === 'northwind' ? 'Design & creative services' : 'B2B technology',
          employees: aid === 'northwind' ? 48 : 120,
          owner: aid === 'orchard' ? null : owner,
          dealOwner: engineer,
          dealId: `crm-deal-${aid}`,
          stage,
          offer: 'community',
          source: `crm-company-${aid}`,
          evidence: [`crm-${aid}`],
          values: east
            ? { segment: aid === 'northwind' ? 'priority' : 'standard' }
            : numeric
              ? { fit_score: score }
              : { segment: score },
          observedAt: '2026-12-14T07:00:00.000Z',
          identity: 'verified',
          cycle: 'cycle-1',
          lastInteraction: '2026-12-11T13:00:00.000Z',
        });
        await put(
          `crm-${aid}`,
          'evidence',
          {
            title: `CRM snapshot · ${name}`,
            text: `${person}; deal stage ${stage}. Deal owner Jo Chen. ${aid === 'orchard' ? 'Contact owner unassigned.' : `Task owner ${sample ? 'Casey Reed' : owner === 'alex' ? 'Alex Rivera' : 'Riley Park'}.`} Phone unavailable.`,
            source: 'Read-only CRM fixture',
            coverage: 'source-crm',
            sourceId: `crm-company-${aid}`,
            observedAt: '2026-12-14T07:54:00.000Z',
            occurredAt: '2026-12-11T13:00:00.000Z',
            verification: 'verified fixture',
            revision: 3,
          },
          account,
        );
      }
      const main = numeric ? 'northwind' : 'atlas';
      await put(
        'call-first',
        'work',
        {
          title: 'Call Sam about the introductions'.replace(
            'Sam',
            sample ? 'Nolan' : numeric ? 'Sam' : 'Jordan',
          ),
          kind: 'contact',
          feedbackWork: 'feedback-first',
          status: 'open',
          owner,
          fallback: engineer,
          dueAt: '2026-12-14T07:30:00.000Z',
          reason: 'Three introductions were sent. The feedback call is still owed.',
          source: 'crm-task-41',
          crmStatus: 'open',
          evidence: ['introductions', 'crm-' + main],
        },
        main,
        'shared',
        `${main}:contact:cycle-1`,
      );
      await put(
        'feedback-first',
        'work',
        {
          title: 'Collect feedback on the three introductions',
          kind: 'feedback',
          status: 'open',
          owner,
          fallback: engineer,
          dueAt: '2026-12-18T09:00:00.000Z',
          reason: 'Sent does not mean accepted. Ask which introductions were useful.',
          evidence: ['introductions'],
        },
        main,
        'shared',
        `${main}:feedback:cycle-1`,
      );
      await put(
        'crm-task',
        'work',
        {
          title: 'Verify CRM task completion',
          kind: 'crm-confirmation',
          status: 'open',
          owner,
          fallback: engineer,
          dueAt: '2026-12-18T12:00:00.000Z',
          reason: 'CRM still reports an open task. A reported conversation does not close it.',
          crmStatus: 'open',
          source: 'crm-task-41',
        },
        main,
      );
      await put(
        'introductions',
        'evidence',
        {
          title: 'Three introductions sent',
          text: 'Three distinct introductions sent to Acorn, Lattice and Coast. Recipient replies and acceptance are unknown.',
          source: 'Sent mail fixture',
          sourceId: 'introductions.r3',
          occurredAt: '2026-12-10T12:30:00.000Z',
          observedAt: '2026-12-14T07:54:00.000Z',
          verification: 'verified fixture',
          recipients: ['Acorn', 'Lattice', 'Coast'],
        },
        main,
      );
      await put(
        'pilot-note',
        'evidence',
        {
          title: 'Pilot conversation',
          text: 'We want to try this with two teams.',
          source: 'Rep note fixture',
          sourceId: 'pilot-note.r1',
          occurredAt: '2026-12-11T13:00:00.000Z',
          observedAt: '2026-12-11T13:00:00.000Z',
          verification: 'reported',
          author: owner,
        },
        main,
      );
      await put(
        'team-count',
        'claim',
        {
          text: 'We want to try this with two teams.',
          state: 'current',
          author: owner,
          source: 'pilot-note',
          scope: 'account',
          occurredAt: '2026-12-11T13:00:00.000Z',
        },
        main,
      );
      await put(
        'private-margin',
        'evidence',
        {
          title: 'Private commercial note',
          text: 'Private synthetic margin: 37%.',
          source: 'Jo private note',
          verification: 'reported',
        },
        main,
        'user:' + engineer,
      );
      await put(
        'history-signup',
        'submission',
        {
          submissionId: 'signup-1',
          sourceRevision: 1,
          formVersion: 'form-v1',
          offer: 'community',
          answers: { teams: 2, request: 'Please introduce us to three operators.', budget: '12000' },
          occurredAt: '2026-11-28T10:00:00.000Z',
          mode: 'history',
          eligible: false,
          source: 'form-fixture',
        },
        main,
        'shared',
        'signup-1:r1',
      );
      await put('source-history', 'coverage', {
        title: 'Form history',
        state: 'importing',
        cursor: 1,
        checkedFrom: '2026-11-01T00:00:00.000Z',
        checkedTo: '2026-11-28T10:00:00.000Z',
        lastSuccess: '2026-12-14T07:54:00.000Z',
        lastAttempt: BASE_TIME,
        gap: 'Page 2 interrupted. Older answers remain available.',
        missing: ['Page 2'],
        owner: engineer,
        nextCheck: '2026-12-14T08:15:00.000Z',
      });
      await put('source-crm', 'coverage', {
        title: 'CRM',
        state: 'checked',
        lastSuccess: '2026-12-14T07:54:00.000Z',
        lastAttempt: '2026-12-14T07:54:00.000Z',
        gap: null,
        owner: engineer,
        nextCheck: '2026-12-14T08:15:00.000Z',
      });
      await put('source-mail', 'coverage', {
        title: 'Mail',
        state: 'failed',
        lastSuccess: '2026-12-13T16:00:00.000Z',
        lastAttempt: '2026-12-14T07:55:00.000Z',
        gap: 'Synthetic provider timeout. Reply coverage is incomplete.',
        owner: engineer,
        nextCheck: '2026-12-14T08:15:00.000Z',
      });
      await put('review-today', 'review', {
        title: 'Weekday review',
        expectedAt: '2026-12-14T07:00:00.000Z',
        deadline: '2026-12-14T07:15:00.000Z',
        state: 'missing',
        owner: engineer,
        reason: 'Optional Codex summary has not arrived. Your factual day is available.',
      });
      await put('calendar-checkin', 'calendar', {
        title: 'Team check-in',
        startsAt: '2026-12-14T08:30:00.000Z',
        endsAt: '2026-12-14T09:00:00.000Z',
        host: engineer,
        prep: 'Not required',
        kind: 'internal',
      });
      await put('calendar-focus', 'calendar', {
        title: 'Focus time',
        startsAt: '2026-12-14T10:00:00.000Z',
        endsAt: '2026-12-14T11:00:00.000Z',
        host: owner,
        prep: 'Protected time',
        kind: 'private',
        details: 'Private details hidden',
      });
      await put(
        'calendar-call',
        'calendar',
        {
          title: 'Calling block',
          startsAt: '2026-12-14T12:30:00.000Z',
          endsAt: '2026-12-14T13:30:00.000Z',
          host: owner,
          prep: 'Account context ready',
          kind: 'work',
        },
        main,
      );
      await put('calendar-renewal', 'calendar', {
        title: 'Renewal planning',
        startsAt: '2026-12-14T15:00:00.000Z',
        endsAt: '2026-12-14T15:30:00.000Z',
        host: engineer,
        prep: 'Internal review',
        kind: 'internal',
      });
      await put(
        'campaign-1',
        'campaign',
        {
          name: 'Operator introductions',
          offer: 'operators',
          active: true,
          source: 'Local sequencer fixture',
          audienceSource: 'Workbook: operators / row 14',
          transfer: 'Verified import receipt transfer-14',
          status: 'Active',
          counts: { finished: 14, failed: 3, excluded: 2, stopped: 1 },
          nextSend: 'Unknown',
          providerStop: 'Not requested; read-only adapter',
        },
        main,
      );
      const publication = structuredClone(samplePublication) as any;
      if (id === 'verdant' || east)
        publication.policy.qualification = {
          kind: 'category',
          field: 'segment',
          acceptedValues: ['priority'],
          maxAgeHours: 168,
        };
      await put('draft', 'draft', { spec: publication, state: 'draft' }, null, 'engineer');
      await put('connection', 'connection', {
        provider: 'Synthetic form + read-only CRM',
        identity: `${name} fixture account`,
        capabilities: settings.grants,
        mode: 'read-only',
        webhook: `form-${id}`,
        watermark: BASE_TIME,
        externalWrites: false,
      });
    }
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    await db.end();
  }
}
