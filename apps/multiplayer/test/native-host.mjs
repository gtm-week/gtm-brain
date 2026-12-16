// Start an empty, isolated app-server thread. No model turn, account or desktop chat.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { deliver } from './native-fixture.mjs';
import { api, waitFor } from './helpers.ts';
import input from '../demo/fieldnote.json' with { type: 'json' };
const suffix = process.argv[2];
assert.match(suffix, /^[0-9a-f]{8}$/);
const { s, ctx } = JSON.parse(readFileSync('.data/native-' + suffix + '.json'));
const profile = process.env.TEST_CODEX_HOME;
assert.ok(
  profile &&
    profile !== process.env.CODEX_HOME &&
    readFileSync(join(profile, 'config.toml'), 'utf8').includes('gtm-brain@gtm-brain'),
);
const host = spawn('codex', ['app-server', '--listen', 'stdio://'], {
  cwd: s.root,
  env: { ...s.env, CODEX_HOME: profile },
  stdio: ['pipe', 'pipe', 'pipe'],
});
host.stderr.on('data', () => {});
const lines = createInterface({ input: host.stdout })[Symbol.asyncIterator]();
let id = 0;
const send = (msg) => host.stdin.write(JSON.stringify(msg) + '\n');
async function call(method, params) {
  send({ jsonrpc: '2.0', id: ++id, method, params });
  for (;;) {
    const line = await lines.next();
    if (line.done) throw Error('Host closed');
    const r = JSON.parse(line.value);
    if (r.id !== id) continue;
    if (r.error) throw Error(method + ' ' + r.error.message);
    return r.result;
  }
}
// The test runs the complete editor sequence in the same disposable session.
const timer = setTimeout(() => host.kill(), 180000);
try {
  const init = await call('initialize', {
    clientInfo: { name: 'native-acceptance', version: '1.0' },
    capabilities: { experimentalApi: true },
  });
  send({ jsonrpc: '2.0', method: 'initialized' });
  const { thread } = await call('thread/start', {
    cwd: s.root,
    ephemeral: true,
    approvalPolicy: 'never',
    sandbox: 'workspace-write',
  });
  const threadId = thread.id;
  const inventory = await call('mcpServerStatus/list', { threadId, limit: 100 });
  console.log(
    'Isolated app server',
    inventory.data.map((x) => [x.name, Object.keys(x.tools).length]),
  );
  const servers = inventory.data.filter((x) => x.tools.query && x.tools.open_dashboard);
  assert.equal(servers.length, 1);
  const server = servers[0].name;
  const answers = [];
  for (const brain of [s.root, s.project]) {
    for (const object of ['answer', 'brief']) {
      const response = await call('mcpServer/tool/call', {
        server,
        threadId,
        tool: 'query',
        arguments: {
          brain,
          object,
          search:
            object === 'brief'
              ? 'Northwind Studio'
              : 'What happened with Nolan and what remains open?',
        },
      });
      const text = response.content.map((x) => x.text).join('\n');
      if (!text.includes('Reached Nolan.')) console.log(text.slice(0, 320));
      assert.ok(!response.isError && text.includes('Reached Nolan.') && text.includes(ctx.id));
      answers.push({ object, scope: brain === s.root ? 'company' : 'project', text });
    }
  }
  const response = await call('mcpServer/tool/call', {
    server,
    threadId,
    tool: 'open_dashboard',
    arguments: { brain: s.root },
  });
  assert.ok(!response.isError);
  const address = response.content[0].text.match(/http:\/\/127\.0\.0\.1:\d+\/\S*/)[0];
  console.log('Host returned', answers.length, 'verified reads and', address);
  assert.ok(servers[0].tools.workflow);
  const rule = async (action, options = {}) => {
    const result = await call('mcpServer/tool/call', {
      server,
      threadId,
      tool: 'workflow',
      arguments: { brain: s.root, action: 'team_' + action, ...options },
    });
    assert.ok(!result.isError, 'Host refused team workflow ' + action);
    return result.content.map((c) => c.text).join('\n');
  };
  const draft = await rule('preview', { minimum: 90 });
  assert.match(draft, /outsideCriteria/);
  const preview = draft.match(/Preview (preview-[\w-]+)/)[1];
  assert.match(await rule('publish', { preview }), /Active minimum 90/);
  const { runId } = await deliver(ctx, input);
  assert.ok(runId);
  const decision = await waitFor(async () => {
    const r = await api(ctx.token, ctx.root + 'day');
    return r.body.records.find((x) => x.kind === 'decision' && x.data.run === runId);
  }, Boolean);
  assert.equal(decision.data.branch, 'outsideCriteria');
  const status = await rule('status');
  assert.ok(status.includes(runId) && status.includes(decision.id));
  assert.match(await rule('pause'), /Paused/);
  assert.match(await rule('resume'), /Running/);
  console.log('Codex host previewed and published 90, followed the first run, paused and resumed.');
  writeFileSync(
    'output/' + suffix + '/host.json',
    JSON.stringify({ server, address, answers }, null, 2),
  );
} finally {
  clearTimeout(timer);
  host.stdin.end();
  host.kill();
}
