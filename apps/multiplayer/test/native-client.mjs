import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { join, resolve } from 'node:path';
import {
  chmodSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  realpathSync,
  mkdtempSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { bindingFile } from '../../../plugins/gtm-brain/lib/company-activity.mjs';
import * as lib from '../../../plugins/gtm-brain/lib/brain.mjs';
export const plugin = resolve('../../plugins/gtm-brain');
export function scratch(team = 'fern') {
  const company = team === 'east' ? 'East Works' : 'Fern & Co';
  const email = 'owner@' + team + '.example';
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'brain-company-')));
  const root = join(home, team === 'east' ? 'East' : 'Fern'),
    project = join(home, 'Launch');
  mkdirSync(root);
  mkdirSync(project);
  const env = {
    HOME: home,
    PATH: process.env.PATH,
    CODEX_HOME: join(home, '.codex'),
    GTM_BRAIN_NO_VERSION_CHECK: '1',
    GTM_BRAIN_NO_SESSION_MAINTENANCE: '1',
    GTM_BRAIN_NO_WATCH: '1',
    GTM_BRAIN_NO_COMPILE: '1',
    GIT_AUTHOR_NAME: 'Jo Chen',
    GIT_AUTHOR_EMAIL: email,
    GIT_COMMITTER_NAME: 'Jo Chen',
    GIT_COMMITTER_EMAIL: email,
  };
  mkdirSync(env.CODEX_HOME);
  process.env.HOME = home;
  process.env.CODEX_HOME = env.CODEX_HOME;
  execFileSync(
    'bash',
    [
      join(plugin, 'scripts/gtm-brain-setup/setup.sh'),
      '--company',
      company,
      '--owner',
      'Jo Chen <' + email + '>',
      '--one-liner',
      'A fictional operator community',
      '--team',
      'none',
      '--dashboard',
      'on-demand',
    ],
    { cwd: root, env },
  );
  const entity = lib.addName(root, 'Northwind Studio', {
    kind: 'organization',
    aliases: ['Northwind'],
  });
  const person = lib.addName(root, 'Nolan Moss', { kind: 'person', aliases: ['Nolan'] });
  const p = { slug: 'launch', title: 'Launch', path: project, contexts: ['company'] };
  lib.writePointer(project, { brain: root, ...p, company });
  lib.writeProjects(root, [p]);
  const reviews = join(home, 'reviews.sqlite');
  const db = new DatabaseSync(reviews);
  db.exec(
    'CREATE TABLE reviews(id TEXT,revision INTEGER,at TEXT,body TEXT,PRIMARY KEY(id,revision))',
  );
  db.prepare('INSERT INTO reviews VALUES(?,?,?,?)').run(
    'local-choice',
    1,
    '2026-12-13',
    JSON.stringify({ title: 'Private review', status: 'kept', note: 'Personal shortlist only' }),
  );
  db.close();
  chmodSync(reviews, 0o600);
  const file = bindingFile(root);
  mkdirSync(join(home, '.gtm-brain-devices'), { mode: 0o700 });
  const bind = (ctx, override = {}) => {
    const b = {
      version: 1,
      origin: 'http://127.0.0.1:47528',
      company: ctx.id,
      actor: ctx.engineer,
      token: ctx.token,
      reviews,
      desk: true,
      reviewOwner: ctx.engineer,
      links: [
        { entity: entity.id, people: [person.id], account: 'northwind', projects: ['launch'] },
      ],
      ...override,
    };
    writeFileSync(file, JSON.stringify(b), { mode: 0o600 });
    return b;
  };
  return { root, project, entity: entity.id, person: person.id, home, file, env, bind };
}
export async function start(s) {
  const manifest = JSON.parse(readFileSync(join(plugin, '.mcp.json')));
  assert.deepEqual(Object.keys(manifest.mcpServers), ['gtm_brain']);
  const { command, args } = manifest.mcpServers.gtm_brain;
  const child = spawn(command, args, {
    cwd: plugin,
    env: s.env,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  async function rpc(method, params) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    const line = await lines.next();
    assert.ok(!line.done);
    const r = JSON.parse(line.value);
    assert.equal(r.id, id);
    assert.ok(!r.error, JSON.stringify(r.error));
    return r.result;
  }
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  assert.equal(
    init.serverInfo.version,
    JSON.parse(readFileSync(join(plugin, '.codex-plugin/plugin.json'))).version,
  );
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const tools = (await rpc('tools/list', {})).tools;
  assert.ok(tools.every((t) => !t.name.startsWith('m1_')));
  async function call(name, args = {}) {
    const r = await rpc('tools/call', { name, arguments: { brain: s.root, ...args } });
    const content = r.content.map((t) => t.text).join('\n');
    assert.ok(!r.isError, content.slice(0, 800));
    return content;
  }
  await call('query', { object: 'status' });
  return {
    call,
    query: (search, brain = s.root, object = 'answer', extra = {}) =>
      call('query', { brain, search, object, ...extra }),
    dashboard: async (brain = s.root) =>
      (await call('open_dashboard', { brain })).match(/http:\/\/127\.0\.0\.1:\d+\/\S*/)[0],
    stop: async () => {
      child.stdin.end();
      await once(child, 'exit');
    },
  };
}
