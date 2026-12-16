import { z } from 'zod';
import { canonical, company, get, hash, HttpError, put, type Tx } from './db';
import { brief } from '../operations/model.mjs';
const key = z.string().regex(/^[a-z0-9-]{1,60}$/);
const event = z
  .object({
    occurrence: key,
    sourceRevision: z.number().int().positive(),
    origin: z.enum(['inbound', 'outbound', 'direct']),
    host: key,
    account: key,
    start: z.iso.datetime(),
    status: z.enum(['confirmed', 'cancelled']),
  })
  .strict();
const slot = { occurrence: key, sourceRevision: z.number().int().positive() };
const capture = z.union([
  z.strictObject({
    ...slot,
    expected: z.number().int().positive(),
    segments: z
      .array(z.tuple([z.number().nonnegative(), z.string(), z.string().regex(/\S/)]))
      .min(1),
  }),
  z.strictObject({
    ...slot,
    issue: z.enum(['absent', 'partial', 'failed', 'multiple', 'unavailable']),
  }),
]);
const review = z
  .object({
    campaign: key,
    execution: key,
    phase: z.enum(['capacity', 'completion']),
    entries: z.array(
      z
        .object({
          id: key,
          state: z.enum(['finished', 'failed', 'excluded', 'stopped', 'pending']),
          reason: z.string().optional(),
          run: key.optional(),
          row: key.optional(),
        })
        .strict(),
    ),
    total: z.number().int().positive(),
    partial: z.boolean(),
  })
  .strict();
export async function archive(tx: Tx, id: string) {
  // Read permission, current occurrence and text in one statement. A new host
  // can see the new slot without inheriting an earlier call's transcript.
  const row = (
    await tx.query(
      `SELECT digest,segments FROM brain.call_archive WHERE record_id=$1 AND EXISTS (
         SELECT 1 FROM (
           SELECT data FROM brain.records WHERE id=$1 AND kind='appointment'
           UNION ALL SELECT data FROM brain.host_slots(current_setting('brain.company')) WHERE id=$1
         ) AS slot WHERE data->>'status'='confirmed' AND data->>'retention'='stored'
       )`,
      [id],
    )
  ).rows[0];
  if (!row || row.digest !== hash(canonical(row.segments)))
    throw new HttpError(404, 'Verified archive unavailable');
  return row;
}
export async function operate(tx: Tx, path: string, input: any) {
  const c = await company(tx);
  const invalid = () => new HttpError(422, 'Invalid source event');
  if (process.env.DEMO_MODE !== '1' && path !== 'operations/campaign')
    throw new HttpError(403, 'Adapter not enabled');
  const parsed = (
    path === 'operations/booking'
      ? event
      : path === 'operations/campaign'
        ? review
        : path === 'operations/capture'
          ? capture
          : z.strictObject(slot)
  ).safeParse(input);
  if (!parsed.success) throw invalid();
  const data = parsed.data;
  const id =
    'campaign' in data
      ? 'cycle:' + data.campaign + ':' + data.execution + ':' + data.phase
      : 'appointment:' + data.occurrence;
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [c.id + id]);
  const old = (await tx.query('SELECT * FROM brain.records WHERE id=$1 FOR UPDATE', [id])).rows[0];
  // The provider may page entries in a different order on redelivery.
  // Preserve the supplied order for display and compare by stable entry ID.
  const digest = hash(
    canonical(
      'campaign' in data
        ? {
            ...data,
            entries: [...data.entries].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
          }
        : data,
    ),
  );
  if ('campaign' in data) {
    const source = await get(tx, data.campaign);
    if (
      source.kind !== 'campaign' ||
      new Set(data.entries.map((x) => x.id)).size !== data.entries.length
    )
      throw invalid();
    const dependencies = new Set([source.id]);
    for (const entry of data.entries) {
      for (const [ref, kind] of [
        [entry.run, 'run'],
        [entry.row, 'evidence'],
      ] as const) {
        if (!ref) continue;
        const proof = await get(tx, ref);
        if (
          proof.kind !== kind ||
          proof.account_id !== source.account_id ||
          proof.data.campaign !== source.id
        )
          throw invalid();
        dependencies.add(ref);
      }
    }
    if (old?.data.digest === digest) return { body: { id, duplicate: true } };
    if (old && !old.data.partial) throw new HttpError(409, 'Execution already recorded');
    const counts = Object.fromEntries(
      ['finished', 'failed', 'excluded', 'stopped', 'pending'].map((s) => [
        s,
        data.entries.filter((e) => e.state === s).length,
      ]),
    );
    const partial =
      data.partial ||
      data.total !== data.entries.length ||
      (data.phase === 'completion' && counts.pending > 0);
    await put(
      tx,
      {
        id,
        kind: 'campaign-review',
        account: source.account_id,
        data: {
          ...data,
          digest,
          counts,
          partial,
          owner: c.settings.dutyOwner,
          evidence: [...dependencies],
          at: new Date(c.clock).toISOString(),
          dueAt: new Date(new Date(c.clock).getTime() + 86400000).toISOString(),
          enrollments: 0,
        },
      },
      old?.revision,
    );
    return { body: { id, partial, counts } };
  }
  if (path === 'operations/booking') {
    const data = event.parse(input);
    if (old && old.data.sourceRevision > data.sourceRevision)
      return { body: { id, obsolete: true } };
    if (old && old.data.sourceRevision === data.sourceRevision) {
      if (old.data.digest !== digest) throw new HttpError(409, 'Competing event revision');
      return { body: { id, duplicate: true } };
    }
    const account = await get(tx, data.account);
    const host = (
      await tx.query('SELECT brain.member_role($1,$2) role, brain.readable($1,$3,$2) allowed', [
        c.id,
        data.host,
        account.id,
      ])
    ).rows[0];
    if (
      account.kind !== 'account' ||
      (old && old.account_id !== account.id) ||
      (data.status === 'confirmed' && (!host.allowed || !['rep', 'engineer'].includes(host.role)))
    )
      throw invalid();
    const changed =
      old &&
      (old.data.host !== data.host ||
        old.data.start !== data.start ||
        old.data.status !== data.status);
    const retention = old?.data.retention ?? 'available';
    await put(
      tx,
      {
        id,
        kind: 'appointment',
        account: data.account,
        visibility: 'engineer',
        data: {
          ...data,
          digest,
          preparedAt: new Date(c.clock).toISOString(),
          evidence: [account.id],
          retention: changed && retention === 'stored' ? 'review' : retention,
          captureIssue: changed ? null : old?.data.captureIssue,
        },
      },
      old?.revision,
    );
    return { body: { id } };
  }
  if (!old || old.data.sourceRevision !== data.sourceRevision)
    throw new HttpError(409, 'Stale occurrence');
  if (path === 'operations/revoke') {
    await tx.query('DELETE FROM brain.call_archive WHERE record_id=$1', [id]);
    await put(
      tx,
      { id, kind: old.kind, data: { ...old.data, retention: 'revoked', captureIssue: null } },
      old.revision,
    );
    return { body: { id, revoked: true } };
  }
  const recording = capture.parse(input);
  if (old.data.retention === 'revoked' || old.data.status !== 'confirmed') throw invalid();
  if (old.data.retention === 'review')
    throw new HttpError(409, 'Recording belongs to an earlier booking. Review required.');
  if (
    old.data.captureIssue === 'multiple' &&
    !('issue' in recording && recording.issue === 'multiple')
  )
    throw new HttpError(409, 'Reconcile the recording across calls before importing it.');
  if ('issue' in recording) {
    if (old.data.retention === 'stored')
      throw new HttpError(409, 'Verified recording already stored.');
    if (old.data.captureIssue !== recording.issue)
      await put(
        tx,
        { id, kind: old.kind, data: { ...old.data, captureIssue: recording.issue } },
        old.revision,
      );
    return { body: { id, issue: recording.issue } };
  }
  if (
    recording.expected !== recording.segments.length ||
    recording.segments.some(([at], i) => i && at < recording.segments[i - 1][0])
  )
    throw invalid();
  const checksum = hash(canonical(recording.segments));
  await tx.query('INSERT INTO brain.call_archive VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [
    c.id,
    id,
    checksum,
    JSON.stringify(recording.segments),
  ]);
  if (old.data.retention !== 'stored')
    await put(
      tx,
      { id, kind: old.kind, data: { ...old.data, retention: 'stored', captureIssue: null } },
      old.revision,
    );
  if ((await archive(tx, id)).digest !== checksum)
    throw new HttpError(409, 'Different recording requires review');
  return { body: { id, checksum, turns: recording.expected } };
}
export function prepare(records: any[], actor: string) {
  return records
    .filter(
      (r) => r.kind === 'appointment' && r.data.status === 'confirmed' && r.data.host === actor,
    )
    .flatMap((r) => {
      const account = records.find((a) => a.kind === 'account' && a.id === r.account_id);
      if (!account) return [];
      const { origin, start, preparedAt, retention, sourceRevision, captureIssue } = r.data;
      return [
        brief({
          id: r.id,
          origin,
          start,
          preparedAt,
          retention,
          captureIssue,
          sourceRevision,
          title: account.data.name,
          stage: account.data.stage,
          dealOwner: account.data.dealOwner,
          source: account.id,
        }),
      ];
    });
}
