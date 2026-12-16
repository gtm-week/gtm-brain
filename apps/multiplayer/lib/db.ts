import pg from 'pg';
import { createHash, randomUUID } from 'node:crypto';
export type RecordRow = {
  company_id: string;
  id: string;
  kind: string;
  account_id: string | null;
  business_key: string | null;
  visibility: string;
  revision: number;
  data: any;
  updated_at: string;
};
export type Actor = { id: string; name: string; role: string };
export type Tx = pg.PoolClient;
const globals = globalThis as unknown as { brainPool?: pg.Pool };
export const pool = (globals.brainPool ||= new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 12,
}));
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const hash = (x: string) => createHash('sha256').update(x).digest('hex');
export const uid = (prefix: string) => `${prefix}-${randomUUID()}`;
export function canonical(value: any): string {
  return JSON.stringify(
    value && typeof value === 'object'
      ? Array.isArray(value)
        ? value.map((x) => JSON.parse(canonical(x)))
        : Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((k) => [k, JSON.parse(canonical(value[k]))]),
          )
      : value,
  );
}
export async function transaction<T>(
  company: string,
  actor: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN');
    await tx.query("SELECT set_config('brain.company',$1,true),set_config('brain.actor',$2,true)", [
      company,
      actor,
    ]);
    if (!(await tx.query('SELECT brain.member_role($1,$2) role', [company, actor])).rows[0].role)
      throw new HttpError(404, 'Workspace unavailable');
    const result = await fn(tx);
    await tx.query('COMMIT');
    return result;
  } catch (e) {
    await tx.query('ROLLBACK');
    throw e;
  } finally {
    tx.release();
  }
}
export async function get(tx: Tx, id: string): Promise<RecordRow> {
  const r = (
    await tx.query(
      "SELECT * FROM brain.records WHERE company_id=current_setting('brain.company') AND id=$1",
      [id],
    )
  ).rows[0];
  if (!r) throw new HttpError(404, 'Record unavailable');
  return r;
}
export async function list(tx: Tx, kind?: string): Promise<RecordRow[]> {
  return (
    await tx.query(
      "SELECT * FROM brain.records WHERE company_id=current_setting('brain.company') AND ($1::text IS NULL OR kind=$1) ORDER BY id",
      [kind ?? null],
    )
  ).rows;
}
export async function put(
  tx: Tx,
  record: {
    id: string;
    kind: string;
    data: any;
    account?: string | null;
    key?: string;
    visibility?: string;
  },
  expected?: number,
) {
  const actor = (await tx.query("SELECT current_setting('brain.actor') actor")).rows[0].actor;
  const old = (
    await tx.query(
      "SELECT * FROM brain.records WHERE company_id=current_setting('brain.company') AND id=$1 FOR UPDATE",
      [record.id],
    )
  ).rows[0];
  if (expected !== undefined && old?.revision !== expected)
    throw new HttpError(409, 'Record changed. Reload before saving.');
  const revision = old ? old.revision + 1 : 1;
  const row = (
    await tx.query(
      `INSERT INTO brain.records(company_id,id,kind,account_id,business_key,visibility,revision,data)
    VALUES(current_setting('brain.company'),$1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(company_id,id) DO UPDATE SET data=excluded.data,revision=excluded.revision,updated_at=now()
    RETURNING *`,
      [
        record.id,
        record.kind,
        record.account ?? old?.account_id ?? null,
        record.key ?? old?.business_key ?? null,
        record.visibility ?? old?.visibility ?? 'shared',
        revision,
        record.data,
      ],
    )
  ).rows[0];
  await tx.query('INSERT INTO brain.versions VALUES($1,$2,$3,$4,$5,now())', [
    row.company_id,
    row.id,
    revision,
    actor,
    record.data,
  ]);
  await tx.query('INSERT INTO brain.changes(company_id,record_id) VALUES($1,$2)', [
    row.company_id,
    row.id,
  ]);
  return row as RecordRow;
}
export async function update(tx: Tx, r: RecordRow, data: any) {
  return put(tx, { id: r.id, kind: r.kind, data: { ...r.data, ...data } }, r.revision);
}
export async function company(tx: Tx) {
  return (await tx.query("SELECT * FROM brain.companies WHERE id=current_setting('brain.company')"))
    .rows[0];
}
export async function command(
  tx: Tx,
  actor: Actor,
  key: string | undefined,
  payload: any,
  fn: () => Promise<{ status?: number; body: any }>,
) {
  if (!key || key.length > 120) throw new HttpError(422, 'An idempotency key is required');
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`${actor.id}:${key}`]);
  const digest = hash(canonical(payload));
  const old = (
    await tx.query(
      "SELECT * FROM brain.commands WHERE company_id=current_setting('brain.company') AND actor=$1 AND key=$2",
      [actor.id, key],
    )
  ).rows[0];
  if (old) {
    if (old.digest !== digest)
      throw new HttpError(409, 'Idempotency key used for a different request');
    if (old.result?.receipt === 'outcome-v1') {
      // Reconstruct the original revisions under today's row and evidence policies.
      const body: Record<string, RecordRow | null> = {};
      for (const [name, ref] of Object.entries(old.result.rows) as [string, RecordRow | null][]) {
        if (!ref) {
          body[name] = null;
          continue;
        }
        const row = (
          await tx.query(
            `SELECT r.*,v.data,v.revision,v.created_at AS updated_at
          FROM brain.records r JOIN brain.versions v ON v.company_id=r.company_id AND v.record_id=r.id
          WHERE r.company_id=current_setting('brain.company') AND r.id=$1 AND v.revision=$2`,
            [ref.id, ref.revision],
          )
        ).rows[0];
        if (!row) throw new HttpError(404, 'Record unavailable');
        body[name] = row;
      }
      return { status: old.status, body };
    }
    return { status: old.status, body: old.result };
  }
  const result = await fn();
  const receipt =
    result.body?.outcome?.kind === 'outcome'
      ? {
          receipt: 'outcome-v1',
          rows: Object.fromEntries(
            Object.entries(result.body).map(([name, value]) => {
              const row = value as RecordRow | null;
              return [name, row && { id: row.id, revision: row.revision }];
            }),
          ),
        }
      : result.body;
  await tx.query(
    "INSERT INTO brain.commands VALUES(current_setting('brain.company'),$1,$2,$3,$4,$5)",
    [actor.id, key, digest, result.status ?? 200, receipt],
  );
  return result;
}
