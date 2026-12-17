import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { pool, hash, HttpError, type Actor } from './db';
export function guardRequest(req: Request) {
  const u = new URL(req.url);
  if (!['127.0.0.1', 'localhost'].includes(u.hostname)) throw new HttpError(403, 'Local demo only');
  const host = req.headers.get('host');
  const port = process.env.DEMO_MODE === '1' ? '47530' : '47528';
  if (!host || ![`127.0.0.1:${port}`, `localhost:${port}`].includes(host))
    throw new HttpError(403, 'Host not allowed');
  if (!['GET', 'HEAD'].includes(req.method)) {
    const origin = req.headers.get('origin');
    // Next normalizes Request.url to localhost in development. Compare against
    // the validated incoming Host, so a same-origin 127.0.0.1 browser is valid.
    if (origin && origin !== `http://${host}` && origin !== process.env.COMPANY_HTTPS_ORIGIN)
      throw new HttpError(403, 'Origin not allowed');
    if (!req.headers.get('content-type')?.includes('application/json'))
      throw new HttpError(422, 'JSON required');
  }
}
export async function identity(req: Request): Promise<Actor> {
  const cookie = req.headers
    .get('cookie')
    ?.split('; ')
    .find((x) => x.startsWith('op_session='))
    ?.slice(11);
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '') || cookie;
  if (!token) throw new HttpError(401, 'Sign in to your company');
  const r = (await pool.query('SELECT * FROM brain.authenticate($1)', [hash(token)])).rows[0];
  if (!r) throw new HttpError(401, 'Session expired');
  return { id: r.user_id, name: r.name, role: '' };
}
export async function login(user: string) {
  if (process.env.DEMO_MODE !== '1' || !['jo', 'alex', 'riley'].includes(user))
    throw new HttpError(403, 'Demo sign-in unavailable');
  const token = randomBytes(32).toString('hex');
  await pool.query('SELECT brain.demo_session($1,$2)', [user, hash(token)]);
  return token;
}
export function cursor(actor: string, company: string, seq: number, access = '') {
  const value = Buffer.from(JSON.stringify({ actor, company, seq, access })).toString('base64url');
  return `${value}.${createHmac('sha256', process.env.CURSOR_SECRET!).update(value).digest('hex')}`;
}
export function decodeCursor(raw: string, actor: string, company: string) {
  try {
    const [v, s] = raw.split('.');
    const expected = createHmac('sha256', process.env.CURSOR_SECRET!).update(v).digest('hex');
    if (s?.length !== expected.length || !timingSafeEqual(Buffer.from(s), Buffer.from(expected)))
      throw new Error();
    const c = JSON.parse(Buffer.from(v, 'base64url').toString());
    if (c.actor !== actor || c.company !== company || !Number.isSafeInteger(c.seq))
      throw new Error();
    return c;
  } catch {
    throw new HttpError(409, 'Cursor expired or belongs to another view; refresh');
  }
}
