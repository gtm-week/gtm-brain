import { randomUUID } from 'node:crypto';
export const url =
  process.env.DEMO_MODE === '1' ? 'http://127.0.0.1:47530' : 'http://127.0.0.1:47528';
export async function login(user = 'jo') {
  return (
    await fetch(url + '/api/demo/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user }),
    }).then((r) => r.json())
  ).token as string;
}
export async function api(token: string, path: string, body?: any, key = randomUUID() as string) {
  const r = await fetch(url + '/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}
export async function waitFor(
  fn: () => Promise<any>,
  predicate: (x: any) => boolean,
  timeout = 20000,
) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const r = await fn();
    if (predicate(r)) return r;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for an observable result');
}
