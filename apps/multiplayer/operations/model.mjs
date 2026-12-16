export const fields = ['Industry', 'Company size', 'HQ country', 'Annual revenue'];
export function profile(row, tables) {
  const values = {};
  for (const r of row.enrichment) {
    if (r.review || r.reasons?.length || !r.matchedBy?.length) continue;
    for (const [column, value] of Object.entries(r.answers)) {
      let field = tables[r.table]?.fields[column];
      if (field === 'Employee count') field = 'Company size';
      if (!field || value == null || !String(value).trim()) continue;
      if (
        field === 'Final_Company_Score' &&
        (column !== field || !r.matchedBy.some((k) => row.domains.includes(k)))
      )
        continue;
      const list = (values[field] ??= []);
      if (!list.includes(value)) list.push(value);
    }
  }
  const scores = values.Final_Company_Score ?? [];
  const fit = scores.length === 1 && Number.isFinite(Number(scores[0])) ? Number(scores[0]) : null;
  return {
    fit,
    values,
    coverage: fields.filter((k) => values[k]).length,
    held: row.enrichment.filter((x) => x.review || x.reasons?.length).length,
  };
}
export function campaign(provider, data, row, index) {
  const { name, status, progressStats: p, id, campaign_url } = row.campaign;
  const counts =
    p && ['Pending', 'InProgress', 'Finished', 'Failed'].map((k) => p['totalUsers' + k]);
  const gap =
    counts?.every(Number.isFinite) && Number.isFinite(p.totalUsers)
      ? p.totalUsers - counts.reduce((x, y) => x + y, 0)
      : null;
  return {
    provider,
    name,
    status,
    id: id ?? null,
    key: provider + ':' + (id ?? data.asOf + ':' + index),
    url: campaign_url,
    at: data.asOf,
    partial: !!data.partial,
    gap,
    progress: p,
    stats: row.stats?.overallStats,
    verified: row.verifiedProspects,
  };
}
export function brief(event) {
  return {
    ...event,
    questions: [
      'What would make this conversation useful for you?',
      'What has changed since we last spoke, if anything?',
      'What should happen next, who will own it and by when?',
    ],
    evidence: event.id,
  };
}
export function decisions(data) {
  const { week, appointments, campaigns, accounts, inbound, calls, brain } = data;
  const items = [];
  const add = (type, key, title, reason, action, record, meta = '') =>
    items.push({ type, id: type + ':' + key, title, reason, action, record, meta });
  for (const r of appointments)
    add('Calendar', r.id, r.title, r.allDay ? 'All day' : r.start, 'Prepare call', r);
  for (const t of week.tasks)
    add(
      'Attio',
      t.id,
      t.links
        .map((l) => l.name)
        .filter(Boolean)
        .join(' · ') || t.content.slice(0, 65),
      t.content,
      'Review task',
      t,
      t.due || 'No due date',
    );
  for (const c of campaigns)
    add(
      'Demand',
      c.key,
      c.name,
      [
        c.status?.replaceAll('_', ' ').toLowerCase(),
        c.progress && c.progress.totalUsersFailed + ' failed',
        c.gap && c.gap + ' unaccounted for',
        c.partial && 'Partial read',
      ]
        .filter(Boolean)
        .join(' · '),
      'Review campaign',
      c,
      c.provider,
    );
  const signals = new Map();
  for (const a of accounts.rows) {
    add('Accounts', a.id, a.name, a.domains.join(', '), 'Inspect account', a);
    for (const s of a.signals) {
      if (!signals.has(s.id)) signals.set(s.id, { ...s, links: [] });
      signals.get(s.id).links.push(a.id);
    }
  }
  for (const s of [...signals.values()].sort((a, b) => b.at.localeCompare(a.at)))
    add(
      'ZYNT',
      s.id,
      s.title,
      s.links.length + ' account links · Subject unconfirmed',
      'Check evidence',
      s,
      s.at.slice(0, 10),
    );
  for (const l of inbound.leads)
    add(
      'Inbound',
      l.id,
      l.name || l.email || 'Unresolved submission',
      [l.stage, l.nextStep, l.origin].filter(Boolean).join(' · '),
      'Review inbound',
      l,
      l.at,
    );
  for (const c of calls)
    add('Calls', c.id, c.title, c.next || c.summary, 'Open transcript', c, c.provider);
  for (const f of brain.facts)
    add('Facts', f.id, f.contextTitle || f.context || f.kind, f.content, 'Inspect fact', f, f.kind);
  for (const r of brain.runs)
    add(
      'Runs',
      r.id,
      r.workflow.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase()),
      (r.current?.due && !r.ended ? 'Due ' + r.current.due + ' · ' : '') + r.brief,
      'Inspect run',
      r,
      r.paused ? 'Paused' : r.ended ? 'Ended' : r.open ? 'Open' : 'Recorded',
    );
  return items;
}
