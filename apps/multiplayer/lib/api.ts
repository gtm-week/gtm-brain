import { activity } from './activity';
import { authorizeMutation } from './commands';
import { prepare, archive } from './operations';
import { randomUUID } from 'node:crypto';
import { pool, transaction, list, get, company, command, HttpError } from './db';
import { guardRequest, identity, login, cursor, decodeCursor } from './auth';
import { mutate } from './commands';
import { intake, verifySignature, signature } from './intake';
import { dispatch, recover } from './dispatch';
export async function handle(req: Request) {
  const correlationId = randomUUID();
  const response = (body: any, status = 200, headers: Record<string, string> = {}) =>
    Response.json(body, {
      status,
      headers: { 'Cache-Control': 'no-store', 'X-Correlation-ID': correlationId, ...headers },
    });
  try {
    guardRequest(req);
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api\//, '').split('/');
    const raw = req.method === 'GET' ? '' : await req.text();
    if (raw.length > 64000) throw new HttpError(422, 'Request too large');
    const body = raw ? JSON.parse(raw) : {};
    if (path.includes('import') && process.env.DEMO_MODE !== '1')
      throw new HttpError(404, 'Route unavailable');
    if (path.includes('demo') && process.env.DEMO_MODE !== '1')
      throw new HttpError(404, 'Route unavailable');
    if (path.join('/') === 'demo/login' && req.method === 'POST') {
      const token = await login(body.user);
      return response({ token }, 200, {
        'Set-Cookie': `op_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`,
      });
    }
    if (path.join('/') === 'demo/logout' && req.method === 'POST')
      return response({ ok: true }, 200, {
        'Set-Cookie': 'op_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0',
      });
    if (path[0] === 'v1' && path[1] === 'events' && req.method === 'POST') {
      verifySignature(
        raw,
        req.headers.get('x-event-timestamp'),
        req.headers.get('x-event-signature'),
        path[2],
      );
      const receipt = await intake(path[2], raw);
      if (receipt.runId) await dispatch(path[2].slice(5));
      return response(receipt, 202);
    }
    const actor = await identity(req);
    const companies = (await pool.query('SELECT * FROM brain.my_companies($1)', [actor.id])).rows;
    if (path.join('/') === 'session') return response({ actor, companies });
    if (path[0] !== 'v1' || path[1] !== 'companies') throw new HttpError(404, 'Route unavailable');
    const cid = path[2],
      membership = companies.find((c) => c.id === cid);
    if (!membership) throw new HttpError(404, 'Workspace unavailable');
    actor.role = membership.role;
    const operation = path.slice(3).join('/');
    if (operation === 'demo/reset' && req.method === 'POST') {
      if (actor.role !== 'engineer' || process.env.DEMO_MODE !== '1')
        throw new HttpError(403, 'Engineer role required');
      const { seed } = await import('./seed');
      await seed(true);
      return response({ reset: true });
    }
    if (operation === 'demo/event' && req.method === 'POST') {
      if (actor.role !== 'engineer') throw new HttpError(403, 'Engineer role required');
      const event = await transaction(cid, actor.id, async (tx) => {
        const c = await company(tx),
          a = body.accountId ?? (cid === 'relay' ? 'northwind' : 'atlas');
        await get(tx, a);
        return {
          eventId: body.eventId ?? `event-${randomUUID()}`,
          submissionId: body.submissionId ?? `signup-${randomUUID()}`,
          sourceRevision: body.sourceRevision ?? 1,
          formVersion: 'form-v2',
          offer: body.offer ?? 'community',
          occurredAt: body.historical
            ? '2026-12-01T10:00:00.000Z'
            : new Date(c.clock).toISOString(),
          accountId: a,
          identity: body.ambiguous ? 'ambiguous' : 'verified',
          answers: { request: body.request ?? 'We want to try this with a second team.', teams: 2 },
          values:
            cid === 'relay'
              ? { fit_score: body.missingScore ? null : (body.score ?? 85) }
              : { segment: body.category ?? 'priority' },
          observedAt:
            body.observedAt ?? new Date(new Date(c.clock).getTime() - 3600000).toISOString(),
        };
      });
      const payload = JSON.stringify(event),
        timestamp = String(Date.now());
      const r = await fetch(`${url.origin}/api/v1/events/form-${cid}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-event-timestamp': timestamp,
          'x-event-signature': body.invalidSignature
            ? 'invalid'
            : signature(payload, timestamp, 'form-' + cid),
        },
        body: payload,
      });
      return response({ event, receipt: await r.json() }, r.status);
    }
    if (operation === 'demo/recover' && req.method === 'POST') {
      if (actor.role !== 'engineer') throw new HttpError(403, 'Engineer role required');
      await recover();
      return response({ recoveryRequested: true });
    }
    const result = await transaction(cid, actor.id, async (tx) => {
      if (req.method !== 'GET') {
        await authorizeMutation(tx, actor, operation, body);
        const result = await command(
          tx,
          actor,
          req.headers.get('idempotency-key') ?? undefined,
          { operation, body },
          () => mutate(tx, actor, operation, body),
        );
        const check = async (value: any): Promise<void> => {
          if (!value || typeof value !== 'object') return;
          if (value.company_id && value.id && value.kind) {
            await get(tx, value.id);
            const permitted = await tx.query(
              'SELECT brain.dependencies_readable($1,$2,$3,$4) permitted',
              [cid, value.kind, value.data, actor.id],
            );
            if (!permitted.rows[0].permitted) throw new HttpError(404, 'Record unavailable');
            return;
          }
          for (const child of Object.values(value)) await check(child);
        };
        if (operation === 'desk' && result.body.id) await get(tx, result.body.id);
        await check(result.body);
        return result;
      }
      if (operation === 'activity') return { body: await activity(tx, actor, url) };
      if (operation.startsWith('archive/')) return { body: await archive(tx, path[4]) };
      const c = await company(tx);
      const access = (
        await tx.query(
          "SELECT COALESCE(md5(string_agg(id||':'||revision,',' ORDER BY id)),'empty') digest FROM (SELECT id,revision FROM brain.records UNION ALL SELECT id,hashtext(data::text) AS revision FROM brain.host_slots(current_setting('brain.company'))) visible",
        )
      ).rows[0].digest;
      if (operation === 'changes') {
        const after = url.searchParams.get('after');
        const previous = after ? decodeCursor(after, actor.id, cid) : { seq: 0, access: '' };
        const max = (await tx.query('SELECT COALESCE(max(seq),0)::int seq FROM brain.changes'))
          .rows[0].seq;
        return {
          body: {
            changed: max !== previous.seq || access !== previous.access,
            cursor: cursor(actor.id, cid, max, access),
            revision: max,
          },
        };
      }
      const records = await list(tx),
        max = (await tx.query('SELECT COALESCE(max(seq),0)::int seq FROM brain.changes')).rows[0]
          .seq;
      if (['day', 'snapshot', 'review', 'export'].includes(operation))
        return {
          body: {
            company: {
              id: c.id,
              name: c.name,
              timezone: c.timezone,
              clock: new Date(c.clock).toISOString(),
              settings:
                actor.role === 'engineer'
                  ? c.settings
                  : { paused: c.settings.paused, activePublication: c.settings.activePublication },
            },
            actor,
            records,
            briefs: prepare(
              [
                ...records.filter((r) => r.kind !== 'appointment'),
                ...(await tx.query('SELECT * FROM brain.host_slots($1)', [cid])).rows,
              ],
              actor.id,
            ),
            revision: max,
            cursor: cursor(actor.id, cid, max, access),
            serverTime: new Date().toISOString(),
            allowedActions:
              actor.role === 'engineer'
                ? [
                    'correct',
                    'publish',
                    'resolve',
                    ...(process.env.DEMO_MODE === '1' ? ['demo'] : []),
                  ]
                : ['outcome', 'correct', 'comment'],
            coverage: records.filter((r) => r.kind === 'coverage'),
          },
        };
      if (operation === 'search') {
        const query = (url.searchParams.get('q') ?? '').toLowerCase();
        return {
          body: {
            records: records.filter((r) => JSON.stringify(r.data).toLowerCase().includes(query)),
            revision: max,
          },
        };
      }
      if (operation.startsWith('accounts/')) {
        const a = await get(tx, path[4]);
        if (a.kind !== 'account') throw new HttpError(404, 'Account unavailable');
        return {
          body: {
            account: a,
            records: records.filter((r) => r.account_id === a.id),
            revision: max,
          },
        };
      }
      if (operation.startsWith('records/') || operation.startsWith('runs/')) {
        const r = await get(tx, path[4]);
        const versions = (
          await tx.query(
            'SELECT revision,actor,data,created_at FROM brain.versions WHERE company_id=$1 AND record_id=$2 ORDER BY revision DESC',
            [cid, r.id],
          )
        ).rows;
        return { body: { record: r, versions, revision: r.revision } };
      }
      throw new HttpError(404, 'Query unavailable');
    });
    return response(result.body, result.status ?? 200);
  } catch (e) {
    if (e instanceof HttpError) return response({ error: e.message, correlationId }, e.status);
    if (e instanceof SyntaxError) return response({ error: 'Invalid JSON', correlationId }, 422);
    console.error('Company request failed', correlationId);
    return response({ error: 'Request failed', correlationId }, 500);
  }
}
