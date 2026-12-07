// This file plays the plugin from before layout 4 (GTM_BRAIN_TEST_LAYOUT=3: about-us/, config/, brain/ and work/). Layout 4
// (configuration/, entities/, memories/) is covered by layout-four.test.mjs and the files that run on both layouts.
process.env.GTM_BRAIN_TEST_LAYOUT = "3";
// The launchd example once hard-coded plugin version 0.3.0 and ~/.codex in its path. It is now host-neutral
// (<PLUGIN_ROOT> placeholder, optional GTM_BRAIN_HOST in EnvironmentVariables, and user-private ~/Library/Logs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
const P = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const plist = readFileSync(join(P, "scripts/gtm-brain-schedule/launchd.plist.example"), "utf8");
const unxml = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const args = [...plist.match(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/)[1].matchAll(/<string>([\s\S]*?)<\/string>/g)].map(m => unxml(m[1]));

function validateXmlTagStack(xml) {
  assert.match(xml, /^\s*<\?xml\b[^>]*\?>/);
  assert.match(xml, /<!DOCTYPE\s+plist\b[^>]*>/);
  let body = xml.replace(/^\s*<\?xml\b[^>]*\?>\s*/, "").replace(/<!DOCTYPE\b[^>]*>\s*/, "");
  body = body.replace(/<!--([\s\S]*?)-->/g, (_, inner) => {
    assert.ok(!inner.includes("--"), "XML comment must not contain --");
    return "";
  });
  assert.ok(!body.includes("<!--") && !body.includes("-->"), "unclosed XML comment");
  const stack = [];
  let pos = 0, roots = 0;
  for (const m of body.matchAll(/<(\/?)([A-Za-z_][A-Za-z0-9._-]*)([^>]*?)(\/?)>/g)) {
    const text = body.slice(pos, m.index);
    assert.ok(!text.includes("<"), `unescaped < in text: ${text}`);
    assert.ok(!/&(?!(?:amp|lt|gt|quot|apos);)/.test(text), `unescaped & in text: ${text}`);
    pos = m.index + m[0].length;
    const [, closing, tag, , selfClose] = m;
    if (closing) {
      assert.ok(!selfClose, `closing tag cannot self-close: ${m[0]}`);
      const top = stack.pop();
      assert.equal(top, tag, `mismatched closing tag </${tag}> for <${top}>`);
    } else {
      if (stack.length === 0) roots++;
      if (!selfClose) stack.push(tag);
    }
  }
  const tail = body.slice(pos);
  assert.ok(!tail.includes("<"), `trailing unescaped < in: ${tail}`);
  assert.deepEqual(stack, [], `unclosed tags: ${stack.join(", ")}`);
  assert.equal(roots, 1, "must have exactly one root element");
}

test("the launchd example passes XML validation, names no version or codex, and uses private logs", () => {
  validateXmlTagStack(plist);
  const xmllint = spawnSync("xmllint", ["--noout", "-"], { input: plist, encoding: "utf8" });
  if (xmllint.error?.code !== "ENOENT") assert.equal(xmllint.status, 0, xmllint.stderr);
  assert.doesNotMatch(plist, /gtm-brain\/gtm-brain\/\d+\.\d+\.\d+/);
  assert.doesNotMatch(plist, /0\.3\.0/);
  assert.doesNotMatch(plist, /codex/i);
  assert.doesNotMatch(plist, /\/tmp\b/);
  assert.match(plist, /<key>StandardOutPath<\/key><string>\/Users\/YOU\/Library\/Logs\/gtm-brain-compile\.log<\/string>/);
  assert.match(plist, /<key>StandardErrorPath<\/key><string>\/Users\/YOU\/Library\/Logs\/gtm-brain-compile\.log<\/string>/);
  assert.match(plist, /<key>EnvironmentVariables<\/key>[\s\S]*<key>PATH<\/key>[\s\S]*GTM_BRAIN_HOST/);
  assert.deepEqual(args, ["/bin/bash", "<PLUGIN_ROOT>/scripts/gtm-brain-schedule/scheduled-run.sh", "/Users/YOU/your-brain"]);
});

test("the launchd example invokes scheduled-run.sh with the brain folder once placeholders are filled", t => {
  const scratch = mkdtempSync(join(tmpdir(), "gtm-plist-run-"));
  t.after(() => { try { rmSync(scratch, { recursive: true, force: true }); } catch {} });
  const dir = join(scratch, "scripts/gtm-brain-schedule");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "scheduled-run.sh"), 'echo "ran $1 $GTM_BRAIN_HOST"\n');
  const scriptPath = args[1].replace("<PLUGIN_ROOT>", scratch);
  const r = spawnSync(args[0], [scriptPath, "/Users/test/my-brain"], { env: { PATH: process.env.PATH, GTM_BRAIN_HOST: "claude" }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "ran /Users/test/my-brain claude");
});
