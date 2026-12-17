import { createHash } from 'node:crypto';
import { cursor, decodeCursor } from './auth';
import { company, get, HttpError, type Actor, type Tx } from './db';

// The permission fingerprint scans the authorized set for each request.
// Amortize that cost across a bounded batch, including for undated accounts.
const pageSize = 1000;

// A page is bound to the viewer, scope and exact permitted revisions. Check the
// seal again after the last page, including for a single page delayed in transit.
export async function activity(tx: Tx, actor: Actor, url: URL) {
  const c = await company(tx);
  const scope = url.searchParams.get('account');
  if (scope !== null) {
    const a = await get(tx, scope);
    if (
      a.kind !== 'account' ||
      a.data.identity !== 'verified' ||
      (url.searchParams.has('entity') && a.data.entityId !== url.searchParams.get('entity'))
    )
      throw new HttpError(404, 'Account link unavailable');
  }
  const from = url.searchParams.get('from'),
    until = url.searchParams.get('until');
  if ([from, until].some((x) => x && !/^\d{4}-\d{2}-\d{2}$/.test(x)))
    throw new HttpError(422, 'Invalid dates');
  const filter = `(company_id = current_setting('brain.company') AND kind NOT IN ('health','preview','connection') AND
    (kind <> 'draft' OR $1='engineer') AND
    ($2::text IS NULL OR account_id=$2 OR (kind='account' AND id=$2) OR
      (kind='coverage' AND id IN (SELECT e.data->>'coverage' FROM brain.records e
        WHERE e.kind='evidence' AND e.account_id=$2 AND e.data ? 'coverage'))) AND
    (kind NOT IN ('outcome','activity','comment','submission') OR
      (coalesce(data->>'occurredAt',data->>'at',updated_at::text)::timestamptz AT TIME ZONE $3)::date
       <@ daterange($4::date,$5::date ,'[)')))`;
  const args = [actor.role, scope, c.timezone, from, until];
  const desk = url.searchParams.get('desk') === '1';
  const canPrepare = !!c.settings.deskWriters?.includes(actor.id);
  const appointments =
    desk && actor.role === 'rep'
      ? (
          await tx.query(
            `SELECT $1::text company_id,id,kind,account_id,data,(data->>'sourceRevision')::int revision
     FROM brain.host_slots($1) slot WHERE ($2::text IS NULL OR account_id=$2)
       AND NOT EXISTS (SELECT FROM brain.records r WHERE r.company_id=$1 AND r.id=slot.id)
     ORDER BY id`,
            [c.id, scope],
          )
        ).rows
      : [];
  const roster = (
    await tx.query(`SELECT i.id,i.name FROM brain.memberships m
    JOIN brain.identities i ON i.id=m.user_id WHERE m.active AND m.role <> 'worker' ORDER BY i.id`)
  ).rows;
  const after = url.searchParams.get('after');
  const previous = after && decodeCursor(after, actor.id, c.id);
  const offset = previous ? previous.seq : 0;
  const check = url.searchParams.has('check');
  // Evaluate row policies once per page. The seal, count and returned rows
  // must refer to the same database snapshot, including during a correction.
  const visible = await tx.query(
    `WITH visible AS MATERIALIZED (
       SELECT company_id,id,kind,account_id,revision,updated_at,data
       FROM brain.records WHERE ${filter}
     ), summary AS (
       SELECT md5(string_agg(jsonb_build_array(id,revision)::text,',' ORDER BY id)) fingerprint,
         count(*)::int AS count FROM visible
     ), batch AS (
       SELECT company_id,id,kind,account_id,revision,updated_at,
         data - ARRAY['epoch','runtimeId','leaseUntil','original'] AS data
       FROM visible ORDER BY id LIMIT $7 OFFSET $6
     )
     SELECT * FROM summary LEFT JOIN batch ON true ORDER BY id`,
    [...args, offset, check ? 0 : pageSize],
  );
  const { fingerprint, count } = visible.rows[0];
  const access = createHash('sha256')
    .update(
      JSON.stringify([
        args,
        url.searchParams.get('entity'),
        roster,
        c.clock,
        c.settings.activePublication,
        c.settings.paused,
        fingerprint,
        desk,
        canPrepare,
        appointments,
      ]),
    )
    .digest('hex');
  if (previous && previous.access !== access) throw new HttpError(409, 'Activity changed');
  const seal = cursor(actor.id, c.id, 0, access);
  if (check) return { seal };
  const records = count ? visible.rows.map(({ fingerprint, count, ...row }) => row) : [];
  const next = offset + records.length;
  if (desk) {
    const runs = records.filter((r) => r.kind === 'run');
    if (runs.length) {
      const history = (
        await tx.query(
          `SELECT record_id,revision,actor,created_at,
      data->>'step' step,data->>'state' state,data->>'attempts' attempts
      FROM brain.versions WHERE record_id=ANY($1::text[]) ORDER BY revision`,
          [runs.map((r) => r.id)],
        )
      ).rows;
      for (const r of runs) r.events = history.filter((e) => e.record_id === r.id);
    }
    if (next === count) records.push(...appointments);
  }
  return {
    version: 1,
    company: {
      id: c.id,
      name: c.name,
      timezone: c.timezone,
      clock: c.clock,
      published: c.settings.activePublication,
      paused: c.settings.paused,
    },
    actor,
    roster,
    records,
    canPrepare,
    seal,
    total: count + appointments.length,
    next: next < count ? cursor(actor.id, c.id, next, access) : null,
  };
}
