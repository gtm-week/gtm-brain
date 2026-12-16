import { z } from 'zod';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  transaction,
  get,
  list,
  put,
  update,
  company,
  hash,
  canonical,
  HttpError,
  uid,
  type Tx,
  type RecordRow,
} from './db';
const eventSchema = z
  .object({
    eventId: z.string().min(1).max(100),
    submissionId: z.string().min(1).max(100),
    sourceRevision: z.number().int().positive(),
    formVersion: z.string(),
    offer: z.string(),
    occurredAt: z.iso.datetime(),
    accountId: z.string().optional(),
    identity: z.enum(['verified', 'ambiguous']).default('ambiguous'),
    answers: z.record(z.string(), z.unknown()),
    values: z.record(z.string(), z.unknown()).optional(),
    observedAt: z.iso.datetime().optional(),
  })
  .strict();
export type Signup = z.infer<typeof eventSchema>;
export async function signupRevisions(tx: Tx, submissionId: string): Promise<RecordRow[]> {
  return (
    await tx.query(
      `SELECT * FROM brain.records WHERE company_id=current_setting('brain.company')
     AND kind='submission' AND data->>'submissionId'=$1
     ORDER BY (data->>'sourceRevision')::bigint DESC`,
      [submissionId],
    )
  ).rows;
}

export async function lockSignup(tx: Tx, cid: string, submissionId: string) {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    `${cid}:intake:${submissionId}`,
  ]);
}
export function signature(body: string, timestamp: string, connection: string) {
  return createHmac('sha256', process.env.DEMO_WEBHOOK_SECRET!)
    .update(`${timestamp}.${connection}.${body}`)
    .digest('hex');
}
export function verifySignature(
  body: string,
  timestamp: string | null,
  sig: string | null,
  connection: string,
) {
  if (
    !timestamp ||
    !sig ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(Date.now() - Number(timestamp)) > 300000
  )
    throw new HttpError(401, 'Invalid delivery authentication');
  const expected = Buffer.from(signature(body, timestamp, connection));
  const actual = Buffer.from(sig);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new HttpError(401, 'Invalid delivery authentication');
}
export async function intake(connection: string, body: string) {
  if (!/^form-[a-z][a-z0-9-]{0,62}$/.test(connection))
    throw new HttpError(404, 'Connection unavailable');
  const parsed = eventSchema.safeParse(JSON.parse(body));
  if (!parsed.success) throw new HttpError(422, 'Invalid signup envelope');
  const event = parsed.data,
    cid = connection.slice(5);
  return transaction(cid, 'worker', async (tx) => {
    await lockSignup(tx, cid, event.submissionId);
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `${cid}:delivery:${event.eventId}`,
    ]);
    const digest = hash(canonical(event));
    const old = (
      await tx.query(
        'SELECT * FROM brain.deliveries WHERE company_id=$1 AND connection_id=$2 AND event_id=$3',
        [cid, connection, event.eventId],
      )
    ).rows[0];
    if (old) {
      if (old.digest !== digest)
        throw new HttpError(409, 'Delivery changed; reconciliation required');
      return { ...old.receipt, duplicate: true };
    }
    await tx.query('SELECT id FROM brain.companies WHERE id=$1 FOR SHARE', [cid]);
    const c = await company(tx),
      settings = c.settings;
    if ((await get(tx, 'connection')).data.webhook !== connection)
      throw new HttpError(404, 'Connection unavailable');
    const previous = await signupRevisions(tx, event.submissionId);
    const sameRevision = previous.find((r) => r.data.sourceRevision === event.sourceRevision);
    const businessPayload = ({ eventId, ...rest }: any) => rest;
    if (
      sameRevision &&
      canonical(businessPayload(sameRevision.data.original ?? sameRevision.data)) !==
        canonical(businessPayload(event))
    )
      throw new HttpError(409, 'Source revision changed; reconciliation required');
    // A redelivery cannot become a new live trigger after a clock change,
    // a publication or a pause. The original classification stays on file.
    const now = new Date(c.clock).getTime();
    const occurred = Date.parse(event.occurredAt);
    const mode =
      sameRevision?.data.mode ??
      (occurred < Date.parse(settings.cutover)
        ? 'history'
        : occurred <= now
          ? 'live'
          : 'quarantined');
    const eligible = mode === 'live';
    const latestLive = previous.find((r) => r.data.mode === 'live');
    const firstLive = eligible && !latestLive;
    let account: string | null = null;
    if (event.identity === 'verified' && event.accountId) {
      // Different genuine submissions for one account can arrive together.
      // Serialize their projection update without rejecting a valid delivery.
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `${cid}:intake-account:${event.accountId}`,
      ]);
      const a = await get(tx, event.accountId);
      if (a.kind !== 'account') throw new HttpError(422, 'Invalid account reference');
      if (a.data.identity === 'verified') account = a.id;
    }
    const submission =
      sameRevision ??
      (await put(tx, {
        id: uid('submission'),
        kind: 'submission',
        account,
        key: `${event.submissionId}:r${event.sourceRevision}`,
        data: {
          ...event,
          original: event,
          eligible,
          mode,
          source: connection,
          receivedAt: new Date().toISOString(),
          sourceDelayMs: Date.now() - Date.parse(event.occurredAt),
        },
      }));
    // Source revisions only order one submission. Use observation time
    // across different submissions, including late arrivals after cutover.
    const newer =
      eligible && (!latestLive || latestLive.data.sourceRevision < event.sourceRevision);
    const observedAt = event.observedAt ?? event.occurredAt;
    if (account && newer && event.values && Date.parse(observedAt) <= now) {
      const a = await get(tx, account);
      if (!a.data.observedAt || Date.parse(observedAt) >= Date.parse(a.data.observedAt))
        await update(tx, a, {
          values: event.values,
          observedAt,
          latestSubmission: submission.id,
        });
    }
    let runId: string | null = null;
    if (eligible && latestLive)
      runId =
        (
          await tx.query(
            "SELECT id FROM brain.records WHERE company_id=$1 AND kind='run' AND business_key=$2",
            [cid, `inbound:${event.submissionId}`],
          )
        ).rows[0]?.id ?? null;
    if (firstLive && settings.activePublication && !settings.paused) {
      const pub = await get(tx, settings.activePublication);
      runId = uid('run');
      await put(tx, {
        id: runId,
        kind: 'run',
        account,
        key: `inbound:${event.submissionId}`,
        data: {
          state: 'queued',
          submission: submission.id,
          publication: pub.id,
          digest: pub.data.digest,
          epoch: settings.epoch,
          evaluatedAt: new Date(c.clock).toISOString(),
          receiptAt: new Date().toISOString(),
          generation: 0,
          attempts: 0,
          step: 'Durable intake saved',
        },
      });
      await tx.query('INSERT INTO brain.outbox(company_id,run_id) VALUES($1,$2)', [cid, runId]);
    }
    if (newer && account) {
      const matching = (await list(tx, 'campaign')).filter(
        (r) => r.account_id === account && r.data.offer === event.offer && r.data.active,
      );
      if (matching.length)
        await stopReview(
          tx,
          account,
          event.offer,
          settings.dutyOwner,
          settings.fallbackOwner,
          new Date(c.clock).toISOString(),
          submission.id,
          matching.map((r) => r.id),
        );
    }
    if (firstLive)
      await ensureWork(tx, account, `triage:${event.submissionId}`, {
        kind: 'intake',
        title: 'Review new signup',
        reason: runId
          ? 'Verified signup received. Routing is in progress.'
          : settings.paused
            ? 'Routine paused: human triage required.'
            : 'No published routine: human triage required.',
        owner: account
          ? ((await get(tx, account)).data.owner ?? settings.dutyOwner)
          : settings.dutyOwner,
        fallback: settings.fallbackOwner,
        dueAt: new Date(new Date(c.clock).getTime() + 900000).toISOString(),
        evidence: [submission.id],
        parentRun: runId,
      });
    if (mode === 'quarantined' && !sameRevision)
      await ensureWork(tx, account, `timing:${event.submissionId}`, {
        kind: 'review',
        title: 'Review signup timing',
        reason: 'Future occurrence is quarantined.',
        owner: settings.dutyOwner,
        fallback: settings.fallbackOwner,
        dueAt: new Date(c.clock).toISOString(),
        evidence: [submission.id],
      });
    const receipt = {
      receiptId: uid('receipt'),
      submissionId: submission.id,
      runId,
      mode,
      duplicate: !!sameRevision,
    };
    await tx.query(
      'INSERT INTO brain.deliveries(company_id,connection_id,event_id,digest,receipt) VALUES($1,$2,$3,$4,$5)',
      [cid, connection, event.eventId, digest, receipt],
    );
    return receipt;
  });
}
export async function workByKey(tx: Tx, key: string): Promise<RecordRow | undefined> {
  return (
    await tx.query(
      `SELECT * FROM brain.records WHERE company_id=current_setting('brain.company')
     AND kind='work' AND business_key=$1 FOR UPDATE`,
      [key],
    )
  ).rows[0];
}

// Route only to a currently staffed desk. Never change the CRM account owner.
export async function roster(tx: Tx): Promise<Set<string>> {
  const members = await tx.query(
    `SELECT user_id FROM brain.memberships WHERE company_id=current_setting('brain.company')
     AND active AND role IN ('rep','engineer')`,
  );
  return new Set(members.rows.map((row) => row.user_id));
}

export async function retainAssignment(
  tx: Tx,
  work: RecordRow,
  team: Set<string>,
  duty: string,
  fallback: string,
) {
  if (team.has(work.data.owner) || !['open', 'waiting'].includes(work.data.status)) return work;
  const owner = [duty, work.data.fallback, fallback].find((id) => team.has(id));
  if (!owner) throw new HttpError(503, 'No active duty owner or fallback');
  return update(tx, work, {
    owner,
    reassignedFrom: work.data.owner,
    assignmentReason: 'Previous owner is unavailable. Check this assignment.',
    urgent: true,
  });
}

export async function ensureWork(tx: Tx, account: string | null, key: string, data: any) {
  // Two runs may converge before either can see the other's new row.
  await tx.query(
    "SELECT pg_advisory_xact_lock(hashtextextended(current_setting('brain.company') || ':work:' || $1,0))",
    [key],
  );
  const old = await workByKey(tx, key);
  const team = await roster(tx);
  if (old) return retainAssignment(tx, old, team, data.owner, data.fallback);
  const owner = [data.owner, data.fallback].find((id) => team.has(id));
  if (!owner) throw new HttpError(503, 'No active owner or fallback');
  return put(tx, {
    id: uid('work'),
    kind: 'work',
    account,
    key,
    data: { status: 'open', ...data, owner },
  });
}

export function stopReview(
  tx: Tx,
  account: string,
  offer: string,
  owner: string,
  fallback: string,
  dueAt: string,
  submission: string,
  campaigns: string[],
) {
  return ensureWork(tx, account, `stop:${account}:${offer}`, {
    kind: 'stop-review',
    title: 'Review active pitch for the same offer',
    reason: 'Local cold sends blocked. Provider stop is unverified; read-only adapter.',
    owner,
    fallback,
    dueAt,
    urgent: true,
    evidence: [submission, ...campaigns],
    localBlock: true,
  });
}
