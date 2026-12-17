import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ArrowRight, Plus, ChevronRight, Clock3, Search, Check } from 'lucide-react';
import { tableRows } from './records.mjs';
import { runStatus } from '../../../plugins/gtm-brain/lib/activity.mjs';
import { brief } from '../operations/model.mjs';

const title = (r) => r?.data.title || r?.data.name || r?.data.submissionId || r?.data.text || r?.id;
const need = (r) => r?.data.answers?.request || r?.data.text || r?.data.reason;
const contains = (text, ...parts) =>
  parts
    .join(' ')
    .toLowerCase()
    .includes((text || '').trim().toLowerCase());
const latest = (a, b) =>
  String(b.data.occurredAt || b.data.start || b.data.at || b.updated_at).localeCompare(
    String(a.data.occurredAt || a.data.start || a.data.at || a.updated_at),
  );
const labels = {
  assign: 'Assign owner',
  book: 'Record booking',
  prepare: 'Prepare call',
  missed: 'Report missed call',
  notes: 'Save notes',
  proposal: 'Save proposal draft',
  review: 'Mark reviewed',
  outbound: 'Save outbound draft',
  request: 'Save request',
};
export function useDeskAction({ native, request, company, project, api, refresh, setNotice }) {
  const pending = useRef(false),
    retry = useRef(null);
  const [saving, setSaving] = useState(false);
  const token = () => document.querySelector('meta[name=gtm-brain-edit]').content;
  async function call(input, key) {
    const archive = input.action === 'transcript';
    if (!native && archive) return request(api + 'archive/' + input.target);
    return request(native ? '/desk-action' : api + 'desk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(native ? { 'X-GTM-Brain-Token': token() } : { 'Idempotency-Key': key }),
      },
      body: JSON.stringify(native ? { company: company.id, project, input, key } : input),
    });
  }
  async function save(input) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setNotice('');
    let receipt;
    try {
      const bytes = new TextEncoder().encode(JSON.stringify([company.id, project, input]));
      const digest = String(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
      const key = retry.current?.digest === digest ? retry.current.key : crypto.randomUUID();
      receipt = { key, digest };
      const result = await call(input, key);
      retry.current = null;
      await refresh();
      setNotice(
        input.action === 'private'
          ? 'Saved privately on this device.'
          : 'Saved. No external action taken.',
      );
      return result;
    } catch (e) {
      retry.current = !e.status || e.status >= 500 ? receipt : null;
      setNotice(retry.current ? 'Confirmation unavailable. Retry the same save.' : e.message);
      if (!retry.current) await refresh();
    } finally {
      setSaving(false);
      pending.current = false;
    }
  }
  return { saving, save, call };
}

function Tabs({ items, selected, change }) {
  return (
    <div className="gb-tabs">
      {items.map(([id, text, count]) => (
        <button type="button" key={id} onClick={() => change(id)} aria-pressed={selected === id}>
          {text}
          {count != null && <span>{count}</span>}
        </button>
      ))}
    </div>
  );
}
function SearchBox({ placeholder, value, change }) {
  return (
    <label className="ds-find">
      <Search />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value || ''}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
export function queue(ctx) {
  const { records, get, of } = ctx;
  return records
    .filter((r) => r.kind === 'request' || r.kind === 'submission')
    .sort(latest)
    .map((source) => {
      const d = source.data,
        a = get(source.account_id);
      const run = of('run').find((r) => r.data.submission === source.id);
      const handoff = run?.data.handoffs?.map(get).find((w) => w && w.data.kind !== 'stop-review');
      const work = of('preparation').find((r) => r.data.sourceId === source.id);
      const owner = work?.data.owner || handoff?.data.owner;
      const ambiguous =
        !a || a.data.identity !== 'verified' || (d.identity && d.identity !== 'verified');
      const readOnly = source.kind === 'submission' && d.mode !== 'live';
      const stage = ambiguous
        ? 'Match review'
        : readOnly
          ? d.mode === 'history'
            ? 'History'
            : 'Quarantined'
          : work?.data.stage || (owner ? 'Assigned' : 'Needs owner');
      return {
        source,
        work,
        a,
        run,
        handoff,
        owner,
        ambiguous,
        readOnly,
        stage,
        buyer: d.buyer || a?.data.person || d.submissionId || 'Unresolved buyer',
      };
    });
}
export const nextAction = (s) =>
  ({
    'Needs owner': 'Assign owner',
    Assigned: 'Record booking',
    Scheduled: 'Prepare call',
    Prepared: 'Open brief',
    'Missed call': 'Reschedule',
    'Notes saved': 'Review notes',
    'Proposal draft': 'Review proposal',
    'Reviewed internally': 'Open proposal',
    History: 'View history',
    Quarantined: 'Check timing',
    'Match review': 'Check identity',
  })[s] || 'Open request';

function Inbound({ ctx }) {
  const { q, go, of, actor, who, short, open, save, saving, data, controls } = ctx;
  const rows = queue(ctx),
    work = of('work').filter((x) => ['open', 'waiting'].includes(x.data.status));
  const categories = {
    all: rows,
    forms: rows.filter((x) => x.source.kind === 'submission'),
    unassigned: rows.filter((x) => x.stage === 'Needs owner'),
    mine: rows.filter((x) => x.owner === actor.id),
    waiting: rows.filter((x) => ['Assigned', 'Missed call'].includes(x.stage)),
    match: rows.filter((x) => x.ambiguous),
    tasks: work,
  };
  const selected = Object.hasOwn(categories, q.group) ? q.group : 'all';
  const update = (patch) => go('inbound', { ...q, ...patch }, true);
  const filtered =
    selected === 'tasks'
      ? work.filter((w) =>
          contains(q.term, title(w), who(w.data.owner), title(ctx.get(w.account_id))),
        )
      : categories[selected].filter((x) =>
          contains(
            q.term,
            x.buyer,
            title(x.a),
            who(x.owner),
            need(x.source),
            x.stage,
            x.source.id,
            x.source.data.submissionId,
          ),
        );
  return (
    <>
      <div className="rt-head">
        <h1>Inbound</h1>
        {data.canPrepare && (
          <button className="gb-primary" onClick={() => update({ new: q.new ? '' : 'yes' })}>
            <Plus />
            New request
          </button>
        )}
      </div>
      {q.new && data.canPrepare && (
        <form
          className="gb-edit"
          onSubmit={async (e) => {
            e.preventDefault();
            const { target, buyer, text } = Object.fromEntries(new FormData(e.currentTarget));
            const result = await save({
              action: 'request',
              target,
              buyer,
              text,
              revision: ctx.get(target).revision,
            });
            if (result) update({ new: '', term: '', group: 'all' });
          }}
        >
          <h3>Record an inbound request</h3>
          <div className="gb-actions">
            <label>
              Company
              <select name="target" required>
                <option value="">Select a company</option>
                {of('account')
                  .filter((a) => a.data.identity === 'verified')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {title(a)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Buyer
              <input name="buyer" required maxLength={150} />
            </label>
          </div>
          <label>
            Original request
            <textarea name="text" required maxLength={4000} />
          </label>
          <small>Team entry only. No form event or email will be sent.</small>
          <button className="gb-primary" disabled={saving}>
            Save request
          </button>
        </form>
      )}
      <div className="rt-tools">
        <Tabs
          items={Object.entries(categories).map(([k, v]) => [
            k,
            {
              all: 'All requests',
              forms: 'Forms',
              unassigned: 'Unassigned',
              mine: 'Mine',
              waiting: 'Awaiting meeting',
              match: 'Match review',
              tasks: 'Open tasks',
            }[k],
            v.length,
          ])}
          selected={selected}
          change={(group) => update({ group })}
        />
        <SearchBox
          placeholder="Search requests"
          value={q.term}
          change={(term) => update({ term })}
        />
      </div>
      {selected === 'tasks' ? (
        filtered.map((r) => (
          <div key={r.id} className="gb-panel">
            <button className="gb-title" onClick={() => open(r)}>
              {title(r)}
            </button>
            <small>
              {who(r.data.owner)} · {short(r.data.dueAt)}
            </small>
            {controls(r)}
          </div>
        ))
      ) : (
        <div className="rt-box">
          <table aria-label="Inbound requests">
            <thead>
              <tr>
                {['Buyer', 'Status', 'Received', 'Meeting', 'Owner', 'Next step'].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((x) => {
                const { source, a, owner, stage, work, buyer } = x;
                const enter = () => (x.ambiguous ? open(source) : go('meeting', { id: source.id }));
                return (
                  <tr className="rt-row" key={source.id} onClick={enter}>
                    <td>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          enter();
                        }}
                      >
                        <span>
                          <strong>{buyer}</strong>
                          <small>{title(a) || 'Match unresolved'}</small>
                        </span>
                      </button>
                    </td>
                    <td data-label="Status">
                      <span
                        className={
                          'ds-status ' +
                          (stage === 'Needs owner' || stage === 'Missed call' || x.ambiguous
                            ? 'waiting'
                            : work?.data.start
                              ? 'ready'
                              : '')
                        }
                      >
                        {stage}
                      </span>
                    </td>
                    <td data-label="Received">{short(source.data.occurredAt)}</td>
                    <td data-label="Meeting">
                      {work?.data.start ? short(work.data.start) : 'Not recorded'}
                    </td>
                    <td data-label="Owner">{who(owner)}</td>
                    <td data-label="Next step">
                      {nextAction(stage)} <ArrowRight />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!filtered.length && <p>No matching work in this view.</p>}
    </>
  );
}

function Trail({ ctx, events }) {
  return (
    <div className="ds-trail">
      {events.map((e, i) => (
        <div key={i}>
          <strong>{e.step || labels[e.action] || e.state || e.action}</strong>
          <small>
            {[
              e.stage || e.state,
              e.actor && ctx.who(e.actor),
              ctx.short(e.at || e.created_at),
              e.start && 'Booked for ' + ctx.short(e.start),
              e.revision && 'r' + e.revision,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
          {e.text && <p>{e.text}</p>}
        </div>
      ))}
    </div>
  );
}

function EditStep({ ctx, source, work, owner, action, cancel }) {
  const { data, who, save, saving, actor, zone, instant, stamp } = ctx;
  const [revision] = useState(work?.revision || 0),
    d = work?.data || {};
  const [error, setError] = useState('');
  const initial = { prepare: d.prep, proposal: d.proposal, notes: d.notes, outbound: d.outbound }[
    action
  ];
  return (
    <form
      className="gb-edit"
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const body = Object.fromEntries(new FormData(e.currentTarget));
        try {
          if (action === 'book') body.start = instant(body.start, zone);
          if (await save({ target: source.id, revision, action, ...body })) cancel();
        } catch (err) {
          setError(err.message);
        }
      }}
    >
      <h3>{labels[action]}</h3>
      {action === 'assign' ? (
        <label>
          Preparation owner
          <select name="owner" defaultValue={owner || actor.id}>
            {data.roster
              .filter((m) => actor.role === 'engineer' || m.id === actor.id)
              .map((m) => (
                <option value={m.id} key={m.id}>
                  {who(m.id)}
                </option>
              ))}
          </select>
          <small>Task and deal ownership stay unchanged.</small>
        </label>
      ) : action === 'book' ? (
        <>
          <label>
            Confirmed meeting · {zone}
            <input
              type="datetime-local"
              name="start"
              defaultValue={d.start && d.attendance !== 'missed' ? stamp(d.start, zone) : ''}
              required
            />
          </label>
          <label>
            Booking evidence
            <input required name="proof" maxLength={4000} />
          </label>
          <small>
            Records the confirmed time without sending a calendar invitation. Rescheduling reopens
            preparation.
          </small>
        </>
      ) : action === 'review' ? (
        <p>Mark this version as reviewed internally. Nothing will be sent.</p>
      ) : (
        <>
          {action === 'notes' && (
            <label className="ds-confirm">
              <input type="checkbox" name="attendance" value="attended" required />I confirm the
              buyer attended this call.
            </label>
          )}
          <label>
            {
              {
                prepare: 'Meeting brief',
                missed: 'What happened at the scheduled time?',
                notes: 'Call notes',
                proposal: 'Internal proposal',
                outbound: 'Outbound draft',
              }[action]
            }
            <textarea name="text" maxLength={4000} required rows={6} defaultValue={initial || ''} />
          </label>
          <small>
            {action === 'missed'
              ? 'The owner keeps this request until a new meeting is confirmed. No message will be sent.'
              : 'Visible to the team. No email, enrollment or CRM update.'}
          </small>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="gb-actions">
        <button className="gb-primary" disabled={saving}>
          {labels[action]}
        </button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Meeting({ ctx }) {
  const { q, get, of, go, who, when, actor, open, data, now, controls } = ctx;
  const [edit, setEdit] = useState(q.edit || '');
  const source = get(q.id);
  if (!source) return <p>Source unavailable.</p>;
  const booking = source.kind === 'appointment',
    signal = source.kind === 'signal';
  const a = source.kind === 'account' ? source : get(source.account_id);
  const req = queue(ctx).find((r) => r.source.id === source.id);
  const work = of('preparation').find((w) => w.data.sourceId === source.id);
  const d = booking ? source.data : work?.data || {};
  const owner = d.owner || d.host || req?.owner,
    stage = booking ? d.status : req?.stage || d.stage || 'Not started';
  const canEdit =
    data.canPrepare &&
    !booking &&
    a &&
    !req?.ambiguous &&
    (!signal || source.data.subjectAccount === a.id) &&
    !req?.readOnly &&
    (actor.role === 'engineer' || !owner || owner === actor.id);
  const past = d.start && Date.parse(d.start) <= Date.parse(now);
  const missed = d.attendance === 'missed';
  const profile = tableRows(ctx.records, true).find((r) => r.record.id === a?.id);
  const action = !owner
    ? 'assign'
    : !d.start || missed
      ? 'book'
      : !d.prep
        ? 'prepare'
        : !past
          ? ''
          : !d.notes || !d.attendance
            ? 'notes'
            : !d.proposal
              ? 'proposal'
              : !d.reviewedAt && actor.role === 'engineer'
                ? 'review'
                : '';
  const step = (key, text) =>
    canEdit &&
    key && (
      <button className={action === key ? 'gb-primary' : ''} onClick={() => setEdit(key)}>
        {text || labels[key]}
      </button>
    );
  const latestCall = of('outcome')
    .filter((r) => r.account_id === a?.id)
    .sort(latest)[0];
  return (
    <>
      <div className="rt-head">
        <div>
          <h1>{title(a) || title(source)}</h1>
          <p>
            {req?.buyer || a?.data.person} · {stage}
          </p>
        </div>
        <div className="gb-actions">
          {a && (
            <button onClick={() => open(a)}>
              Open account <ArrowUpRight />
            </button>
          )}
          {data.canReview && (
            <button onClick={() => go('private', { id: source.id })}>Private review</button>
          )}
        </div>
      </div>
      <div className="gb-grid">
        <section>
          <div className="gb-panel">
            <h3>{signal ? 'Signal' : 'Original request'}</h3>
            <p>
              {signal && title(source)}
              {signal && ' · '}
              {need(source) || d.proof || 'No linked request.'}
            </p>
            <div className="gb-actions">
              <button className="gb-link" onClick={() => open(source)}>
                Source record <ArrowUpRight />
              </button>
              {req?.run && (
                <button className="gb-link" onClick={() => go('runs', { id: req.run.id })}>
                  Inspect run
                </button>
              )}
              {req?.handoff && (
                <button className="gb-link" onClick={() => open(req.handoff)}>
                  Assigned task
                </button>
              )}
            </div>
          </div>
          {edit && canEdit && (
            <EditStep
              key={edit}
              {...{ ctx, source, work, owner, action: edit, cancel: () => setEdit('') }}
            />
          )}
          {signal || d.outbound || source.kind === 'account' ? (
            <div className="gb-panel">
              <h3>Outbound preparation</h3>
              <p>
                {d.outbound ||
                  'Check the source, relationship and current eligibility before drafting.'}
              </p>
              {step('outbound', d.outbound ? 'Edit outbound draft' : 'Prepare outbound')}
              {signal && ctx.evidence(source)}
            </div>
          ) : null}
          <div className="gb-panel">
            <h3>Meeting brief</h3>
            <p>{d.start ? when(d.start) : 'No confirmed meeting recorded.'}</p>
            <small>{d.proof || d.origin}</small>
            {d.prep && <p>{d.prep}</p>}
            {latestCall && (
              <>
                <h3>Last reported call</h3>
                <p>{latestCall.data.text}</p>
                <button className="gb-link" onClick={() => go('calls', { id: latestCall.id })}>
                  Open call
                </button>
              </>
            )}
            <h3>Battlecard</h3>
            <ol>
              {req && need(source) && (
                <li>
                  Confirm the request in {req.buyer}’s words. “{need(source)}”
                </li>
              )}
              {brief({}).questions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ol>
            <div className="gb-actions">
              {step(action, missed ? 'Reschedule' : null)}
              {past && !d.notes && !missed && step('missed')}
              {d.start && !d.notes && !missed && step('book', 'Reschedule')}
              {d.prep && !d.notes && !missed && step('prepare', 'Edit prep')}
              {booking && d.status === 'confirmed' && d.retention === 'stored' && (
                <button onClick={() => go('calls', { id: source.id, pane: 'transcript' })}>
                  Open transcript
                </button>
              )}
            </div>
          </div>
          {d.notes && (
            <div className="gb-panel">
              <h3>Call notes</h3>
              <p>{d.notes}</p>
              {d.notesBy && (
                <small>
                  {who(d.notesBy)} · {when(d.notesAt)}
                </small>
              )}
              {!d.proposal && step('notes', 'Edit notes')}
            </div>
          )}
          {d.proposal && (
            <div className="gb-panel">
              <h3>Proposal · {d.reviewedAt ? 'Reviewed internally' : 'Draft'}</h3>
              <p>{d.proposal}</p>
              {d.attendance === 'attended' && step('proposal', 'Edit proposal')}
            </div>
          )}
        </section>
        <section>
          <div className="gb-panel">
            <h3>Preparation owner</h3>
            <p>{who(owner)}</p>
            {owner && actor.role === 'engineer' && step('assign', 'Reassign')}
            <small>Deal owner · {who(a?.data.dealOwner)}</small>
          </div>
          {d.start && (
            <div className="gb-panel">
              <h3>Meeting status</h3>
              <p>{booking ? 'Calendar · ' + d.status : 'Booking confirmed by the team'}</p>
              <p>
                {missed
                  ? 'Missed call. Confirm a new time to resume preparation.'
                  : d.attendance === 'attended'
                    ? 'Attendance reported by ' + who(d.notesBy)
                    : 'Attendance unconfirmed'}
              </p>
              {booking && (
                <p>
                  {{
                    stored: 'Transcript stored',
                    revoked: 'Transcript retention revoked',
                    review: 'Earlier recording held for review',
                    failed: 'Transcript import failed',
                    unavailable: 'Transcript provider unavailable',
                    absent: 'No recording reported',
                    partial: 'Partial transcript. Full text unavailable.',
                    multiple: 'Recording spans several calls. Review required.',
                  }[d.captureIssue || d.retention] || 'Transcript status unknown'}
                </p>
              )}
              {d.notes && <p>No transcript linked. These notes are a team report.</p>}
              {d.proposal && (
                <>
                  <p>
                    {d.reviewedAt
                      ? 'Reviewed by ' + who(d.reviewedBy) + ' · ' + when(d.reviewedAt)
                      : 'Awaiting engineer review'}
                  </p>
                  <p>Delivery unverified · CRM update unverified</p>
                </>
              )}
            </div>
          )}
          {a && (
            <div className="gb-panel">
              <h3>Account evidence</h3>
              <p>
                {[
                  a.data.stage,
                  a.data.industry,
                  a.data.employees && a.data.employees + ' employees',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <small>
                Clay fit · {profile?.disputed ? 'Disputed' : (profile?.fit ?? 'Unknown')} ·{' '}
                {profile?.coverage}/4 fields
              </small>
              <button
                className="gb-link"
                onClick={() => go('accounts', { expanded: a.id, filter: '' })}
              >
                Inspect source rows <ArrowRight />
              </button>
            </div>
          )}
          {work && (
            <>
              <h2>History</h2>
              <Trail ctx={ctx} events={d.events || []} />
            </>
          )}
          {booking && (
            <small>
              Booking r{source.revision} · {when(d.preparedAt)}
            </small>
          )}
        </section>
      </div>
    </>
  );
}
function Transcript({ entry, ctx }) {
  const [segments, set] = useState(null),
    [term, find] = useState('');
  const { call } = ctx;
  useEffect(() => {
    let active = true;
    call({ action: 'transcript', target: entry.id }, crypto.randomUUID())
      .then((d) => {
        if (active) set(d.segments);
      })
      .catch(() => {
        if (active) set([]);
      });
    return () => {
      active = false;
    };
  }, [entry.id, entry.revision]);
  if (!segments) return <p>Checking transcript access…</p>;
  if (!segments.length) return <p>Transcript unavailable.</p>;
  const visible = segments.filter(([, speaker, text]) => contains(term, speaker, text));
  return (
    <>
      <div className="gb-line">
        <SearchBox placeholder="Find exact words" value={term} change={find} />
        <small>
          {visible.length} of {segments.length} turns · Transcript only
        </small>
      </div>
      {visible.map(([at, speaker, text], i) => (
        <div className="ds-turn" key={i}>
          <div className="gb-line">
            <strong>{speaker}</strong>
            <small>
              {Math.floor(at / 60)}:{String(Math.floor(at % 60)).padStart(2, '0')}
            </small>
          </div>
          <p>{text}</p>
        </div>
      ))}
      {!visible.length && <p>No matching transcript turns.</p>}
    </>
  );
}
function Split({ ctx, entries, label, render, details }) {
  const { q, go, view } = ctx;
  const matches = entries.filter((r) =>
    contains(
      q.term,
      title(r),
      r.id,
      r.data.text,
      r.data.state,
      r.data.step,
      r.data.error,
      ctx.who(r.data.owner || r.data.author),
      title(ctx.get(r.account_id)),
      ctx.get(r.account_id)?.data.person,
    ),
  );
  const selected = q.id
    ? matches.find((r) => r.id === q.id)
    : (label === 'runs' && matches.find((r) => r.kind === 'run' && r.events?.length)) || matches[0];
  return (
    <div className="ds-split">
      <section>
        <SearchBox
          placeholder={'Search ' + label}
          value={q.term}
          change={(term) => go(view, { ...q, term, id: '', pane: '' }, true)}
        />
        <div className="ds-picker">
          {matches.map((r) => (
            <button
              key={r.id}
              aria-pressed={selected?.id === r.id}
              onClick={() => go(view, { ...q, id: r.id, pane: '' }, true)}
            >
              {render(r)}
            </button>
          ))}
        </div>
        {!matches.length && <p>No matching {label}.</p>}
      </section>
      <section key={selected?.id}>
        {selected ? details(selected) : <p>Choose an available record.</p>}
      </section>
    </div>
  );
}
function Calls({ ctx }) {
  const { q, get, go, open, records, when, short, who, controls } = ctx;
  const entries = records
    .filter(
      (r) =>
        r.kind === 'outcome' ||
        (r.kind === 'appointment' &&
          r.data.status === 'confirmed' &&
          r.data.retention === 'stored') ||
        (r.kind === 'preparation' && r.data.notes) ||
        (r.kind === 'evidence' && r.data.source === 'Call report'),
    )
    .sort(latest);
  function count(kind, label) {
    const n = entries.filter((r) => r.kind === kind).length;
    return n + ' ' + label + (n === 1 ? '' : 's');
  }
  const name = (r) =>
    [
      title(get(r.account_id)),
      r.data.buyer ||
        (r.kind === 'preparation' && get(r.data.sourceId)?.data.buyer) ||
        get(r.account_id)?.data.person,
    ]
      .filter(Boolean)
      .join(' · ');
  const kind = (r) =>
    r.kind === 'appointment'
      ? 'Transcript'
      : r.kind === 'preparation'
        ? 'Meeting notes'
        : r.data.kind || 'Call report';
  const date = (r) => r.data.occurredAt || r.data.start || r.data.at;
  function details(r) {
    const archive = r.kind === 'appointment',
      d = r.data;
    const pane = q.pane === 'transcript' && !archive ? 'overview' : q.pane || 'overview';
    const related = records.filter((x) => x.account_id === r.account_id);
    const next = related.filter(
      (x) => x.kind === 'work' && ['open', 'waiting'].includes(x.data.status),
    );
    const buyer =
      r.kind === 'preparation'
        ? get(d.sourceId)
        : related
            .filter(
              (x) =>
                x.kind === 'submission' ||
                (x.kind === 'request' && x.data.buyer === get(r.account_id)?.data.person),
            )
            .sort(latest)[0];
    const a = get(r.account_id);
    return (
      <>
        <small>
          {when(date(r))} · {who(d.notesBy || d.author || d.host || d.owner)} · {kind(r)}
        </small>
        <h2>{name(r)}</h2>
        <Tabs
          items={[
            ['overview', 'Overview'],
            ...(archive ? [['transcript', 'Transcript']] : []),
            ['next', 'Next call prep'],
          ]}
          selected={pane}
          change={(pane) => go('calls', { ...q, id: r.id, pane }, true)}
        />
        {pane === 'transcript' ? (
          <Transcript key={r.revision} entry={r} ctx={ctx} />
        ) : (
          <>
            <h3>{pane === 'next' ? 'Start with the last conversation' : kind(r)}</h3>
            <p>
              {d.notes ||
                d.text ||
                d.summary ||
                'See the timestamped transcript for exact wording.'}
            </p>
            <small>{d.verification || d.source || d.origin}</small>
            {pane === 'next' && (
              <>
                <h3>Verify before the call</h3>
                {next.length ? ctx.list(next) : <p>No open commitments in this view.</p>}
                <h3>Question to ask</h3>
                <p>
                  {buyer && ['request', 'submission'].includes(buyer.kind) && need(buyer)
                    ? 'You asked about “' + need(buyer) + '” What has changed since then?'
                    : brief({}).questions[1]}
                </p>
                {buyer && (
                  <button className="gb-link" onClick={() => open(buyer)}>
                    {buyer.kind === 'request' || buyer.kind === 'submission'
                      ? 'Original request'
                      : 'Source record'}{' '}
                    <ArrowUpRight />
                  </button>
                )}
              </>
            )}
            {pane === 'overview' && (
              <>
                {ctx.evidence(r)}
                <button className="gb-link" onClick={() => open(r)}>
                  Inspect original record <ArrowUpRight />
                </button>
              </>
            )}
            <div className="gb-actions">
              {a && <button onClick={() => open(a)}>Open account</button>}
              <button
                onClick={() =>
                  go('meeting', {
                    id:
                      d.sourceId && r.kind === 'preparation' ? d.sourceId : archive ? r.id : a?.id,
                  })
                }
              >
                Open brief
              </button>
              {ctx.data.canReview && (
                <button onClick={() => go('private', { id: r.id })}>Private review</button>
              )}
            </div>
          </>
        )}
      </>
    );
  }
  return (
    <>
      <h1>Calls</h1>
      <p>
        {count('appointment', 'transcript')} · {count('outcome', 'rep report')} ·{' '}
        {count('preparation', 'meeting note')}
      </p>
      <Split
        ctx={ctx}
        entries={entries}
        label="calls"
        render={(r) => (
          <span>
            <strong>{name(r)}</strong>
            <small>
              {short(date(r))} · {kind(r)}
            </small>
          </span>
        )}
        details={details}
      />
    </>
  );
}
function Runs({ ctx }) {
  const { now, get, open, who, q, go, when, short, records, description, controls } = ctx;
  const jobs = records
    .filter((r) => ['run', 'occurrence', 'preparation'].includes(r.kind))
    .sort((a, b) =>
      (b.data.expectedAt || b.data.at || b.updated_at).localeCompare(
        a.data.expectedAt || a.data.at || a.updated_at,
      ),
    );
  const state = (r) => (r.kind === 'preparation' ? r.data.stage : runStatus(r, now));
  const name = (r) =>
    r.data.title || (r.data.submission ? 'Inbound · ' + (title(get(r.account_id)) || r.id) : r.id);
  function details(r) {
    const d = r.data,
      source = get(d.submission || d.sourceId);
    const events = d.events || r.events || [];
    return (
      <>
        <small>
          {r.id} · r{r.revision}
        </small>
        <h2>{name(r)}</h2>
        <div className="gb-line">
          <span className="ds-status">{state(r)}</span>
          <button onClick={() => open(r)}>
            Inspect record <ArrowUpRight />
          </button>
        </div>
        <p>{r.kind === 'preparation' ? who(d.owner) : description(r)}</p>
        {ctx.evidence(r)}
        <div className="gb-actions">
          {source && (
            <button onClick={() => go('meeting', { id: source.id })}>
              Open work <ArrowRight />
            </button>
          )}
          {r.account_id && <button onClick={() => open(get(r.account_id))}>Account</button>}
        </div>
        <h2>Event history</h2>
        {source && (
          <button className="gb-link" onClick={() => open(source)}>
            {short(source.data.occurredAt)} · {title(source)} <ArrowUpRight />
          </button>
        )}
        {events.length ? (
          <Trail events={events} ctx={ctx} />
        ) : (
          <p>
            {d.expectedAt ? 'Expected ' + when(d.expectedAt) : 'No execution history available'}
          </p>
        )}
        {d.error && <p>{d.error}</p>}
        {!!d.handoffs?.length && ctx.list(d.handoffs.map(get).filter(Boolean))}
      </>
    );
  }
  return (
    <>
      <h1>Runs</h1>
      <p>Execution & schedule · {jobs.length} records</p>
      <Split
        ctx={ctx}
        entries={jobs}
        label="runs"
        render={(r) => (
          <span>
            <strong>{name(r)}</strong>
            <small>
              {state(r)} · {short(r.data.expectedAt || r.data.at || r.updated_at)}
            </small>
          </span>
        )}
        details={details}
      />
    </>
  );
}
function Sources({ ctx }) {
  const { records, open, when, of, go } = ctx;
  const groups = new Map();
  for (const r of records) {
    if (
      ![
        'evidence',
        'campaign',
        'signal',
        'request',
        'submission',
        'outcome',
        'appointment',
      ].includes(r.kind)
    )
      continue;
    const name =
      {
        submission: 'Form history',
        outcome: 'Call reports',
        appointment: 'Calendar',
        request: 'Team entry',
      }[r.kind] || r.data.source;
    if (!name) continue;
    const source =
      String(name).toLowerCase() === 'zynt'
        ? 'ZYNT'
        : name === 'Call report'
          ? 'Call reports'
          : name;
    if (!groups.has(source)) groups.set(source, []);
    groups.get(source).push(r);
  }
  const roles = {
    Attio: 'Company identities and domains',
    CRM: 'Saved contact and deal evidence',
    Clay: 'Profile fields, fit and match evidence',
    ZYNT: 'Monitoring and dated signals',
    HeyReach: 'Campaign audience and message activity',
    Woodpecker: 'Campaigns and saved audience sizes',
    Calendar: 'Confirmed meetings and retained calls',
    'Call reports': 'Outcomes reported by teammates',
    'Form history': 'Original submissions',
    'Team entry': 'Requests recorded by teammates',
  };
  return (
    <>
      <h1>Sources</h1>
      <p>Latest visible records and the checks that establish coverage.</p>
      <h2>Refresh health</h2>
      {ctx.list(of('coverage'))}
      <h2>What each tool supplies</h2>
      <div className="gb-group">
        {[...groups]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, rows]) => {
            const date = (r) =>
              r.data.observedAt || r.data.checkedAt || r.data.occurredAt || r.data.preparedAt;
            const last = rows.map(date).filter(Boolean).sort().at(-1);
            return (
              <details key={name} className="ds-provider">
                <summary>
                  <strong>{name}</strong>
                  <span>{roles[name] || 'Saved evidence'}</span>
                  <small>
                    {last ? when(last) : 'Time unknown'} · {rows.length}{' '}
                    {rows.length === 1 ? 'record' : 'records'}
                  </small>
                </summary>
                {ctx.list(rows)}
              </details>
            );
          })}
      </div>
    </>
  );
}
function Revenue({ ctx }) {
  const { of, go, now, records, short, who, open } = ctx;
  const proposals = of('preparation').filter((r) => r.data.proposal);
  const due = of('work').filter(
    (r) => ['open', 'waiting'].includes(r.data.status) && r.data.dueAt < now,
  );
  const exceptions = of('campaign-review').filter((r) => r.data.partial || r.data.counts.failed);
  const categories = [
    ['Inbound requests', queue(ctx).length],
    ['Outbound drafts', of('preparation').filter((r) => r.data.outbound).length],
    [
      'Confirmed meetings',
      of('preparation').filter((r) => r.data.start).length +
        of('appointment').filter((r) => r.data.status === 'confirmed').length,
    ],
  ];
  return (
    <>
      <div className="rt-head">
        <h1>Revenue health</h1>
        <button onClick={() => go('review')}>
          Team review <ArrowRight />
        </button>
      </div>
      <div className="ds-halves">
        <div className="gb-panel">
          <h3>Proposals prepared</h3>
          <div className="ds-total">{proposals.length}</div>
          <p>
            {proposals.filter((r) => r.data.reviewedAt).length} reviewed ·{' '}
            {proposals.filter((r) => !r.data.reviewedAt).length} awaiting review
          </p>
          <small>Internal work only. Revenue and quota coverage are unavailable.</small>
        </div>
        <div className="gb-panel">
          <h3>Commercial work</h3>
          {categories.map(([label, n]) => (
            <div key={label} className="ds-bar">
              {label}
              <meter min="0" max={Math.max(1, ...categories.map((x) => x[1]))} value={n} />
              <strong>{n}</strong>
            </div>
          ))}
        </div>
      </div>
      <h2>Proposal reviews</h2>
      {proposals.length ? (
        proposals.map((r) => (
          <button
            className="gb-row"
            key={r.id}
            onClick={() => go('meeting', { id: r.data.sourceId })}
          >
            <span>
              <strong>{title(ctx.get(r.account_id))}</strong>
              <small>
                {who(r.data.owner)} · {short(r.data.at)} · {r.data.stage}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))
      ) : (
        <p>No visible proposals.</p>
      )}
      {ctx.heading('Overdue tasks', due.length)}
      {ctx.list(due)}
      {ctx.heading('Campaign exceptions', exceptions.length)}
      {ctx.list(exceptions)}
      <h2>Workflow exceptions</h2>
      {ctx.list(
        records.filter(
          (r) =>
            ['occurrence', 'run'].includes(r.kind) &&
            ['failed', 'missed', 'unknown', 'partial'].includes(runStatus(r, now)),
        ),
      )}
    </>
  );
}
function PrivateReview({ ctx }) {
  const { data, go, q, records, get, save, saving, actor, open } = ctx;
  const [term, find] = useState('');
  const selected = get(q.id);
  const reviews = data.privateReviews || [];
  const history = selected
    ? reviews.filter((r) => r.target === selected.id).sort((a, b) => b.revision - a.revision)
    : reviews;
  const latest = history[0];
  const [revision, setRevision] = useState(latest?.revision ?? 0);
  const choices = records.filter((r) =>
    [
      'account',
      'request',
      'work',
      'submission',
      'signal',
      'appointment',
      'campaign',
      'outcome',
      'evidence',
      'review',
      'case',
      'calendar',
      'campaign-review',
      'preparation',
    ].includes(r.kind),
  );
  async function submit(e) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const input = {
      ...Object.fromEntries(values),
      references: values.getAll('ref'),
      action: 'private',
      target: selected.id,
      revision,
    };
    delete input.ref;
    if (input.due) input.status = 'Snoozed';
    if (await save(input)) setRevision(revision + 1);
  }
  return (
    <>
      <div className="rt-head">
        <h1>Private reviews</h1>
        <small>Only on this device</small>
      </div>
      {data.canReview && (
        <label>
          Review a record
          <select
            aria-label="Review a record"
            value={selected?.id || ''}
            onChange={(e) => go('private', { id: e.target.value }, true)}
          >
            <option value="">All history</option>
            {choices.map((r) => (
              <option key={r.id} value={r.id}>
                {r.kind} · {title(r)?.slice(0, 120)}
              </option>
            ))}
          </select>
        </label>
      )}
      {selected && data.canReview && (
        <div className="ds-halves">
          <div>
            <h2>{title(selected)}</h2>
            <p>{ctx.description(selected)}</p>
            <button className="gb-link" onClick={() => open(selected)}>
              Open record <ArrowUpRight />
            </button>
            <h2>Supporting records</h2>
            <SearchBox placeholder="Find a reference" value={term} change={find} />
            <div className="ds-picker">
              {choices
                .filter((r) => r.id !== selected.id)
                .map((r) => (
                  <label key={r.id} hidden={!contains(term, title(r), r.kind, r.id)}>
                    <input
                      type="checkbox"
                      name="ref"
                      value={r.id}
                      form="desk-review"
                      defaultChecked={latest?.references?.includes(r.id)}
                    />
                    {title(r)}
                  </label>
                ))}
            </div>
          </div>
          <form id="desk-review" className="gb-edit" onSubmit={submit}>
            <label>
              Outcome
              <select name="outcome" defaultValue={latest?.outcome || ''}>
                <option value="">No outcome recorded</option>
                {[
                  'Attempted',
                  'Reached',
                  'Follow-up needed',
                  'Draft prepared',
                  'Correction proposed',
                  'Evidence checked',
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Private notes
              <textarea
                rows={5}
                name="note"
                maxLength={4000}
                required
                defaultValue={latest?.note || ''}
              />
            </label>
            <label>
              Follow-up owner
              <input
                name="owner"
                required
                maxLength={150}
                defaultValue={latest?.owner || actor.name}
              />
            </label>
            <label>
              Return to Operating Day
              <input type="date" name="due" defaultValue={latest?.due || ''} />
            </label>
            <label>
              Review status
              <select
                name="status"
                defaultValue={latest?.status === 'Snoozed' ? 'Open' : latest?.status || 'Open'}
              >
                <option>Open</option>
                <option>Kept</option>
                <option>Reviewed</option>
              </select>
            </label>
            <small>
              A return date defers this private review. Team tasks and CRM stay unchanged.
            </small>
            <button className="gb-primary" disabled={saving}>
              Save privately
            </button>
          </form>
        </div>
      )}
      <h2>Review history</h2>
      {history.map((r) => (
        <article className="gb-panel" key={r.id + r.revision}>
          <strong>{r.title}</strong>
          <p>{r.note}</p>
          <p>{[r.outcome, r.owner, r.due, r.wake].filter(Boolean).join(' · ')}</p>
          {Array.isArray(r.references) &&
            r.references.map((id) => (
              <React.Fragment key={id}>
                {get(id) ? ctx.ref(id) : <small>{id}</small>}
              </React.Fragment>
            ))}
          <small>
            {r.at} · {r.status} · Revision {r.revision}
          </small>
          {r.target && !selected && (
            <button className="gb-link" onClick={() => go('private', { id: r.target })}>
              Open review
            </button>
          )}
        </article>
      ))}
      {!history.length && <p>No private reviews saved here.</p>}
    </>
  );
}
export function Coverage({ ctx }) {
  const rows = tableRows(ctx.records, true);
  return (
    <>
      <h2>Account coverage</h2>
      <div className="gb-group">
        {[
          ['All companies', rows, {}],
          ['Missing fields', rows.filter((r) => r.coverage < 4), { coverage: 'Missing fields' }],
          ['Held matches', rows.filter((r) => r.held), { issue: 'Withheld rows' }],
          ['With signals', rows.filter((r) => r.latest), { signal: 'Has signals' }],
        ].map(([label, set, patch]) => (
          <button
            key={label}
            className="gb-row"
            onClick={() => ctx.go('accounts', { ...patch, filter: '', filters: 'yes', state: '' })}
          >
            <span>{label}</span>
            <strong>{set.length}</strong>
            <ChevronRight />
          </button>
        ))}
      </div>
    </>
  );
}
export function Desk({ ctx }) {
  const Component = {
    inbound: Inbound,
    calls: Calls,
    meeting: Meeting,
    private: PrivateReview,
    sources: Sources,
    runs: Runs,
    revenue: Revenue,
  }[ctx.view];
  return (
    <div className="rt ds">
      <Component
        ctx={ctx}
        key={
          ctx.view === 'private'
            ? JSON.stringify([
                ctx.q.id,
                ctx.data.actor.id,
                ctx.data.company.id,
                ctx.data.privateReviews
                  ?.filter((r) => r.target === ctx.q.id)
                  .map((r) => r.revision),
              ])
            : ctx.view === 'meeting'
              ? ctx.q.id
              : ctx.view
        }
      />
    </div>
  );
}
