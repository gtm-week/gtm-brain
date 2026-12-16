import { z } from 'zod';
import { get, put, company, uid, hash, HttpError, type Actor, type Tx } from './db';
const id = z.string().min(1).max(200);
const wording = z
  .string()
  .max(4000)
  .refine((v) => !!v.trim());
const base = { target: id, revision: z.number().int().nonnegative() };
const command = z.discriminatedUnion('action', [
  z.strictObject({ ...base, action: z.literal('request'), buyer: wording, text: wording }),
  z.strictObject({ ...base, action: z.literal('assign'), owner: id }),
  z.strictObject({ ...base, action: z.literal('book'), start: z.iso.datetime(), proof: wording }),
  z.strictObject({ ...base, action: z.literal('prepare'), text: wording }),
  z.strictObject({ ...base, action: z.literal('missed'), text: wording }),
  z.strictObject({
    ...base,
    action: z.literal('notes'),
    text: wording,
    attendance: z.literal('attended'),
  }),
  z.strictObject({ ...base, action: z.literal('proposal'), text: wording }),
  z.strictObject({ ...base, action: z.literal('review') }),
  z.strictObject({ ...base, action: z.literal('outbound'), text: wording }),
  z.strictObject({
    ...base,
    action: z.literal('preference'),
    choice: z.enum(['reviewed', 'keep', 'snooze', 'clear']),
  }),
]);

// This is an internal sales record. These commands have no calendar, CRM,
// enrollment or sending effects. Authorize the source again even for a replay.
export async function authorizeDesk(tx: Tx, actor: Actor, input: unknown) {
  const result = command.safeParse(input);
  if (!result.success) throw new HttpError(422, 'Check the action, record and required fields.');
  const body = result.data,
    c = await company(tx);
  if (!['rep', 'engineer'].includes(actor.role) || !c.settings.deskWriters?.includes(actor.id))
    throw new HttpError(403, 'Preparation access required.');
  const source = await get(tx, body.target);
  if (body.action === 'preference') {
    if (
      ![
        'work',
        'case',
        'campaign-review',
        'signal',
        'review',
        'request',
        'preparation',
        'submission',
      ].includes(source.kind)
    )
      throw new HttpError(422, 'Choose a decision.');
    return;
  }
  if (!['account', 'submission', 'signal', 'request'].includes(source.kind))
    throw new HttpError(422, 'Choose a request, company or signal.');
  const account = source.kind === 'account' ? source : await get(tx, source.account_id || '');
  if (
    account.kind !== 'account' ||
    account.data.identity !== 'verified' ||
    (source.data.identity && source.data.identity !== 'verified')
  )
    throw new HttpError(422, 'Resolve the identity before preparing work.');
  if (source.kind === 'signal' && source.data.subjectAccount !== account.id)
    throw new HttpError(422, 'Verify which company the signal is about first.');
  if (source.kind === 'submission' && source.data.mode !== 'live')
    throw new HttpError(422, 'Historical and quarantined submissions are read-only.');
  if (body.action === 'request' && source.kind !== 'account')
    throw new HttpError(422, 'Choose a company.');
  if (body.action === 'assign' && actor.role !== 'engineer' && body.owner !== actor.id)
    throw new HttpError(403, 'Only an engineer can assign a teammate.');
  if (body.action === 'review' && actor.role !== 'engineer')
    throw new HttpError(403, 'Engineer review required.');
  if (body.action !== 'request' && actor.role !== 'engineer') {
    const current = (
      await tx.query("SELECT data->>'owner' AS owner FROM brain.records WHERE id=$1", [
        'prep-' + hash(source.id),
      ])
    ).rows[0];
    if (current?.owner && current.owner !== actor.id)
      throw new HttpError(403, 'Only the assigned teammate can edit this work.');
  }
}
export async function desk(tx: Tx, actor: Actor, input: unknown) {
  const body = command.parse(input),
    c = await company(tx),
    at = new Date(c.clock).toISOString();
  const source = await get(tx, body.target),
    account = source.kind === 'account' ? source.id : source.account_id!;
  const changed = () =>
    new HttpError(409, 'This record changed. Reload the current revision before saving.');
  if (body.action === 'preference') {
    if (source.revision !== body.revision) throw changed();
    const choice = body.choice;
    if (choice === 'snooze' && (source.data.urgent || source.data.dueAt <= at))
      throw new HttpError(422, 'Due or urgent work stays visible.');
    const id = 'pref-' + actor.id + '-' + source.id;
    await put(tx, {
      id,
      kind: 'preference',
      account,
      visibility: 'user:' + actor.id,
      data: {
        item: source.id,
        owner: actor.id,
        at,
        keep: choice === 'keep',
        reviewed: choice === 'reviewed',
        reviewRevision: source.revision,
        snoozeUntil: choice === 'snooze' ? new Date(Date.parse(at) + 3600000).toISOString() : null,
        evidence: [source.id],
      },
    });
    return { body: { id } };
  }
  if (body.action === 'request') {
    if (source.revision !== body.revision) throw changed();
    const id = uid('request');
    await put(tx, {
      id,
      account,
      kind: 'request',
      data: {
        buyer: body.buyer,
        title: body.buyer + ' · Inbound request',
        text: body.text,
        author: actor.id,
        occurredAt: at,
        source: 'Team entry',
        evidence: [source.id],
      },
    });
    return { body: { id } };
  }
  const id = 'prep-' + hash(source.id);
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [c.id + id]);
  const old = (await tx.query('SELECT * FROM brain.records WHERE id=$1 FOR UPDATE', [id])).rows[0];
  if ((old?.revision ?? 0) !== body.revision) throw changed();
  const handoff =
    source.kind === 'submission'
      ? (
          await tx.query(
            `SELECT w.id, w.data->>'owner' AS owner FROM brain.records r
      CROSS JOIN LATERAL jsonb_array_elements_text(r.data->'handoffs') WITH ORDINALITY AS h(id,ord)
      JOIN brain.records w ON w.id=h.id AND w.company_id=r.company_id
      WHERE r.kind='run' AND r.data->>'submission'=$1 AND w.kind='work'
      AND w.data->>'kind'<>'stop-review' ORDER BY h.ord LIMIT 1`,
            [source.id],
          )
        ).rows[0]
      : null;
  const d = old?.data || { owner: handoff?.owner };
  const engineer = actor.role === 'engineer';
  if (!engineer && d.owner && d.owner !== actor.id)
    throw new HttpError(403, 'Only the assigned teammate can edit this work.');
  const next = {
    ...d,
    owner: body.action === 'assign' ? body.owner : d.owner || actor.id,
    sourceId: source.id,
    at,
    author: actor.id,
    title:
      d.title || source.data.title || source.data.name || source.data.submissionId || 'Preparation',
    origin:
      source.kind === 'signal' ? 'outbound' : source.kind === 'account' ? 'direct' : 'inbound',
    evidence: [
      ...new Set([source.id, account, ...(d.evidence || []), ...(handoff ? [handoff.id] : [])]),
    ],
  };
  const member = (
    await tx.query(
      "SELECT brain.member_role($1,$2) role, brain.dependencies_readable($1,'preparation',$3,$2) allowed",
      [c.id, next.owner, next],
    )
  ).rows[0];
  if (
    !member.allowed ||
    !['rep', 'engineer'].includes(member.role) ||
    !c.settings.deskWriters.includes(next.owner)
  )
    throw new HttpError(422, 'Choose an authorized teammate who can read the evidence.');
  const requireStage = (ok: unknown) => {
    if (!ok) throw new HttpError(422, 'Complete the preceding step first.');
  };
  switch (body.action) {
    case 'assign':
      next.stage ??= 'Assigned';
      break;
    case 'book':
      requireStage(d.owner && !d.notes);
      if (d.attendance === 'missed' && Date.parse(body.start) <= Date.parse(d.start))
        throw new HttpError(422, 'Record the new confirmed time after the missed call.');
      next.start = body.start;
      next.proof = body.proof;
      next.stage = 'Scheduled';
      next.prep = null;
      delete next.attendance;
      break;
    case 'prepare':
      requireStage(d.start && !d.notes && !d.attendance);
      next.prep = body.text;
      next.stage = 'Prepared';
      break;
    case 'missed':
      requireStage(d.start && Date.parse(d.start) <= Date.parse(at) && !d.attendance && !d.notes);
      next.attendance = 'missed';
      next.stage = 'Missed call';
      break;
    case 'notes':
      requireStage(
        d.prep &&
          Date.parse(d.start) <= Date.parse(at) &&
          d.attendance !== 'missed' &&
          (!d.proposal || !d.attendance),
      );
      next.attendance = body.attendance;
      next.notes = body.text;
      next.notesBy = actor.id;
      next.notesAt = at;
      next.stage = 'Notes saved';
      // Older preparations can contain a proposal without a separate attendance report.
      if (d.proposal) {
        next.reviewedAt = null;
        next.reviewedBy = null;
        next.stage = 'Proposal draft';
      }
      break;
    case 'proposal':
      requireStage(d.notes && d.attendance === 'attended');
      next.proposal = body.text;
      next.reviewedAt = null;
      next.reviewedBy = null;
      next.stage = 'Proposal draft';
      break;
    case 'review':
      if (!engineer) throw new HttpError(403, 'Engineer review required.');
      requireStage(d.proposal && d.attendance === 'attended' && !d.reviewedAt);
      next.reviewedAt = at;
      next.reviewedBy = actor.id;
      next.stage = 'Reviewed internally';
      break;
    case 'outbound':
      requireStage(source.kind === 'signal' || source.kind === 'account');
      next.outbound = body.text;
      next.stage ??= 'Outbound draft';
      break;
  }
  next.events = [
    ...(d.events || []),
    {
      action: body.action,
      at,
      actor: actor.id,
      owner: next.owner,
      stage: next.stage,
      ...(body.action === 'missed' ? { text: body.text, start: d.start } : {}),
    },
  ];
  await put(tx, { id, kind: 'preparation', data: next, account }, old?.revision);
  return { body: { id } };
}
