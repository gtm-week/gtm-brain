import React, { useMemo } from 'react';
import {
  Database,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ListFilter,
  ArrowUpRight,
  ArrowDown,
  ArrowUp,
} from 'lucide-react';
import { fields, tableName, tableRows, visibleRows, newest, metrics } from './records.mjs';

const accountColumns = [
  ['name', 'Company', 'CRM'],
  ['fit', 'Fit', 'Clay'],
  ['coverage', 'Profile', 'Clay'],
  ['latest', 'Latest signal', 'ZYNT'],
  ['watch', 'Monitoring', 'ZYNT'],
  ['audit', 'Match audit', 'Clay'],
];
const campaignColumns = [
  ['name', 'Campaign', 'Provider'],
  ['status', 'Status', 'Provider'],
  ...metrics.map((k) => [k, k[0].toUpperCase() + k.slice(1)]),
];
const labels = {
  stage: 'Stage',
  coverage: 'Coverage',
  score: 'Fit score',
  missing: 'Missing field',
  audit: 'Diagnosis',
  issue: 'Exceptions',
  watch: 'Monitoring',
  table: 'Clay table',
  signal: 'Signal',
};
const dateOf = (r) => r?.data.observedAt || r?.data.occurredAt || r?.data.checkedAt;
const unique = (items) => [...new Set(items.flat().filter(Boolean))].sort();
const score = 'Final_Company_Score';
function Links({ rows, open }) {
  return rows.map((r) => (
    <button key={r.id} className="gb-link" onClick={() => open(r)}>
      {r.data.name || r.data.title || r.data.text || r.data.submissionId || r.id}
      <ArrowUpRight />
    </button>
  ));
}
function AccountDetails({ row: r, open, when, ctx }) {
  const d = r.record.data;
  return (
    <>
      <div className="rt-head">
        <div>
          <strong>{r.name}</strong>
          <small>
            {d.person} · {d.stage}
          </small>
        </div>
        <div className="gb-actions">
          <button onClick={() => ctx.go('inbound', { term: r.name })}>Inbound</button>
          <button onClick={() => ctx.go('meeting', { id: r.record.id })}>Prepare call</button>
          <button
            onClick={() => ctx.go('meeting', { id: r.latest?.id || r.record.id, edit: 'outbound' })}
          >
            Prepare outbound
          </button>
          {ctx.data.canReview && (
            <button onClick={() => ctx.go('private', { id: r.record.id })}>Private review</button>
          )}
          <button onClick={() => open(r.record)}>
            Open account <ArrowUpRight />
          </button>
        </div>
      </div>
      <div className="rt-columns">
        <div>
          <h3>Company · {r.attio ? 'Attio' : 'CRM'}</h3>
          {r.attio ? (
            <button className="gb-link" onClick={() => open(r.attio)}>
              {d.source} <ArrowUpRight />
            </button>
          ) : (
            <small>{d.source || 'Source unavailable'}</small>
          )}
          <small>CRM fit · {d.values?.fit_score ?? 'Unknown'}</small>
          <small>{when(dateOf(r.attio) || d.observedAt)}</small>
          <h3>Profile · Clay</h3>
          {[...fields, score].map((k) => {
            const values = r.values[k] || [];
            return (
              <div key={k} className="rt-field">
                <span>
                  {k === score ? 'Matched fit' : k}
                  {r.fieldRows[k].map((row) => (
                    <button
                      key={row.id}
                      className="gb-link"
                      onClick={() => open(row)}
                      aria-label={k + ' in ' + tableName(row.data) + ' row ' + row.data.row}
                    >
                      Row {row.data.row ?? row.data.sourceId}
                      <ArrowUpRight />
                    </button>
                  ))}
                </span>
                <b className={values.length > 1 ? 'rt-alert' : ''}>
                  {values.length > 1 ? 'Conflict · ' : ''}
                  {values.join(' / ') || (k === score && r.held ? 'Held' : 'Missing')}
                </b>
              </div>
            );
          })}
        </div>
        <div>
          <h3>Match evidence · Clay</h3>
          {!r.clay.length && <small>{r.facets.audit} · No matched row in this view.</small>}
          {r.clay.map(({ record, reasons, answers }) => (
            <div key={record.id}>
              <button className="gb-link" onClick={() => open(record)}>
                {tableName(record.data)} · row {record.data.row ?? 'unknown'} <ArrowUpRight />
              </button>
              <small className={reasons.length ? 'rt-alert' : ''}>
                {reasons.length ? 'Held · ' + reasons.join(', ') : 'Domain match · ' + r.domain}
              </small>
              <small>{when(dateOf(record))}</small>
              {Object.entries(answers).map(([k, v]) => (
                <small key={k}>
                  {k} · {v}
                </small>
              ))}
            </div>
          ))}
          <Links rows={r.cases} open={open} />
        </div>
        <div>
          <h3>Signals · ZYNT</h3>
          {r.monitoring ? (
            <button className="gb-link" onClick={() => open(r.monitoring)}>
              Monitoring · {r.watch} <ArrowUpRight />
            </button>
          ) : (
            <small>Monitoring unknown</small>
          )}
          <Links rows={r.signals} open={open} />
          {!r.signals.length && <small>No saved signal</small>}
          {r.linked.length > 0 && (
            <>
              <h3>Related signals</h3>
              <Links rows={r.linked} open={open} />
            </>
          )}
          {r.submissions.length > 0 && (
            <>
              <h3>Inbound</h3>
              <Links rows={r.submissions} open={open} />
            </>
          )}
          {r.campaigns.length > 0 && (
            <>
              <h3>Linked campaigns</h3>
              <Links rows={r.campaigns} open={open} />
            </>
          )}
          {r.calls.length > 0 && (
            <>
              <h3>Call history</h3>
              <Links rows={r.calls} open={open} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
function CampaignDetails({ row: r, open, when }) {
  const d = r.record.data,
    s = r.stats?.data;
  return (
    <>
      <div className="rt-head">
        <strong>{r.name}</strong>
        <button onClick={() => open(r.record)}>
          Open campaign <ArrowUpRight />
        </button>
      </div>
      <div className="rt-columns">
        <div>
          <h3>Audience & transfer</h3>
          <small>{d.audienceSource || 'Source unknown'}</small>
          <small>{d.transfer || 'Transfer unverified'}</small>
          <Links rows={r.evidence} open={open} />
          {r.account && (
            <>
              <h3>Linked account</h3>
              <Links rows={[r.account]} open={open} />
            </>
          )}
        </div>
        <div>
          <h3>Activity · {d.source}</h3>
          {s ? (
            <>
              <small>
                {s.start ? when(s.start) + ' to ' : ''}
                {when(dateOf(r.stats))}
              </small>
              <small>{s.text}</small>
              <Links rows={[r.stats]} open={open} />
            </>
          ) : (
            <small>No provider metrics saved</small>
          )}
        </div>
        <div>
          <h3>Workflow</h3>
          {r.run ? (
            <>
              <small>
                {r.run.data.state} · {r.run.data.error || r.run.data.step}
              </small>
              <Links rows={[r.run]} open={open} />
            </>
          ) : (
            <small>{d.run ? 'Run unavailable' : 'No linked run'}</small>
          )}
          {r.reviews.map((x) => (
            <button key={x.id} className="gb-link" onClick={() => open(x)}>
              Review completion <ArrowUpRight />
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
function SourceSummary({ records, rows, crm, open, when, expanded }) {
  const latest = (source) =>
    newest(records.filter((r) => r.kind === 'evidence' && r.data.source === source));
  const attio = latest('Attio'),
    clay = latest('Clay'),
    zynt = latest('ZYNT');
  const sources = [
    [attio ? 'Attio' : 'CRM', crm || attio, crm?.data.lastSuccess || dateOf(attio)],
    ['Clay', clay, dateOf(clay)],
    ['ZYNT', zynt, dateOf(zynt)],
  ];
  const held = rows.reduce((n, r) => n + r.held, 0);
  return (
    <>
      <div className="rt-summary">
        {sources.map(([name, r, at]) => (
          <span key={name}>
            <b>{name}</b> · {when(at)}
            {r === crm && crm && crm.data.state !== 'checked' && (
              <b className="rt-alert"> · {crm.data.state}</b>
            )}
          </span>
        ))}
      </div>
      {expanded && (
        <div className="rt-panel rt-columns">
          <div>
            <h3>Saved observations</h3>
            {sources.map(([name, r, at]) =>
              r ? (
                <button key={name} className="gb-link" onClick={() => open(r)}>
                  {name} · {when(at)} <ArrowUpRight />
                </button>
              ) : (
                <small key={name}>{name} · Unknown</small>
              ),
            )}
            <small>{crm?.data.gap}</small>
          </div>
          <div>
            <h3>Match audit</h3>
            <small>
              {rows.filter((r) => r.coverage === 4).length} complete profiles ·{' '}
              {rows.filter((r) => !r.clay.length).length} without a saved row · {held} held
            </small>
            <small>
              Coverage counts industry, company size, HQ country and annual revenue from matched
              Clay rows.
            </small>
          </div>
          <div>
            <h3>Fit score</h3>
            <small>
              Fit uses raw Final_Company_Score points from a verified domain match. Scores may
              exceed 100. Open a company to compare CRM and held values.
            </small>
          </div>
        </div>
      )}
    </>
  );
}
function accountCells(r, short) {
  return [
    <>
      <strong>{r.name}</strong>
      <small>{r.domain || 'Domain unavailable'}</small>
      <small>{[r.record.data.person, r.record.data.stage].filter(Boolean).join(' · ')}</small>
    </>,
    <strong className={r.disputed ? 'rt-alert' : ''}>
      {r.disputed ? 'Disputed' : (r.fit ?? '–')}
    </strong>,
    <>
      <span className="rt-meter">
        {fields.map((k) => (
          <i key={k} className={r.values[k] ? 'rt-filled' : ''} />
        ))}{' '}
        {r.coverage}/4
      </span>
      <small className={r.held ? 'rt-alert' : ''}>
        {r.conflicts.length ? 'Conflicting fields' : r.status}
      </small>
    </>,
    r.latest ? (
      <>
        {r.latest.data.title}
        <small>{short(dateOf(r.latest))}</small>
      </>
    ) : (
      <span className="rt-muted">No saved signal</span>
    ),
    r.watch,
    <span className={r.held ? 'rt-alert' : ''}>
      {r.audit === 'Withheld rows' ? r.held + ' held' : r.audit}
    </span>,
  ];
}
function campaignCells(r, short) {
  const d = r.record.data;
  return [
    <>
      <strong>{r.name}</strong>
      <small>
        {d.source} · {short(d.checkedAt || dateOf(r.stats))}
      </small>
    </>,
    <>
      <span className="rt-badge">{d.status || 'Unknown'}</span>
      <small>
        {r.run ? 'Run · ' + r.run.data.state : d.run ? 'Run unavailable' : 'No linked run'}
      </small>
    </>,
    ...metrics.map(
      (k) =>
        r[k] ?? (
          <span aria-label="Unavailable" className="rt-muted">
            –
          </span>
        ),
    ),
  ];
}
export default function RecordsTable({
  ctx,
  view,
  q,
  go,
  records,
  open,
  short,
  when,
  crm,
  list,
  heading,
}) {
  const signals = view === 'signals';
  const accounts = view !== 'campaigns';
  const rows = useMemo(
    () => tableRows(records, accounts).filter((r) => !signals || r.latest),
    [records, accounts, signals],
  );
  const cols = signals
    ? [...accountColumns.slice(0, 4), ['prepare', 'Prepare']]
    : accounts
      ? accountColumns
      : campaignColumns;
  const sources = q.sources === 'yes';
  const term = accounts ? q.filter : q.search;
  const keys = accounts ? Object.keys(labels) : ['provider', 'status'];
  const options = (k) => unique(rows.map((r) => r.facets[k]));
  const filters = Object.fromEntries(
    keys.map((k) => [k, q[k] || (k === 'stage' && q.state) || '']),
  );
  const active = Object.values(filters).filter(Boolean).length;
  const sort =
    cols.find(([k]) => k === q.sort && k !== 'prepare')?.[0] ||
    (signals ? 'latest' : accounts ? 'fit' : 'name');
  const dir =
    q.dir === 'asc'
      ? 1
      : q.dir === 'desc'
        ? -1
        : ['name', 'watch', 'status', 'audit'].includes(sort)
          ? 1
          : -1;
  const visible = visibleRows(rows, filters, term, sort, dir);
  const reviews = visible.flatMap((r) => r.reviews || []);
  const last = Math.max(1, Math.ceil(visible.length / 25)),
    page = Math.min(last, Math.max(1, parseInt(q.page, 10) || 1));
  function change(patch) {
    go(view, { ...q, ...patch }, true);
  }
  function filter(patch) {
    change({ expanded: '', page: '', state: '', ...patch });
  }
  function order(k) {
    filter({ sort: k, dir: k === sort ? (dir === 1 ? 'desc' : 'asc') : '' });
  }
  function select(k) {
    return (
      <label key={k}>
        {labels[k] || 'Status'}
        <select
          aria-label={labels[k] || 'Status'}
          value={filters[k]}
          onChange={(e) => filter({ [k]: e.target.value })}
        >
          <option value="">All</option>
          {options(k).map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="rt">
      <div className="rt-head">
        <h1>{signals ? 'Signals' : accounts ? 'Accounts' : 'Campaigns'}</h1>
        {accounts && (
          <button aria-expanded={sources} onClick={() => change({ sources: sources ? '' : 'yes' })}>
            <Database />
            Sources
          </button>
        )}
      </div>
      {accounts && <SourceSummary {...{ records, rows, crm, open, when }} expanded={sources} />}
      <div className="rt-tools">
        {!accounts && (
          <div className="rt-tabs">
            {['', ...options('provider')].map((v) => (
              <button
                key={v}
                aria-pressed={filters.provider === v}
                onClick={() => filter({ provider: v })}
              >
                {v || 'All campaigns'}
              </button>
            ))}
          </div>
        )}
        <input
          type="search"
          aria-label={accounts ? 'Search companies' : 'Search campaigns'}
          placeholder={accounts ? 'Filter companies or people' : 'Search campaigns'}
          value={term || ''}
          onChange={(e) => filter({ [accounts ? 'filter' : 'search']: e.target.value })}
        />
        {accounts ? (
          <button
            aria-expanded={!!q.filters}
            onClick={() => change({ filters: q.filters ? '' : 'yes' })}
          >
            <ListFilter />
            Filters{active ? ' · ' + active : ''}
          </button>
        ) : (
          select('status')
        )}
        <select aria-label="Sort by" value={sort} onChange={(e) => order(e.target.value)}>
          {cols
            .filter(([k]) => k !== 'prepare')
            .map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
        </select>
        <button aria-label="Reverse order" onClick={() => order(sort)}>
          {dir === 1 ? <ArrowUp /> : <ArrowDown />}
        </button>
        {(term || active > 0) && (
          <button
            className="gb-link"
            onClick={() =>
              filter({ ...Object.fromEntries(keys.map((k) => [k, ''])), filter: '', search: '' })
            }
          >
            Clear
          </button>
        )}
        <small role="status">
          {visible.length} of {rows.length} {accounts ? 'companies' : 'campaigns'}
        </small>
      </div>
      {accounts && q.filters && <div className="rt-panel rt-filters">{keys.map(select)}</div>}
      <div className="rt-box">
        <table aria-label={signals ? 'Signals' : accounts ? 'Accounts' : 'Campaigns'}>
          <thead>
            <tr>
              {cols.map(([k, label, source]) => (
                <th
                  key={k}
                  scope="col"
                  aria-sort={sort === k ? (dir === 1 ? 'ascending' : 'descending') : 'none'}
                >
                  {k === 'prepare' ? (
                    <span className="ds-prepare">Prepare</span>
                  ) : (
                    <button onClick={() => order(k)}>
                      <span>
                        {label}
                        {source && (
                          <small>
                            {k === 'name' && accounts && rows.length && rows.every((r) => r.attio)
                              ? 'Attio'
                              : source}
                          </small>
                        )}
                      </span>
                      {sort === k && (dir === 1 ? <ArrowUp /> : <ArrowDown />)}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.slice((page - 1) * 25, page * 25).map((r) => {
              const id = r.record.id,
                expanded = q.expanded === id;
              const toggle = () => change({ expanded: expanded ? '' : id });
              return (
                <React.Fragment key={id}>
                  <tr className="rt-row" data-expanded={expanded} onClick={toggle}>
                    {(signals
                      ? [
                          ...accountCells(r, short).slice(0, 4),
                          <button
                            className="ds-outbound"
                            onClick={(e) => {
                              e.stopPropagation();
                              go('meeting', { id: r.latest.id, edit: 'outbound' });
                            }}
                          >
                            Prepare outbound <ArrowUpRight />
                          </button>,
                        ]
                      : accounts
                        ? accountCells(r, short)
                        : campaignCells(r, short)
                    ).map((cell, i) => (
                      <td key={i} data-label={cols[i][1] + (cols[i][2] ? ' · ' + cols[i][2] : '')}>
                        {i === 0 ? (
                          <button
                            aria-label={'Details for ' + r.name}
                            aria-expanded={expanded}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle();
                            }}
                          >
                            {expanded ? <ChevronDown /> : <ChevronRight />}
                            <span>{cell}</span>
                          </button>
                        ) : (
                          cell
                        )}
                      </td>
                    ))}
                  </tr>
                  {expanded && (
                    <tr className="rt-detail">
                      <td colSpan={cols.length}>
                        {accounts ? (
                          <AccountDetails row={r} {...{ open, when, ctx }} />
                        ) : (
                          <CampaignDetails row={r} {...{ open, when }} />
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {!visible.length && <p>No matching {accounts ? 'companies' : 'campaigns'} in this view.</p>}
      </div>
      <div className="rt-foot">
        <small>
          {accounts
            ? 'Saved profiles · 25 per page'
            : 'A dash means unavailable. Provider counts and workflow results are reported separately.'}
        </small>
        <button
          aria-label="Previous page"
          disabled={page === 1}
          onClick={() => change({ page: String(page - 1), expanded: '' })}
        >
          <ChevronLeft />
        </button>
        <small>
          Page {page} of {last}
        </small>
        <button
          aria-label="Next page"
          disabled={page === last}
          onClick={() => change({ page: String(page + 1), expanded: '' })}
        >
          <ChevronRight />
        </button>
      </div>
      {!accounts && reviews.length > 0 && (
        <>
          {heading('Completion & capacity', reviews.length)}
          {list(reviews)}
        </>
      )}
      {signals && (
        <>
          <h2>Related signals</h2>
          <small>
            These events have context on an account. The linked account is not a verified subject.
          </small>
          {list(
            records.filter(
              (r) =>
                r.kind === 'signal' &&
                !rows.some((x) => x.signals.includes(r)) &&
                [r.data.title, r.data.text, ctx.get(r.account_id)?.data.name]
                  .join(' ')
                  .toLowerCase()
                  .includes((term || '').toLowerCase()),
            ),
          )}
        </>
      )}
    </div>
  );
}
