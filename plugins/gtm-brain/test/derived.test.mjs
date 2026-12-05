// This file plays the plugin from before layout 4 (GTM_BRAIN_TEST_LAYOUT=3: about-us/, config/, brain/ and work/). Layout 4
// (configuration/, entities/, memories/) is covered by layout-four.test.mjs and the files that run on both layouts.
process.env.GTM_BRAIN_TEST_LAYOUT = "3";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const script = "scripts/sync-derived.mjs";
const ontology = "plugins/gtm-brain/ontology/gtm-brain.ossie.json";
const policy = "plugins/gtm-brain/policies/questions.md";
// the brain's rulebook carries only the core block; its question and Computer Use text are rule pages
const documents = ["AGENTS.md", "INSTALL.md"];
const run = (root, ...args) => spawnSync(process.execPath, [join(root, script), ...args], { encoding: "utf8" });
const memoryProperties = model => model.custom_extensions.find(e => e.vendor_name === "ALLETHIC")
  .data.actions.find(action => action.tool_name === "remember").input_schema.properties;

test("shared policies and memory fields are current in every generated surface", () => {
  const result = run(repo, "--check");
  assert.equal(result.status, 0, result.stderr);
});

test("source edits flag drift without writing, then update every copy and remove stale batch fields", t => {
  const root = mkdtempSync(join(tmpdir(), "gtm-derived-"));
  t.after(() => { try { rmSync(root, { recursive: true, force: true }); } catch {} });
  const files = [script, ontology, policy, "plugins/gtm-brain/policies/computer-use.md", "plugins/gtm-brain/policies/core.md", ...documents, "plugins/gtm-brain/templates/AGENTS.md",
    ...["host", "brain-paths", "plugin-source"].map(name => `plugins/gtm-brain/lib/${name}.mjs`), "plugins/gtm-brain/.codex-plugin/plugin.json"];
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(repo, file), join(root, file));
  }
  const read = file => readFileSync(join(root, file), "utf8");
  const before = Object.fromEntries(documents.map(file => [file, read(file)]));
  writeFileSync(join(root, policy), read(policy) + "\nA synthetic policy addition.\n");
  const model = JSON.parse(read(ontology)), props = memoryProperties(model);
  props.synthetic_field = { type: "string", minLength: 2 };
  delete props.tags;
  writeFileSync(join(root, ontology), JSON.stringify(model, null, 2) + "\n");
  const source = read(ontology);
  const stale = run(root, "--check");
  assert.equal(stale.status, 1, stale.stderr);
  for (const file of [...documents, ontology]) assert.ok(stale.stderr.includes(file), file);
  for (const file of documents) assert.equal(read(file), before[file], "checking must not write");
  assert.equal(read(ontology), source);

  const updated = run(root);
  assert.equal(updated.status, 0, updated.stderr);
  for (const file of documents) assert.ok(read(file).includes("A synthetic policy addition."), file);
  const generated = memoryProperties(JSON.parse(read(ontology))).memories.items.properties;
  assert.deepEqual(generated.synthetic_field, props.synthetic_field);
  for (const name of ["tags", "by", "project", "memories"]) assert.ok(!(name in generated), name);
  const after = Object.fromEntries(files.map(file => [file, read(file)]));
  assert.equal(run(root, "--check").status, 0);
  assert.equal(run(root).status, 0);
  for (const file of files) assert.equal(read(file), after[file], "generation must be idempotent");
});

test("the brain rules are slim: templates/AGENTS.md stays at 16 KB or less, the detail in the rule pages", () => {
  // Codex reads only the first 32 KiB of a project doc (project_doc_max_bytes) and every byte rides in every request:
  // the rulebook keeps the core and one line per rule; each topic's detail is a rule page (lib/rule-pages.mjs).
  const rules = readFileSync(join(repo, "plugins/gtm-brain/templates/AGENTS.md"));
  assert.ok(rules.length <= 16384, `templates/AGENTS.md is ${rules.length} bytes; the slim rulebook allows 16384`);
  const text = rules.toString("utf8");
  // setup fills in the company name; a long one must still fit
  const filled = Buffer.byteLength(text.replaceAll("{{COMPANY}}", "A Rather Long Company Name Holding International Sp. z o.o."));
  assert.ok(filled <= 16384, `with a long company name the rules are ${filled} bytes`);
  assert.match(text, /## Skills and tools/, "the last section is still in the file");
  assert.match(text, /\*\*Documents govern the work\.\*\*/);
  assert.match(text, /\*\*Meeting evidence is always captured\*\*/);
  assert.doesNotMatch(text, /<!-- generated: (questions|computer-use)/, "the two shared policies are rule pages, not copies");
});
