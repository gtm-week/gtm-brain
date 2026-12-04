#!/usr/bin/env node
// Write one summary run's NUL-separated runner arguments and stdin prompt to separate files.
//   node run-args.mjs --files <args file> <prompt file> <plugin> <by> "<stale contexts>" "<stale entity ids>"
// Host-specific invocation details (Codex vs Claude Code) live in lib/host.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { host } from '../../lib/host.mjs';

const [mode, argsFile, promptFile, plugin, by = 'schedule', stale = '', entities = ''] = process.argv.slice(2);
if (mode !== '--files' || !argsFile || !promptFile || !plugin) {
  console.error('Usage: run-args.mjs --files <args file> <prompt file> <plugin> <by> <stale contexts> <stale entity ids>');
  process.exit(2);
}
const read = f => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };

const proc = name => read(join(plugin, 'skills/gtmb-use-brain/references', name));
const prompt = [
  `You are the scheduled run of the gtmb-sync skill: compile summaries, nothing else. brain is ${JSON.stringify(process.cwd())}, by is ${by}. Call the GTM Brain tools directly, without listing or inspecting tools first:`,
  `- compile_facts {brain, context} returns the facts and an as_of id; then compile_apply {brain, context, by, as_of, summary, now} writes the summary (now: the learned working guidance, "" when none).`,
  `- query {brain, object: "memories", filters: {context}, search} looks up older notes when the facts say some are not shown.`,
  `- entity_facts {brain, entity} returns an entity's evidence and as_of; then compile_entity {brain, entity, by, as_of, brief} writes its brief.`,
  `- render_dashboard {brain} at the end.`,
  'Batch independent calls (all compile_facts at once, then all compile_apply) when the host lets you run several in one step.',
  stale ? `Compile these contexts whose summary is behind: ${stale}.` : 'No context summary is behind.',
  entities ? `Then compile these entity briefs with entity_facts and compile_entity: ${entities}.` : 'No entity brief is behind.',
  'Then render the dashboard. Do not remember anything or edit identity metadata or workplace info. Each compilation tool commits its own result. Report one line per updated brief or context.',
  stale ? `\n# Compilation procedure\n\n${proc('compile.md')}` : '',
  entities ? `\n# Entity compilation procedure\n\n${proc('entity-compile.md')}` : '',
].join('\n');

const { args } = host().compile.command(plugin, by, undefined, { slim: !process.env.GTM_BRAIN_COMPILE_FULL_CONFIG });
writeFileSync(argsFile, args.join('\0') + '\0', { mode: 0o600 });
writeFileSync(promptFile, prompt, { mode: 0o600 });
