import { fields, profile } from '../operations/model.mjs';
export { fields };
const score = 'Final_Company_Score';
const columns = Object.fromEntries([...fields, 'Employee count', score].map((k) => [k, k]));
const time = (r) => Date.parse(r.data.observedAt || r.data.occurredAt || r.data.checkedAt) || 0;
export const newest = (rows) =>
  rows.reduce((last, r) => (!last || time(r) > time(last) ? r : last), null);
export const tableName = (d) => [d.workbook, d.table].filter(Boolean).join(' / ');
const distinct = (items) => [...new Set(items.filter(Boolean))];

// Only join observations inside this authorized company read. Do not infer a
// domain from a contact's email, or treat a referral as a signal about its sender.
function company(record, related) {
  const d = record.data;
  const observations = related.filter((r) => r.kind === 'evidence');
  const attio = newest(
    observations.filter(
      (r) => r.data.source === 'Attio' && d.source && r.data.sourceId === d.source,
    ),
  );
  const domain = attio ? attio.data.domain : d.domain;
  const clay = observations
    .filter((r) => r.data.source === 'Clay' && r.data.answers)
    .map((r) => {
      const a = r.data;
      const reasons = Array.isArray(a.reasons) ? [...a.reasons] : [];
      if (a.candidate) reasons.push('Candidate only');
      if (!domain || !Array.isArray(a.matchedBy) || !a.matchedBy.includes(domain)) {
        if (!reasons.length)
          reasons.push(domain ? 'Domain does not match' : 'No verified CRM domain');
      }
      if (a.review && !reasons.length) reasons.push('Under review');
      return {
        record: r,
        reasons,
        matchedBy: a.matchedBy,
        table: 'company',
        answers: Object.fromEntries(
          Object.entries(a.answers).filter(
            ([k, v]) => Object.hasOwn(columns, k) && ['string', 'number'].includes(typeof v),
          ),
        ),
      };
    });
  const p = profile(
    { domains: domain ? [domain] : [], enrichment: clay },
    { company: { fields: columns } },
  );
  const missing = fields.filter((k) => !p.values[k]);
  const fieldRows = Object.fromEntries(
    [...fields, score].map((k) => [
      k,
      clay
        .filter(
          (c) =>
            !c.reasons.length &&
            Object.entries(c.answers).some(
              ([column, value]) =>
                (column === k || (column === 'Employee count' && k === 'Company size')) &&
                p.values[k]?.includes(value),
            ),
        )
        .map((c) => c.record),
    ]),
  );
  const conflicts = Object.keys(p.values).filter((k) => p.values[k].length > 1);
  const cases = related.filter((r) => r.kind === 'case' && r.data.state !== 'resolved');
  const disputed = conflicts.includes(score) || cases.some((r) => /\bfit\b/i.test(r.data.title));
  const monitoring = newest(
    observations.filter((r) => r.data.source === 'ZYNT' && r.data.monitoring),
  );
  const signals = related.filter(
    (r) =>
      r.kind === 'signal' &&
      r.data.subjectAccount === record.id &&
      r.data.source?.toUpperCase() === 'ZYNT',
  );
  const latest = newest(signals);
  const linked = related.filter((r) => r.kind === 'signal' && !signals.includes(r));
  const submissions = related.filter((r) => r.kind === 'submission');
  const calls = related.filter((r) => r.kind === 'outcome' || r.data.source === 'Call report');
  const campaigns = related.filter((r) => r.kind === 'campaign');
  const status =
    p.coverage === 4
      ? 'Full profile'
      : p.coverage
        ? 'Partial profile'
        : p.held
          ? 'Held'
          : clay.length
            ? 'No fields'
            : 'No saved row';
  const diagnosis = clay.some((c) => c.record.data.candidate)
    ? 'Candidate'
    : p.held
      ? 'Withheld rows'
      : clay.length
        ? 'Matched'
        : domain
          ? 'No saved match'
          : 'Missing domain';
  return {
    record,
    name: d.name || record.id,
    domain,
    attio,
    clay,
    cases,
    disputed,
    latest,
    signals,
    calls,
    campaigns,
    monitoring,
    missing,
    fieldRows,
    linked,
    submissions,
    audit: diagnosis,
    conflicts,
    ...p,
    fit: disputed ? null : p.fit,
    watch: monitoring?.data.monitoring || 'Unknown',
    status,
    facets: {
      stage: d.stage,
      coverage: [status, p.coverage > 0 && 'Has fields', p.coverage < 4 && 'Missing fields'].filter(
        Boolean,
      ),
      score: disputed
        ? ['Conflicting scores']
        : p.fit == null
          ? ['No score']
          : p.fit > 100
            ? ['Has score', 'Above 100']
            : ['Has score'],
      missing,
      audit: diagnosis,
      issue: [
        p.held && 'Withheld rows',
        (conflicts.length || disputed) && 'Conflicting fields',
      ].filter(Boolean),
      watch: monitoring?.data.monitoring || 'Unknown',
      signal: latest ? 'Has signals' : 'No saved signals',
      table: distinct(clay.map((x) => tableName(x.record.data))),
    },
    text: [
      record.id,
      d.source,
      ...clay.map((c) => tableName(c.record.data)),
      d.name,
      d.person,
      d.email,
      d.stage,
      d.industry,
      domain,
      ...signals.map((x) => x.data.title),
      ...Object.values(p.values).flat(),
    ]
      .join(' ')
      .toLowerCase(),
  };
}
export const metrics = ['audience', 'pending', 'contacted', 'messages', 'replies', 'booked'];
function campaign(record, related, byId) {
  const d = record.data;
  const account = byId.get(record.account_id);
  const run = byId.get(d.run);
  const stats = newest(
    related.filter((r) => r.kind === 'evidence' && r.data.metrics && r.data.source === d.source),
  );
  const values = Object.fromEntries(
    metrics.map((k) => {
      const v = stats?.data.metrics?.[k];
      return [k, Number.isSafeInteger(v) && v >= 0 ? v : null];
    }),
  );
  const reviews = related.filter((r) => r.kind === 'campaign-review');
  const evidence = related.filter((r) => r.kind === 'evidence' && r.data.workbook);
  return {
    record,
    name: d.name || record.id,
    stats,
    account,
    run,
    reviews,
    evidence,
    ...values,
    status: d.status,
    facets: { provider: d.source, status: d.status },
    text: [d.name, d.source, d.audienceSource, account?.data.name, d.status]
      .join(' ')
      .toLowerCase(),
  };
}
export function tableRows(records, accounts) {
  const byId = new Map(records.map((x) => [x.id, x]));
  const groups = new Map();
  for (const r of records) {
    const key = accounts ? r.account_id : r.data.campaign;
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return records
    .filter((r) => r.kind === (accounts ? 'account' : 'campaign'))
    .map((r) => (accounts ? company : campaign)(r, groups.get(r.id) || [], byId));
}
export function visibleRows(rows, filters, query, key, dir) {
  const search = query?.trim().toLowerCase();
  const sortValue = (row) => (key === 'latest' ? row.latest && time(row.latest) : row[key]);
  return rows
    .filter(
      (r) =>
        (!search || r.text.includes(search)) &&
        Object.entries(filters).every(([k, v]) => !v || [r.facets[k]].flat().includes(v)),
    )
    .sort((a, b) => {
      const x = sortValue(a),
        y = sortValue(b);
      const order =
        x == null || y == null
          ? Number(x == null) - Number(y == null)
          : dir * (typeof x === 'number' ? x - y : String(x).localeCompare(y));
      return order || a.name.localeCompare(b.name);
    });
}
