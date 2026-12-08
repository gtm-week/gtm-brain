// Confirm a single CRM correction against Brain's identity and append-only evidence.
import * as lib from "./brain.mjs";
import { withEntityLock } from "./entities.mjs";
import { saveRefusals } from "./our-rules.mjs";
import { rulesForSave, ruleSaveLine } from "./standing-rules.mjs";
import { assertWritable } from "./layout-version.mjs";

function contactPointer(url) {
  const record = lib.urlPointer(url);
  if (!record?.account || !(record.kind === "attio" && /^people\/[^/]+$/.test(record.ref) ||
    record.kind === "hubspot" && /^(0-1|contact)\/\d+$/.test(record.ref))) throw new Error("Supply a direct account-scoped Attio person or HubSpot contact URL");
  return record;
}

function owners(registry, identifiers, records) {
  const references = records.map(record => registry.filter(e => e.references.some(r => lib.pointerKey(r) === lib.pointerKey(record))));
  return [...references,
    ...identifiers.map(value => registry.filter(e => lib.exactName([e], value)))];
}

function reconcile(root, a) {
  assertWritable(root);
  const by = lib.teamHandle(root, a.by);
  if (!by || !lib.hasContext(root, a.context)) throw new Error("Supply a team member and an existing context");
  const name = a.name?.trim();
  if (!name || /[\r\n]/.test(name) || !a.correction?.trim()) throw new Error("Supply the confirmed name and correction");
  const record = contactPointer(a.record_url);
  const retired = (a.merged_record_urls || []).map(contactPointer);
  if (retired.some(r => r.kind !== record.kind || r.account !== record.account) || (retired.length && a.change !== "merge"))
    throw new Error("Merged records must belong to this confirmed merge in the same CRM account");
  const covered = new Set([record, ...retired].map(lib.pointerKey));
  if (!Array.isArray(a.emails) || a.emails.some(s => typeof s !== "string" || !/^[^\s@]+@[^\s@]+$/.test(s))) throw new Error("Supply confirmed email addresses");
  const emails = [...new Set(a.emails.map(s => s.toLowerCase()))];
  const aliases = a.aliases || [];
  if (!Array.isArray(aliases) || aliases.some(s => typeof s !== "string" || !s.trim() || /[\r\n]/.test(s))) throw new Error("Supply confirmed single-line aliases");
  const sources = lib.parseSources(a.sources);
  if (!sources.length) throw new Error("Supply the evidence for the correction");
  const reference = { kind: record.kind, ref: a.record_url };
  const registry = lib.readNames(root);
  const source = lib.normalizeSources([...sources, ...retired, { ...record, url: a.record_url }]);
  const entry = { context: a.context, people: [name], content: a.correction, source, tags: ["crm-person-correction"], tools: [record.kind] };
  const refusals = saveRefusals(root, entry, { registry });
  if (refusals.length) throw new Error(refusals.join(" "));
  const groups = owners(registry, emails, [record, ...retired]);
  const hits = [...new Set(groups.flat())];
  const byName = registry.filter(e => [name, ...aliases].some(label => lib.exactName([e], label)));
  if (groups.some(g => g.length > 1) || hits.length > 2 || hits.some(e => e.kind !== "person" || e.status === "archived") ||
    byName.some(e => !hits.includes(e)) || (hits.length === 2 && a.change !== "merge"))
    throw new Error("Review conflicting identity evidence: " + [...new Set([...hits, ...byName])].map(e => e.name + " (" + e.id + ")").join(", "));
  for (const entity of hits) {
    for (const ref of lib.normalizeSources(entity.references)) {
      if (ref.kind === record.kind && (!ref.account || ref.account === record.account) && !covered.has(lib.pointerKey(ref)))
        throw new Error("Verify the existing CRM record on " + entity.id + ": " + lib.pointerKey(ref));
    }
  }
  const holds = rulesForSave(root, entry, { registry }).filter(hit => hit.hold);
  if (holds.length) throw new Error(holds.map(hit => ruleSaveLine(hit, { held: true })).join(" "));
  const target = groups[0][0] || byName[0] || hits[0];
  if (hits.length === 2) {
    const args = { target: target.id, source: hits.find(e => e !== target).id, by };
    if (retired.length && hits.every(e => e.references.every(r => covered.has(lib.pointerKey(r))))) args.resolution = { references: "combine" };
    const plan = lib.mergeEntities(root, args);
    if (plan.unresolved.length) throw new Error("Merge needs a decision about " + plan.unresolved.join(", "));
    lib.mergeEntities(root, { ...args, as_of: plan.as_of });
  }
  let id, identityChanged;
  if (target) {
    const retiredKeys = new Set(retired.map(lib.pointerKey));
    retiredKeys.delete(lib.pointerKey(record));
    const previousRefs = hits.flatMap(e => e.references).filter(r => retiredKeys.has(lib.pointerKey(r)));
    const update = lib.updateEntity(root, { entity: target.id, by, set: { name }, add: { aliases, emails, references: [reference] },
      remove: { references: previousRefs } });
    id = target.id;
    identityChanged = update.changed || hits.length === 2;
  } else {
    identityChanged = true;
    id = lib.addName(root, name, { kind: "person", aliases, emails, references: [reference] }).id;
  }
  const current = lib.readNames(root);
  const verified = owners(current, [...emails, name, ...aliases], [record]);
  if (!verified.every(g => g.length === 1 && g[0].id === id && g[0].status === "active")) throw new Error("Identity readback failed");
  const matches = m => m.entities?.includes(id) && m.tags.includes("crm-person-correction") &&
    m.content === a.correction.trim() && source.every(s => m.source.some(p => lib.pointerKey(p) === lib.pointerKey(s)));
  const find = () => lib.effectiveMemories(lib.readMemories(root, a.context)).find(matches);
  const previous = find();
  if (!previous) lib.appendMemory(root, a.context, { ...entry, authors: [by] });
  const memory = previous || find();
  if (!memory) throw new Error("Correction memory readback failed");
  const commit = lib.commit(root, [...lib.notesPaths(root, a.context), ...lib.entitiesPaths(root)], "CRM person correction: " + name);
  if (!commit.ok && !(process.env.GTM_BRAIN_NO_COMMIT && commit.note === lib.NOT_COMMITTED_YET)) throw new Error(commit.note);
  return { status: "resolved", changed: identityChanged || !previous, entity: id, memory: memory.id, context: a.context, record: a.record_url, emails, note: commit.note };
}

export function reconcileCrmPerson(root, args) {
  if (args.crm_verified !== true || !["merge", "correction"].includes(args.change))
    return { status: "crm_pending", reason: "Confirm the CRM correction before reconciling the person" };
  try { return withEntityLock(root, () => reconcile(root, args)); }
  catch (error) { return { status: "brain_identity_pending", record: args.record_url, reason: error.message, ...(error.repair ? { repair: error.repair } : {}) }; }
}
