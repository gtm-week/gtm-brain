#!/usr/bin/env node
// Reads host JSON output from stdin: prints the run's last message (the report scheduled-run used
// to tail) and records what the run cost, so a background run is never invisible spend.
//   <runner> ... | node run-usage.mjs <brain> <by>
// work/runs.jsonl gets one line per run; work/hooks.log one "tokens" line the dashboard activity shows.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { workDir } from '../../lib/brain-paths.mjs';
import { host } from '../../lib/host.mjs';

const root = resolve(process.argv[2] || '.'), by = process.argv[3] || 'schedule';
const MAX_STDIN = Number(process.env.GTM_BRAIN_USAGE_MAX_BYTES) || 16 * 1024 * 1024;
const chunks = []; let total = 0, truncated = false;
for await (const chunk of process.stdin) {
  const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  if (total < MAX_STDIN) {
    const take = Math.min(buf.length, MAX_STDIN - total);
    chunks.push(buf.subarray(0, take));
    total += take;
    if (buf.length > take) truncated = true;
  } else {
    truncated = true;
  }
}
const stdout = Buffer.concat(chunks).toString('utf8');
const h = host();
const parsed = h.compile.parseUsage(stdout);
const usage = parsed.usage || { input: 0, cached: 0, output: 0 };
const thread = parsed.thread || null;
const last = parsed.text || '';
const turns = parsed.turns || 0;
const raw = (parsed.raw || []).map(l => String(l));
for (const line of raw) console.log(line);
if (truncated) console.log('run-usage: output truncated at buffer limit');
if (last) console.log(last.split('\n').slice(-20).join('\n'));
const at = new Date().toISOString();
// A slim run loads no plugin hook, so the run's thread is recorded here for the page's link.
if (thread) try {
  const lib = await import(new URL('../../lib/brain.mjs', import.meta.url));
  let known = null; try { known = JSON.parse(readFileSync(join(workDir(root), 'compile.json'), 'utf8')).thread; } catch {}
  if (known !== thread && lib.RUN_KINDS.includes(by)) lib.recordRunThread(root, by, { session_id: thread });
} catch {}
try {
  mkdirSync(workDir(root), { recursive: true });
  const trimmedRaw = raw.map(l => l.trim()).filter(Boolean);
  const why = (parsed.error || (truncated ? 'output exceeded buffer limit' : '') || (!turns ? trimmedRaw.slice(-2).join(' / ') : '')).replace(/\s+/g, ' ').slice(0, 300);
  // the error rides on the run's own line too, for the chat start's health line (lib/health-line.mjs)
  appendFileSync(join(workDir(root), 'runs.jsonl'), JSON.stringify({ at, by, thread, turns, ...usage, ...(why ? { error: why } : {}) }) + '\n');
  const stamp = new Date().toLocaleString('sv-SE').slice(0, 19);
  const threadNote = thread ? ` ${h.texts.threadRef(thread)}` : '';
  appendFileSync(join(workDir(root), 'hooks.log'), `${stamp}  scheduled-run  tokens in=${usage.input} cached=${usage.cached} out=${usage.output}${threadNote}\n`);
  if (why) appendFileSync(join(workDir(root), 'hooks.log'), `${stamp}  scheduled-run  error: ${why}\n`);
} catch {}
