'use client';
import RecordsTable from './records-table';
import { Desk, Coverage, useDeskAction, queue, nextAction } from './desk';
import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Inbox,
  Radio,
  Building2,
  GitBranch,
  ChartNoAxesColumn,
  BookOpen,
  Activity,
  FileText,
  Clock3,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  Search,
  PanelLeft,
  RefreshCw,
  Phone,
  Pin,
  Layers,
  Settings2,
  Users,
  Library,
  TriangleAlert,
  ChevronUp,
  ArrowUpRight,
  Settings,
  CircleHelp,
  SlidersHorizontal,
  Workflow,
  Sparkles,
  ShieldCheck,
  NotebookPen,
  Database,
  Network,
  UsersRound,
} from 'lucide-react';
import { readActivity, runStatus, breakdown, reportedResults } from '../../../plugins/gtm-brain/lib/activity.mjs';

const sections = [
  ['day', 'Operating Day', CalendarDays],
  ['inbound', 'Inbound', Inbox],
  ['calls', 'Calls', Phone],
  ['campaigns', 'Campaigns', Layers],
  ['accounts', 'Accounts', Building2],
  ['signals', 'Signals', Radio],
  ['revenue', 'Revenue health', Activity],
  ['review', 'Team review', UsersRound],
  ['runs', 'Runs', GitBranch],
  ['sources', 'Sources', Database],
];
const library = [
  ['home', 'Overview', BookOpen],
  ['entities', 'Entities', Users],
  ['notes', 'Memories', Library],
  ['workflows', 'Workflows', Workflow],
  ['skills', 'Skills', Sparkles],
  ['config', 'Configuration', Settings2],
];
const caption = (r) =>
  r.data.title ||
  r.data.name ||
  r.data.spec?.routineId ||
  r.data.submissionId ||
  (r.kind === 'outcome'
    ? 'Call · ' + r.data.kind
    : r.kind === 'claim'
      ? 'Current agreement'
      : r.kind === 'campaign-review'
        ? 'Campaign review'
        : r.kind);
const values = (o) => Object.fromEntries(new URLSearchParams(o));
const route = () => values(location.hash.slice(1));
const stamp = (at, zone) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(at))
    .replace(' ', 'T');
const shift = (day, n) =>
  new Date(Date.parse(day + 'T12:00Z') + n * 86400000).toISOString().slice(0, 10);
function instant(input, zone) {
  const utc = Date.parse(input + 'Z');
  if (!Number.isFinite(utc)) throw Error('Choose a date and time.');
  let at = utc;
  for (let i = 0; i < 3; i++) at += utc - Date.parse(stamp(at, zone) + 'Z');
  if (stamp(at, zone) !== input)
    throw Error('That local time does not exist. Choose another time.');
  for (const ms of [7200000, 3600000, 1800000])
    if (stamp(at - ms, zone) === input) return new Date(at - ms).toISOString();
  return new Date(at).toISOString();
}
async function request(path, options = {}) {
  const result = await fetch(path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
    ...options,
  });
  if (!result.ok) {
    const body = await result.json().catch(() => ({}));
    const error = Error(body.error || 'Access or connection unavailable.');
    error.status = result.status;
    error.retained = !!body.conflict;
    throw error;
  }
  return result.json();
}
// The connected shell owns navigation. The standalone page still owns the
// existing picker, live Brain status, local search index and document editors.
function BrainTools({ native, go, section }) {
  const box = useRef(null),
    slot = useRef(null);
  useEffect(() => native.attachTools?.(slot.current), [native]);
  useEffect(() => {
    const close = (e) => {
      if (e.key === 'Escape' || (!e.key && !box.current.contains(e.target)))
        box.current.open = false;
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, []);
  const show = (view) => {
    box.current.open = false;
    go(null, { view });
  };
  return (
    <details className="gb-tools" ref={box}>
      <summary
        aria-label="Brain settings and help"
        title="Brain settings and help"
        data-selected={section === 'admin' || section === 'skills'}
      >
        <Settings />
      </summary>
      <div className="gb-popover">
        <div ref={slot} />
        <button onClick={() => show('admin')}>
          <SlidersHorizontal />
          Settings
        </button>
        <button onClick={() => show('skills')}>
          <CircleHelp />
          Help
        </button>
      </div>
    </details>
  );
}

// Preserve original field names and values for verification, while making
// the common identifiers, timestamps and structured evidence scannable.
function RecordFacts({ fields, who, when, get, depth = 0 }) {
  const names = {
    id: 'Record ID',
    company: 'Company',
    account: 'Account',
    crm: 'CRM',
    crmState: 'CRM status',
    timeZone: 'Time zone',
    sourceId: 'Source ID',
    nextCheck: 'Next check',
  };
  const label = (k) =>
    names[k] ||
    k
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replaceAll('_', ' ')
      .replace(/^./, (c) => c.toUpperCase())
      .replace(/ Id$/, ' ID');
  function value(k, v) {
    if (v == null) return 'Unavailable';
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (typeof v === 'object') {
      const count = Object.keys(v).length;
      if (!count) return <span className="gb-empty">None recorded</span>;
      if (depth >= 3) return <code>{JSON.stringify(v, null, 2)}</code>;
      if (Array.isArray(v) && v.every((item) => typeof item === 'string'))
        return (
          <ul>
            {v.map((item, i) => (
              <li key={i}>{value(k, item)}</li>
            ))}
          </ul>
        );
      return (
        <details open={depth === 0 && count <= 5}>
          <summary>
            {count}{' '}
            {Array.isArray(v)
              ? count === 1
                ? 'entry'
                : 'entries'
              : count === 1
                ? 'field'
                : 'fields'}
          </summary>
          <RecordFacts {...{ fields: v, who, when, get, depth: depth + 1 }} />
        </details>
      );
    }
    if (typeof v === 'string') {
      const member = [
        'owner',
        'author',
        'actor',
        'dealOwner',
        'host',
        'fallback',
        'notesBy',
      ].includes(k)
        ? who(v)
        : null;
      const link = [
        'account',
        'evidence',
        'work',
        'sourceId',
        'run',
        'campaign',
        'handoffs',
        'submission',
        'publication',
        'definition',
      ].includes(k)
        ? get(v)
        : null;
      const readable = member || (link && caption(link));
      if (readable && readable !== v)
        return (
          <>
            {readable}
            <small>{v}</small>
          </>
        );
      if (
        /^\d{4}-\d\d-\d\dT\d\d:\d\d.*(?:Z|[+-]\d\d:\d\d)$/.test(v) &&
        Number.isFinite(Date.parse(v))
      )
        return (
          <time dateTime={v} title={v}>
            {when(v)}
          </time>
        );
      if (['id', 'account', 'company', 'sourceId', 'entityId'].includes(k)) return <code>{v}</code>;
    }
    return String(v);
  }
  return (
    <dl className="gb-facts">
      {Object.entries(fields)
        .filter(([k, v]) => v != null && k !== 'digest')
        .map(([k, v]) => (
          <div key={k}>
            <dt title={k}>{Array.isArray(fields) ? Number(k) + 1 : label(k)}</dt>
            <dd>{value(k, v)}</dd>
          </div>
        ))}
    </dl>
  );
}

function ReadView({ native }) {
  const [q, setQ] = useState(route),
    [data, setData] = useState(null),
    [error, setError] = useState('');
  const [menu, setMenu] = useState(false),
    [search, setSearch] = useState(''),
    [matchLimit, setMatchLimit] = useState(40),
    [searching, setSearching] = useState(false),
    [librarySearch, showHits] = useState(null);
  const [draft, setDraft] = useState(null),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const epoch = useRef(0),
    viewer = useRef(''),
    find = useRef(null),
    writing = useRef(false);
  const project = q.project || '',
    local = !!(native && q.view),
    view = q.op || 'day';
  const refresh = async () => {
    const version = ++epoch.current;
    try {
      let result;
      if (native) {
        result = await request('/activity?' + new URLSearchParams({ project }), {
          // The local dashboard collects and validates every page in one request.
          signal: AbortSignal.timeout(30000),
          headers: {
            'X-GTM-Brain-Token': document.querySelector('meta[name=gtm-brain-edit]').content,
          },
        });
      } else {
        const { actor, companies } = await request('/api/session');
        const company = companies.find((c) => c.id === q.company) || (!q.company && companies[0]);
        if (!company) throw Object.assign(Error('Workspace unavailable'), { status: 404 });
        result = await readActivity(
          (path) => request('/api/v1/companies/' + company.id + '/' + path),
          { desk: '1' },
        );
        if (
          result.actor.id !== actor.id ||
          result.company.id !== company.id ||
          result.records.some((r) => r.company_id !== company.id)
        )
          throw Object.assign(Error('Session changed'), { status: 403 });
        result.companies = companies;
      }
      if (version !== epoch.current) return;
      const owner = JSON.stringify([result.company.id, result.actor.id, project]);
      if (viewer.current && viewer.current !== owner) {
        setSearch('');
        setSearching(false);
        setNotice('');
      }
      viewer.current = owner;
      setData(result);
      setError('');
      setDraft((old) =>
        old &&
        result.company.id === old.company &&
        result.actor.id === old.actor &&
        result.records.some(
          (r) => r.id === old.id && (r.kind !== 'work' || r.data.owner === old.actor),
        )
          ? old
          : null,
      );
    } catch (e) {
      if (version !== epoch.current) return;
      setData(null);
      setSearch('');
      setSearching(false);
      setNotice('');
      // Discard the whole snapshot. A stale page or a connection failure
      // keeps only the user's unsaved input, hidden until a fresh read grants
      // this same actor access to this same record again.
      if (native || (e.status && e.status < 500 && e.status !== 409)) setDraft(null);
      setError(
        'Company activity unavailable. ' +
          (e.status === 409 ? 'Checking for changes…' : 'Check access and connection.') +
          (native ? ' Local work stays available.' : ''),
      );
    }
  };
  useEffect(() => {
    const sync = () => {
      setQ(route());
      setSearching(false);
      setSearch('');
      setMenu(false);
    };
    addEventListener('popstate', sync);
    addEventListener('hashchange', sync);
    addEventListener('brain-route', sync);
    return () => {
      removeEventListener('popstate', sync);
      removeEventListener('hashchange', sync);
      removeEventListener('brain-route', sync);
    };
  }, []);
  useEffect(() => {
    document.body.classList.toggle('show-folder', local);
    if (local) native.restore();
    const keys = (e) => {
      if (e.key === 'Escape') {
        setSearching(false);
        setMenu(false);
        setSearch('');
        find.current?.blur();
      }
      if (
        !e.defaultPrevented &&
        ((e.key === '/' &&
          !e.target.isContentEditable &&
          !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) ||
          ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'))
      ) {
        e.preventDefault();
        setSearching(true);
        setMenu(true);
        find.current?.focus();
        find.current?.select();
      }
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  }, [local, q.view, q.part, q.entity, q.path, project]);
  useEffect(() => {
    if (searching) find.current?.focus();
  }, [searching]);
  useEffect(() => setMatchLimit(40), [search]);
  useEffect(() => {
    if (!searching || !search.trim() || !native?.search) {
      showHits(null);
      return;
    }
    return native.search(search, (rows, loading, coverage, suggestions) =>
      showHits({ rows, loading, coverage, suggestions, search }),
    );
  }, [native, searching, search]);
  const hits = librarySearch?.search === search ? librarySearch : null;
  // The return target belongs to this history entry, not all campaign tabs.
  useEffect(() => {
    const entry = history.state?.entry;
    if (entry && view === 'record' && data) {
      const target = document.querySelector('[data-entry="' + CSS.escape(entry) + '"]');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center' });
    }
  }, [q, !!data]);
  useEffect(() => {
    let disposed = false,
      timer;
    const poll = async () => {
      await refresh();
      if (!disposed) timer = setTimeout(poll, 1800);
    };
    const clear = () => {
      epoch.current++;
      setData(null);
      setNotice('');
      setSearch('');
      setSearching(false);
    };
    const visible = () => {
      if (!document.hidden) refresh();
    };
    setData(null);
    setDraft(null);
    setNotice('');
    poll();
    addEventListener('pagehide', clear);
    addEventListener('pageshow', visible);
    addEventListener('offline', clear);
    addEventListener('online', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      disposed = true;
      clearTimeout(timer);
      epoch.current++;
      removeEventListener('pagehide', clear);
      removeEventListener('pageshow', visible);
      removeEventListener('offline', clear);
      removeEventListener('online', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [project, q.company]);
  function go(op, extra = {}, replace = false) {
    const params = {
      op,
      ...(project ? { project } : {}),
      ...(q.company ? { company: q.company } : {}),
      ...extra,
    };
    for (const key of ['day', 'tab', 'range', 'scope'])
      if (q[key] && !(key in params)) params[key] = q[key];
    if (extra.view) delete params.op;
    for (const key in params) if (!params[key]) delete params[key];
    const entry = document.activeElement?.closest('[data-entry]')?.dataset.entry;
    if (!replace && entry) history.replaceState({ ...history.state, entry }, '');
    history[replace ? 'replaceState' : 'pushState'](
      { inside: true },
      '',
      '#' + new URLSearchParams(params),
    );
    setQ(params);
    setMenu(false);
    setSearching(false);
    setSearch('');
    setNotice('');
    if (!replace) window.scrollTo(0, 0);
  }
  const back = () => (history.state?.inside ? history.back() : go('day'));
  const records = data?.records || [],
    of = (k) => records.filter((r) => r.kind === k),
    get = (id) => records.find((r) => r.id === id);
  const actor = data?.actor || {},
    company = data?.company || {},
    who = (id) => data?.roster.find((a) => a.id === id)?.name || id || 'Unassigned';
  const zone = company.timezone || 'UTC',
    now = company.clock || new Date().toISOString(),
    today = stamp(now, zone).slice(0, 10);
  const day =
    /^\d{4}-\d{2}-\d{2}$/.test(q.day || '') && Number.isFinite(Date.parse(q.day)) ? q.day : today;
  const when = (at, z = zone) => (at ? stamp(at, z).replace('T', ' ') + ' ' + z : 'Unknown');
  const short = (at) =>
    at
      ? new Intl.DateTimeFormat('en-GB', {
          timeZone: zone,
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(at))
      : 'Unknown';
  const account = (id) => go('account', { id }),
    open = (r) => (r.kind === 'account' ? account(r.id) : go('record', { id: r.id }));
  const api = '/api/v1/companies/' + company.id + '/';
  const actions = useDeskAction({ native, request, company, project, api, refresh, setNotice });
  async function send(path, body, draftKey) {
    if (native || writing.current) return;
    writing.current = true;
    setBusy(true);
    setNotice('');
    const updateDraft = (next) => {
      if (draftKey) setDraft((old) => (old?.key === draftKey ? next : old));
    };
    try {
      await request(api + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': draftKey || crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      });
      updateDraft(null);
      await refresh();
      setNotice('Saved. The current record is shown below.');
    } catch (e) {
      if (!e.status || e.status >= 500) {
        if (draftKey) updateDraft({ ...draft, retry: { path, body } });
        else setNotice('Confirmation lost. Refresh to check the current record.');
      } else {
        if (e.retained || [401, 403, 404].includes(e.status)) updateDraft(null);
        else if (draftKey) updateDraft({ ...draft, retry: null });
        setNotice(e.message);
        await refresh();
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  function edit(r, kind) {
    if (draft) {
      setNotice('Save or cancel the open draft before starting another.');
      document.querySelector('.gb-edit')?.scrollIntoView();
      return;
    }
    setDraft({
      id: r.id,
      revision: r.revision,
      actor: actor.id,
      evidenceId: r.data.source,
      kind,
      text: '',
      zone,
      at: stamp(now, zone),
      company: company.id,
      callback: '',
      key: crypto.randomUUID(),
    });
    setNotice('');
  }
  const dRow = draft && get(draft.id);
  const locked = busy || !!draft?.retry;
  const stale = dRow?.kind === 'work' && !draft.retry && dRow.revision !== draft.revision;
  const change = (fields) => {
    setNotice('');
    setDraft({ ...draft, ...fields, key: crypto.randomUUID() });
  };
  const submit = (e) => {
    e.preventDefault();
    if (stale) return;
    if (draft.retry) return send(draft.retry.path, draft.retry.body, draft.key);
    try {
      const { id, revision, kind, text, zone: z, at, callback, key } = draft;
      const correction = kind === 'correction',
        note = ['notes', 'comments'].includes(kind);
      const path = correction
        ? 'claims/' + id + '/corrections'
        : note
          ? 'accounts/' + id + '/' + kind
          : 'work/' + id + '/outcomes';
      const body = correction
        ? { text, evidenceId: draft.evidenceId, expectedRevision: revision }
        : note
          ? { text }
          : {
              kind: kind === 'no-callback' ? 'reached' : kind,
              text,
              expectedRevision: revision,
              occurredAt: instant(at, z),
              timeZone: z,
              ...(kind === 'reached' ? { callbackAt: instant(callback, z) } : {}),
            };
      send(path, body, key);
    } catch (e) {
      setNotice(e.message);
    }
  };
  const editor = dRow && (
    <form className="gb-edit" onSubmit={submit}>
      <h3>
        {draft.kind === 'correction'
          ? 'Correct agreement'
          : draft.kind === 'notes'
            ? 'Add team note'
            : draft.kind === 'comments'
              ? 'Comment'
              : 'Log outcome'}{' '}
        · {caption(dRow)}
      </h3>
      {draft.retry && <p role="status">Confirmation lost. Retry the same save to check it.</p>}
      {stale && (
        <div role="alert">
          <p>Work changed. Review revision {dRow.revision} before saving.</p>
          <p>{description(dRow)}</p>
          {dRow.data.lastOutcome && <p>{get(dRow.data.lastOutcome)?.data.text}</p>}
          {dRow.data.status === 'open' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => change({ revision: dRow.revision })}
            >
              Use current revision
            </button>
          )}
        </div>
      )}
      {dRow.kind === 'work' && (
        <div className="gb-fields">
          <label>
            Outcome
            <select
              disabled={locked}
              value={draft.kind}
              onChange={(e) => change({ kind: e.target.value })}
            >
              <option value="attempt">Attempted</option>
              <option value="reached">Reached · callback</option>
              <option value="no-callback">Reached · no callback</option>
            </select>
          </label>
          <label>
            Time zone
            <select
              disabled={locked}
              value={draft.zone}
              onChange={(e) => {
                const zone = e.target.value;
                const convert = (at) => (at ? stamp(instant(at, draft.zone), zone) : '');
                try {
                  change({ zone, at: convert(draft.at), callback: convert(draft.callback) });
                } catch (error) {
                  setNotice(error.message);
                }
              }}
            >
              {['UTC', ...Intl.supportedValuesOf('timeZone')].map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
          <label>
            Call occurred
            <input
              disabled={locked}
              type="datetime-local"
              value={draft.at}
              required
              onChange={(e) => change({ at: e.target.value })}
            />
          </label>
          {draft.kind === 'reached' && (
            <label>
              Callback due
              <input
                disabled={locked}
                type="datetime-local"
                required
                value={draft.callback}
                onChange={(e) => change({ callback: e.target.value })}
              />
            </label>
          )}
        </div>
      )}
      <label>
        Exact wording
        <textarea
          disabled={locked}
          autoFocus
          required
          value={draft.text}
          onChange={(e) => change({ text: e.target.value })}
        />
      </label>
      <div className="gb-actions">
        <button className="gb-primary" disabled={busy || stale}>
          {draft.retry ? 'Retry save' : 'Save'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setDraft(null);
            setNotice('');
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
  const pref = (x) => of('preference').find((r) => r.data.item === x.id)?.data;
  const bucket = (x) =>
    pref(x)?.reviewed && pref(x).reviewRevision === x.revision
      ? 'reviewed'
      : pref(x)?.keep
        ? 'kept'
        : pref(x)?.snoozeUntil > now && !x.data.urgent && (!x.data.dueAt || x.data.dueAt > now)
          ? 'snoozed'
          : 'open';
  function controls(r) {
    const w = r.data;
    const canLog =
      ['contact', 'callback'].includes(w.kind) && w.status === 'open' && w.owner === actor.id;
    return (
      <div className="gb-actions">
        {r.account_id && (
          <button onClick={() => account(r.account_id)}>
            Open account <ArrowUpRight />
          </button>
        )}
        {!native && canLog && (
          <button className="gb-primary" onClick={() => edit(r, 'attempt')}>
            <Phone />
            Log outcome
          </button>
        )}
        {!native &&
          bucket(r) !== 'reviewed' &&
          ['signal', 'work', 'campaign-review'].includes(r.kind) &&
          w.status !== 'fulfilled' && (
            <>
              {bucket(r) === 'open' ? (
                <>
                  <button
                    className="gb-quiet"
                    onClick={() => send('preferences/' + r.id, { action: 'keep' })}
                  >
                    <Pin />
                    Keep
                  </button>
                  {(!w.dueAt || w.dueAt > now) && (
                    <button
                      className="gb-quiet"
                      onClick={() =>
                        send('preferences/' + r.id, {
                          action: 'snooze',
                          until: new Date(Date.parse(now) + 3600000).toISOString(),
                        })
                      }
                    >
                      <Clock3 />
                      Snooze 1h
                    </button>
                  )}
                </>
              ) : (
                <button onClick={() => send('preferences/' + r.id, { action: 'clear' })}>
                  Undo {pref(r).keep ? 'keep' : 'snooze until ' + short(pref(r).snoozeUntil)}
                </button>
              )}
            </>
          )}
        {native && (
          <a href={native.link(r.id, project)}>
            Continue in Codex <ArrowUpRight />
          </a>
        )}
        {data.canReview && (
          <button className="gb-quiet" onClick={() => go('private', { id: r.id })}>
            Private review
          </button>
        )}
        {r.kind === 'signal' && r.account_id && w.subjectAccount === r.account_id && (
          <button onClick={() => go('meeting', { id: r.id, edit: 'outbound' })}>
            Prepare outbound
          </button>
        )}
        {['request', 'submission', 'preparation', 'appointment'].includes(r.kind) && (
          <button
            onClick={() => go('meeting', { id: r.kind === 'preparation' ? r.data.sourceId : r.id })}
          >
            Open brief
          </button>
        )}
        {data.canPrepare &&
          [
            'signal',
            'work',
            'campaign-review',
            'case',
            'review',
            'request',
            'preparation',
          ].includes(r.kind) &&
          w.status !== 'fulfilled' && (
            <>
              {(native || !['signal', 'work', 'campaign-review'].includes(r.kind)) &&
                bucket(r) === 'open' && (
                  <>
                    <button className="gb-quiet" onClick={() => mark(r, 'keep')}>
                      Keep
                    </button>
                    {!w.urgent && (!w.dueAt || w.dueAt > now) && (
                      <button className="gb-quiet" onClick={() => mark(r, 'snooze')}>
                        Snooze 1h
                      </button>
                    )}
                  </>
                )}
              {bucket(r) === 'open' ? (
                <button className="gb-quiet" onClick={() => mark(r, 'reviewed')}>
                  Mark reviewed
                </button>
              ) : (
                (native ||
                  !['signal', 'work', 'campaign-review'].includes(r.kind) ||
                  bucket(r) === 'reviewed') && (
                  <button className="gb-quiet" onClick={() => mark(r, 'clear')}>
                    Reopen
                  </button>
                )
              )}
            </>
          )}
      </div>
    );
  }
  function mark(r, choice) {
    return actions.save({ target: r.id, revision: r.revision, action: 'preference', choice });
  }
  function ref(id, label) {
    const target = get(id);
    return target ? (
      <button className="gb-link" key={id} onClick={() => open(target)}>
        {label || caption(target)} <ChevronRight />
      </button>
    ) : null;
  }
  function description(r) {
    const d = r.data;
    if (r.kind === 'work')
      return [
        d.status === 'open' ? d.reason : d.status,
        'Owner ' + who(d.owner),
        d.dueAt && 'Due ' + when(d.dueAt, d.timeZone || zone),
      ]
        .filter(Boolean)
        .join(' · ');
    if (r.kind === 'outcome')
      return d.text + ' · ' + who(d.author) + ' · ' + d.verification + ' · ' + when(d.occurredAt);
    if (r.kind === 'campaign-review') return breakdown(d);
    if (r.kind === 'campaign')
      return [
        d.source,
        d.status,
        d.audienceSource,
        d.run ? (get(d.run) ? 'Run linked' : 'Run unavailable') : 'No linked run',
        d.transfer,
        'Checked ' + when(d.checkedAt),
      ]
        .filter(Boolean)
        .join(' · ');
    if (r.kind === 'draft') return 'Draft revision ' + r.revision + ' · ' + d.state;
    if (r.kind === 'publication') {
      const first = of('run')
        .filter((x) => x.data.publication === r.id && x.data.state === 'succeeded')
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at))[0];
      return [
        'Published v' + d.version,
        when(d.publishedAt),
        company.published === r.id ? (company.paused ? 'Paused' : 'Active') : 'Previous version',
        first ? 'First verified result ' + first.id : 'No verified result in view',
      ].join(' · ');
    }
    if (r.kind === 'coverage')
      return [
        d.state,
        d.gap,
        'Last success ' + when(d.lastSuccess),
        'Attempt ' + short(d.lastAttempt),
      ]
        .filter(Boolean)
        .join(' · ');
    if (r.kind === 'account')
      return [
        d.person,
        d.stage,
        'Deal owner ' + who(d.dealOwner),
        d.phone || 'Phone unavailable',
      ].join(' · ');
    if (r.kind === 'preparation')
      return [
        d.stage,
        who(d.owner),
        d.start && when(d.start),
        d.prep,
        d.notes,
        d.proposal,
        d.outbound,
      ]
        .filter(Boolean)
        .join(' · ');
    if (r.kind === 'submission')
      return [d.mode, d.answers?.request, short(d.occurredAt)].join(' · ');
    if (['run', 'occurrence'].includes(r.kind))
      return [
        runStatus(r, now),
        reportedResults(d),
        d.expectedAt && 'Expected ' + when(d.expectedAt),
        d.coveredThrough && 'Checked through ' + when(d.coveredThrough),
        d.step,
        d.error,
        d.next,
      ]
        .filter(Boolean)
        .join(' · ');
    return [
      d.state,
      d.text || d.reason,
      d.source,
      d.occurredAt && short(d.occurredAt),
      d.owner && who(d.owner),
      d.startsAt && when(d.startsAt),
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const row = (r, label) => (
    <button key={r.id} className="gb-row" onClick={() => open(r)}>
      <span>
        <strong>{label || caption(r)}</strong>
        <small>{description(r)}</small>
      </span>
      <ChevronRight />
    </button>
  );
  const list = (rows) =>
    rows.length ? (
      <div className="gb-group">{rows.map((r) => row(r))}</div>
    ) : (
      <p>No visible records for this selection.</p>
    );
  const tag = (text, tone = '') => <span className={'gb-tag ' + tone}>{text}</span>;
  const evidence = (r) => (
    <div className="gb-actions">
      {[].concat(r.data.evidence || []).map((id) => ref(id))}
      {ref(r.data.source)}
      {ref(r.data.run, 'Inspect run')}
      {ref(r.data.definition, 'Open definition')}
      {ref(r.data.publication, 'Published version')}
      {ref(r.data.submission, 'Original signup')}
      {ref(r.data.work, 'Original task')}
      {ref(r.data.lastOutcome, 'Reported outcome')}
    </div>
  );
  const reviews = of('campaign-review'),
    work = of('work').filter((w) => ['open', 'waiting'].includes(w.data.status));
  const sources = of('coverage'),
    crm = sources.find((s) => s.data.title === 'CRM'),
    issues = [...of('case'), ...of('review')].filter((x) => x.data.state !== 'resolved');
  const runs = records.filter((r) => ['run', 'occurrence'].includes(r.kind)),
    signals = of('signal');
  const due = (r) => !r.data.dueAt || stamp(r.data.dueAt, zone).slice(0, 10) <= day;
  const engineer = actor.role === 'engineer';
  const tasks = work
    .filter((r) => (engineer && q.scope !== 'mine') || r.data.owner === actor.id)
    .sort((a, b) => (a.data.dueAt || 'z').localeCompare(b.data.dueAt || 'z'));
  const intake = new Map(
    queue({ records, get, of })
      .filter(
        (x) =>
          x.source.kind === 'request' &&
          x.stage !== 'Reviewed internally' &&
          ((engineer && q.scope !== 'mine') || x.owner === actor.id),
      )
      .map((x) => [x.work || x.source, x]),
  );
  const items = [
    ...intake.keys(),
    ...tasks.filter((r) => due(r) || bucket(r) !== 'open'),
    ...signals,
    ...reviews.filter((r) => engineer || r.data.owner === actor.id),
    ...(engineer ? issues : []),
  ];
  const decisions = items
    .filter((r) => q.scope !== 'mine' || r.data.owner === actor.id)
    .filter((x) => bucket(x) === (q.tab || 'open'))
    .sort(
      (a, b) =>
        (a.data.dueAt || 'z').localeCompare(b.data.dueAt || 'z') ||
        b.updated_at.localeCompare(a.updated_at) ||
        a.id.localeCompare(b.id),
    );
  const slots = [
    ...of('calendar'),
    ...tasks.filter((r) => r.data.kind === 'callback'),
    ...of('appointment').filter((r) => r.data.status === 'confirmed'),
    ...of('preparation').filter(
      (r) => r.data.start && (q.scope !== 'mine' || r.data.owner === actor.id),
    ),
  ]
    .filter(
      (r) => stamp(r.data.startsAt || r.data.start || r.data.dueAt, zone).slice(0, 10) === day,
    )
    .sort((a, b) =>
      (a.data.startsAt || a.data.start || a.data.dueAt).localeCompare(
        b.data.startsAt || b.data.start || b.data.dueAt,
      ),
    );
  const heading = (label, count) => (
    <h2>
      {label} {count != null && tag(count)}
    </h2>
  );
  function card(r) {
    const request = intake.get(r);
    const Icon =
      {
        signal: Radio,
        work: Phone,
        case: TriangleAlert,
        'campaign-review': Layers,
        review: Clock3,
      }[r.kind] || Inbox;
    const a = get(r.account_id),
      d = r.data;
    return (
      <article key={r.id} data-item={r.id} className="gb-card">
        <span className={'gb-icon ' + r.kind}>
          <Icon />
        </span>
        <div>
          <div className="gb-line">
            <button
              className="gb-title"
              onClick={() => (request ? go('meeting', { id: request.source.id }) : open(r))}
            >
              {request
                ? [request.buyer, request.a?.data.name, request.stage].filter(Boolean).join(' · ')
                : r.kind === 'campaign-review'
                  ? get(d.campaign)?.data.name + ' · Review results'
                  : (a ? a.data.name + ' · ' : '') + caption(r)}
            </button>
            {d.dueAt &&
              tag(d.dueAt < now ? 'Overdue' : short(d.dueAt), d.dueAt < now ? 'warn' : '')}
          </div>
          <p>
            <strong>Why </strong>
            {request ? request.source.data.text : description(r)}
          </p>
          <small>
            <strong>Next </strong>
            {request
              ? [
                  nextAction(request.stage),
                  request.owner && who(request.owner),
                  d.start && short(d.start),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : d.next ||
                d.impact ||
                (r.kind === 'campaign-review'
                  ? 'Check failures and exclusions'
                  : r.kind === 'signal'
                    ? 'Verify the relationship before outreach'
                    : d.title || 'Inspect the evidence')}
          </small>
          {['contact', 'callback'].includes(d.kind) && a && (
            <small>
              Deal owner {who(a.data.dealOwner)} · {a.data.phone || 'Phone unavailable'} ·{' '}
              {work.some(
                (x) =>
                  x.account_id === r.account_id &&
                  x.data.kind === 'crm-confirmation' &&
                  x.data.status === 'open',
              )
                ? 'CRM task open'
                : 'Check CRM status'}
            </small>
          )}
          {r.kind === 'campaign-review' && (
            <button className="gb-primary" onClick={() => open(r)}>
              Review entries <ChevronRight />
            </button>
          )}
          {r.kind === 'work' && evidence(r)}
          {r.kind !== 'campaign-review' && controls(r)}
        </div>
      </article>
    );
  }
  function dayView() {
    const latest = of('outcome')
      .filter((r) => stamp(r.data.occurredAt, zone).slice(0, 10) === day)
      .sort((a, b) => b.data.occurredAt.localeCompare(a.data.occurredAt));
    return (
      <>
        <div className="gb-line gb-heading">
          <div>
            <h1>Operating Day</h1>
            <p>
              {new Date(day + 'T12:00Z').toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'UTC',
              })}{' '}
              · {actor.name}
            </p>
          </div>
          <div className="gb-actions">
            {engineer && (
              <button
                aria-pressed={q.scope === 'mine'}
                onClick={() => go('day', { scope: q.scope === 'mine' ? '' : 'mine' })}
              >
                {q.scope === 'mine' ? 'My tasks' : 'Team tasks'}
              </button>
            )}
            <button
              className="ds-mobile"
              onClick={() => document.getElementById('ds-schedule')?.scrollIntoView()}
            >
              Schedule ({slots.length})
            </button>
            <button aria-label="Previous day" onClick={() => go('day', { day: shift(day, -1) })}>
              <ChevronLeft />
            </button>
            <button onClick={() => go('day', { day: '' })}>Today</button>
            <button aria-label="Next day" onClick={() => go('day', { day: shift(day, 1) })}>
              <ChevronRight />
            </button>
            <input
              type="date"
              aria-label="Choose day"
              value={day}
              onChange={(e) => go('day', { day: e.target.value })}
            />
          </div>
        </div>
        <div className="gb-grid">
          <section>
            {engineer && latest.length > 0 && (
              <div className="ds-reports">
                {heading('Call reports', latest.length)}
                {list(latest)}
              </div>
            )}
            <div className="gb-line">
              {heading('Decisions', decisions.length + personal.length)}
              <div className="gb-tabs">
                {['open', 'kept', 'snoozed', 'reviewed'].map((t) => (
                  <button
                    key={t}
                    aria-pressed={(q.tab || 'open') === t}
                    onClick={() => go('day', { tab: t, scope: q.scope })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            {decisions.map(card)}
            {personal.map((r) => (
              <button className="gb-row" key={r.id} onClick={() => go('private', { id: r.target })}>
                <span>
                  <strong>{r.title} · Private</strong>
                  <small>{r.note}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
            {!decisions.length && !personal.length && (
              <p>No items in this view. Check coverage in Sources.</p>
            )}
            {!engineer && latest.length > 0 && (
              <>
                {heading('Call reports', latest.length)}
                {list(latest)}
              </>
            )}
          </section>
          <section id="ds-schedule">
            <div className="gb-line">
              {heading('Schedule', slots.length)}
              <small>{zone}</small>
            </div>
            <div className="gb-group">
              {slots.map((r) => (
                <button
                  key={r.id}
                  className="gb-slot"
                  onClick={() =>
                    r.data.start
                      ? go('meeting', { id: r.kind === 'preparation' ? r.data.sourceId : r.id })
                      : open(r)
                  }
                >
                  <time>
                    {stamp(r.data.startsAt || r.data.start || r.data.dueAt, zone).slice(11)}
                  </time>
                  <span>
                    <strong>
                      {r.data.start ? get(r.account_id)?.data.name || caption(r) : caption(r)}
                    </strong>
                    <small>
                      {r.data.start
                        ? [who(r.data.host || r.data.owner), r.data.stage || r.data.status].join(
                            ' · ',
                          )
                        : [r.data.prep || who(r.data.owner), r.data.rsvp]
                            .filter(Boolean)
                            .join(' · ')}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
              {!slots.length && <p>No confirmed slots in this view.</p>}
            </div>
            {heading('Upcoming', tasks.filter((r) => !due(r) && bucket(r) === 'open').length)}
            {list(tasks.filter((r) => !due(r) && bucket(r) === 'open'))}
            <Coverage ctx={ctx} />
            {heading('Source checks')}
            {list(sources.filter((x) => x.data.state !== 'checked'))}
          </section>
        </div>
      </>
    );
  }
  function accountView(a) {
    const d = a.data,
      rows = records.filter((x) => x.account_id === a.id),
      related = (k) => rows.filter((r) => r.kind === k);
    const link = data.links?.find((l) => l.account === a.id);
    const history = rows
      .filter((x) => ['outcome', 'comment', 'submission', 'evidence'].includes(x.kind))
      .sort((a, b) => (b.data.occurredAt || '').localeCompare(a.data.occurredAt || ''));
    const claims = related('claim').filter((r) => r.data.state === 'current');
    return (
      <>
        <h1>{d.name || a.id}</h1>
        <p>
          {d.person} · {d.email} · {d.phone || 'Phone unavailable'}
        </p>
        <div className="gb-actions">
          <button onClick={() => go('accounts', { expanded: a.id, filter: '', state: '' })}>
            Source rows
          </button>
          <button onClick={() => go('meeting', { id: a.id })}>Prepare call</button>
          <button onClick={() => go('meeting', { id: a.id, edit: 'outbound' })}>
            Prepare outbound
          </button>
          {data.canReview && (
            <button onClick={() => go('private', { id: a.id })}>Private review</button>
          )}
          {link && (
            <button onClick={() => go(null, { view: 'people', entity: link.name })}>
              Open entity
            </button>
          )}
          {!native && (
            <>
              <button onClick={() => edit(a, 'notes')}>Add note</button>
              <button onClick={() => edit(a, 'comments')}>Comment</button>
            </>
          )}
        </div>
        {heading('Agreements & next steps')}
        {claims.map((r) => (
          <div key={r.id} className="gb-panel">
            <strong>{r.data.text}</strong>
            <p>
              {who(r.data.author)} · Revision {r.revision} · {short(r.data.at || r.data.occurredAt)}
            </p>
            <div className="gb-actions">
              {ref(r.data.source)}
              {ref(r.id, 'Inspect claim')}
              {!native && <button onClick={() => edit(r, 'correction')}>Correct</button>}
            </div>
          </div>
        ))}
        {related('outcome')
          .sort((a, b) => b.data.occurredAt.localeCompare(a.data.occurredAt))
          .map((r) => (
            <div className="gb-panel" key={r.id}>
              {row(r)}
              <small>
                {r.id} · r{r.revision} · {r.data.work} · {when(r.data.occurredAt, r.data.timeZone)}
              </small>
              {evidence(r)}
            </div>
          ))}
        {related('work')
          .filter((w) => ['open', 'waiting'].includes(w.data.status))
          .map(card)}
        {heading('People & deals')}
        <div className="gb-panel">
          <strong>
            {d.person} · {d.stage}
          </strong>
          <p>
            Deal owner {who(d.dealOwner)} · {d.dealId} · {d.industry}
          </p>
          <small>
            {company.id} · {a.id} · {d.entityId} · r{a.revision}
          </small>
          {evidence(a)}
        </div>
        {heading('Campaigns, signals & enrichment')}
        {list(
          rows.filter((x) => ['campaign', 'case', 'signal'].includes(x.kind) || x.data.workbook),
        )}
        {heading('Conversation history', history.length)}
        {list(history)}
      </>
    );
  }
  function reviewView(r) {
    const d = r.data,
      entries = d.entries.filter((x) => !q.state || x.state === q.state);
    return (
      <>
        <h1>{get(d.campaign)?.data.name}</h1>
        <p>{breakdown(d)}</p>
        <p>
          Review owner {who(d.owner)} · Due {short(d.dueAt)} · {d.execution}
        </p>
        <div className="gb-tabs">
          {['', 'failed', 'finished', 'excluded', 'stopped'].map((s) => (
            <button
              key={s}
              onClick={() => go('record', { id: r.id, state: s })}
              aria-pressed={(q.state || '') === s}
            >
              {s || 'All'}
            </button>
          ))}
        </div>
        {entries.map((x) => (
          <div key={x.id} className="gb-panel" tabIndex={-1} data-entry={x.id}>
            <div className="gb-line">
              <strong>{x.id}</strong>
              {tag(x.state, x.state === 'failed' ? 'warn' : '')}
            </div>
            <p>{x.reason}</p>
            <div className="gb-actions">
              {ref(x.row, 'Audience evidence')}
              {ref(x.run, 'Inspect run')}
            </div>
          </div>
        ))}
      </>
    );
  }
  function detail(r) {
    const d = r.data;
    if (r.kind === 'account') return accountView(r);
    if (r.kind === 'campaign-review') return reviewView(r);
    return (
      <>
        <h1>{caption(r)}</h1>
        {r.kind === 'run' && (
          <button className="gb-link" onClick={() => go('runs', { id: r.id })}>
            Event history
          </button>
        )}
        {['outcome', 'appointment'].includes(r.kind) && (
          <button className="gb-link" onClick={() => go('calls', { id: r.id })}>
            Calls
          </button>
        )}
        <p>{description(r)}</p>
        {controls(r)}
        {evidence(r)}
        {r.kind === 'campaign' && list(reviews.filter((v) => v.data.campaign === r.id))}
        {d.campaign && ref(d.campaign, 'Open campaign')}
        {heading('Evidence & activity')}
        <RecordFacts
          fields={{
            company: r.company_id,
            account: r.account_id,
            id: r.id,
            revision: r.revision,
            ...d,
          }}
          {...{ who, when, get }}
        />
      </>
    );
  }
  const privateLatest = new Map();
  for (const r of data?.privateReviews || [])
    if (
      r.target &&
      (!privateLatest.has(r.target) || privateLatest.get(r.target).revision < r.revision)
    )
      privateLatest.set(r.target, r);
  const personal = [...privateLatest.values()].filter(
    (r) => (r.due && r.due <= day ? 'open' : r.status.toLowerCase()) === (q.tab || 'open'),
  );
  const ctx = {
    records,
    q,
    go,
    view,
    data,
    get,
    of,
    open,
    actor,
    zone,
    short,
    now,
    when,
    stamp,
    instant,
    who,
    ref,
    controls,
    heading,
    description,
    list,
    evidence,
    ...actions,
  };
  function page() {
    if (
      ['inbound', 'calls', 'meeting', 'sources', 'revenue'].includes(view) ||
      (view === 'private' && native)
    )
      return <Desk key={view} ctx={ctx} />;
    if (view === 'day') return dayView();
    if (view === 'account' || view === 'record')
      return get(q.id) ? detail(get(q.id)) : <p>Record unavailable in this view.</p>;
    if (['signals', 'accounts', 'campaigns'].includes(view))
      return (
        <RecordsTable
          key={view}
          ctx={ctx}
          {...{ view, q, go, records, open, short, when, crm, list, heading }}
        />
      );
    if (view === 'review') {
      const cursor = of('preference').find((r) => r.data.reviewedAt)?.data.reviewedAt;
      const since = q.range || cursor?.slice(0, 10) || shift(today, -7);
      const changes = records.filter(
        (r) =>
          [
            'outcome',
            'submission',
            'comment',
            'campaign-review',
            'signal',
            'preparation',
            'request',
          ].includes(r.kind) &&
          (r.data.occurredAt || r.data.at || r.updated_at) >= (q.range || cursor || since),
      );
      return (
        <>
          <div className="gb-line">
            <h1>Team review</h1>
            <button onClick={() => go('revenue')}>
              Revenue health <ChevronRight />
            </button>
          </div>
          <div className="gb-actions">
            <label>
              Changes since{' '}
              <input
                type="date"
                value={since}
                onChange={(e) => go('review', { range: e.target.value }, true)}
              />
            </label>
            {!native && (
              <button onClick={() => send('review/acknowledge', {})}>Mark as read</button>
            )}
          </div>
          {heading('Recent activity', changes.length)}
          {list(changes)}
          {heading('Still open', issues.length)}
          {list(issues)}
          {heading('Campaign results', reviews.length)}
          {list(reviews)}
          {heading('Assigned work', work.length)}
          {list(work)}
          {heading('Execution & schedule', runs.length)}
          {list(runs)}
          {heading('Coverage')}
          {list(sources)}
        </>
      );
    }
    if (view === 'runs')
      return (
        <>
          <Desk ctx={ctx} />
          {native && (
            <>
              {heading('Manual workflow history')}
              {data.localRuns.map((x) => (
                <div key={x.id} className="gb-panel">
                  <strong>
                    {x.workflow} · {x.ended?.how || 'Open'}
                  </strong>
                  <p>
                    {x.id} · {x.startedAt} · {x.last?.content}
                  </p>
                  <button onClick={() => go(null, { view: 'workflows' })}>Open workflows</button>
                </div>
              ))}
            </>
          )}
        </>
      );
    if (view === 'definitions')
      return (
        <>
          <h1>Shared workflows</h1>
          {list(records.filter((r) => ['publication', 'draft', 'definition'].includes(r.kind)))}
        </>
      );
    return (
      <>
        <h1>{sections.find((s) => s[0] === view)?.[1] || 'Evidence'}</h1>
        {list(
          { sources, signals, inbound: of('submission') }[view] ||
            records.filter((r) => ['claim', 'evidence', 'outcome', 'comment'].includes(r.kind)),
        )}
      </>
    );
  }
  const recordSection = {
    account: 'accounts',
    campaign: 'campaigns',
    'campaign-review': 'campaigns',
    request: 'inbound',
    submission: 'inbound',
    preparation: 'inbound',
    outcome: 'calls',
    appointment: 'calls',
    signal: 'signals',
    coverage: 'sources',
    occurrence: 'runs',
    run: 'runs',
    publication: 'definitions',
    definition: 'definitions',
    draft: 'definitions',
    work: 'day',
  };
  const current = local
    ? {
        people: 'entities',
        customers: 'entities',
        meetings: 'entities',
        contexts: 'notes',
        memories: 'notes',
        doc: 'config',
      }[q.view] ||
      q.part ||
      q.view
    : view === 'record' || view === 'account' || view === 'meeting'
      ? recordSection[get(q.id)?.kind] || 'evidence'
      : view;
  const sectionName = local
    ? q.view === 'skills'
      ? 'Help'
      : {
          admin: 'Settings',
          contexts: 'Topics',
          projects: 'Projects',
          explore: 'Explore',
          search: 'Search',
          customers: 'Customers',
          meetings: 'Meetings',
        }[q.view] ||
        library.find((x) => x[0] === current)?.[1] ||
        'Brain'
    : sections.find((x) => x[0] === current)?.[1] ||
      { private: 'Private reviews', definitions: 'Shared workflows', evidence: 'Evidence' }[
        current
      ] ||
      'Activity';
  const link = (key, label, Icon, folder = false) => (
    <button
      key={key}
      aria-current={folder === local && current === key && q.view !== 'skills' ? 'page' : undefined}
      onClick={() =>
        folder
          ? go(null, key === 'skills' ? { view: 'workflows', part: 'skills' } : { view: key })
          : go(key, { state: '', filter: '' })
      }
    >
      <Icon />
      {label}
    </button>
  );
  const destinations = [
    ...sections,
    ['definitions', 'Shared workflows', Network],
    ['evidence', 'Evidence', ShieldCheck],
    ...(native ? library : []),
    ...(data?.canReview || data?.privateReviews?.length
      ? [['private', 'Private reviews', NotebookPen]]
      : []),
  ].filter(([, label]) => label.toLowerCase().includes(search.toLowerCase()));
  const matches = search
    ? records.filter((r) =>
        [caption(r), r.id, JSON.stringify(r.data)]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
    : [];
  return (
    <div className={'gb ' + (menu ? 'gb-menu' : '')}>
      {menu && !searching && <div className="gb-dim" onClick={() => setMenu(false)} />}
      <aside>
        <div className="gb-logo">
          <span>
            <ChevronUp />
            <ChevronUp />
          </span>{' '}
          GTM Brain{' '}
          <button aria-label="Close menu" onClick={() => setMenu(false)}>
            ×
          </button>
        </div>
        {searching && (
          <div
            className="ds-shade"
            onClick={() => {
              setSearching(false);
              setSearch('');
              setMenu(false);
            }}
          />
        )}
        <div className={'gb-search ' + (searching ? 'ds-active' : '')}>
          <Search />
          <input
            ref={find}
            type="search"
            value={search}
            placeholder={
              searching ? (native ? 'Search workspace and Brain' : 'Search workspace') : 'Search'
            }
            aria-label="Search activity"
            onFocus={() => setSearching(true)}
            onKeyDown={(e) => {
              if (['ArrowDown', 'Enter'].includes(e.key)) {
                e.preventDefault();
                const first = document.querySelector('.gb-results button');
                if (e.key === 'Enter') first?.click();
                else first?.focus();
              }
            }}
            onChange={(e) => {
              setSearching(true);
              setSearch(e.target.value);
            }}
          />
          <kbd>{searching ? 'Esc' : '⌘ K'}</kbd>
        </div>
        {searching ? (
          <div
            className="gb-results ds-search"
            onKeyDown={(e) => {
              if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
              e.preventDefault();
              const all = [...e.currentTarget.querySelectorAll('button')];
              const i = all.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
              (all[i] || find.current)?.focus();
            }}
          >
            {destinations.map(([key, label, Icon]) => (
              <button
                key={key}
                className="gb-row"
                onClick={() =>
                  library.some((x) => x[0] === key)
                    ? go(
                        null,
                        key === 'skills' ? { view: 'workflows', part: 'skills' } : { view: key },
                      )
                    : go(key, { state: '', filter: '' })
                }
              >
                <Icon />
                {label}
                <small>Go to</small>
              </button>
            ))}
            {!!hits?.rows.length && <small className="gb-group-label">Brain</small>}
            {hits?.rows.map((h, i) => (
              <button
                type="button"
                className="gb-row"
                key={h.kind + i}
                data-brain-result={h.kind}
                onClick={() => {
                  setSearch('');
                  setMenu(false);
                  setSearching(false);
                  h.open(project);
                }}
              >
                <span>
                  <strong>{h.label}</strong>
                  <small>{h.detail}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
            {hits?.loading && <small role="status">Searching memories…</small>}
            {hits?.coverage && <small role="status">{hits.coverage}</small>}
            {!!hits?.suggestions?.length && !matches.length && !destinations.length && (
              <>
                <small className="gb-group-label">Closest names</small>
                {hits.suggestions.map((name) => (
                  <button
                    type="button"
                    className="gb-row"
                    key={name}
                    onClick={() => {
                      setSearch(name);
                      find.current?.focus();
                    }}
                  >
                    <Search />
                    {name}
                  </button>
                ))}
              </>
            )}
            {!!matches.length && (
              <small className="gb-group-label">
                Team activity · {Math.min(matchLimit, matches.length)} of {matches.length}
              </small>
            )}
            {matches.slice(0, matchLimit).map((r) => row(r))}
            {matches.length > matchLimit && (
              <button onClick={() => setMatchLimit(matchLimit + 40)}>Show more results</button>
            )}
            {!destinations.length &&
              !matches.length &&
              !hits?.loading &&
              !hits?.rows.length &&
              !hits?.suggestions?.length && (
                <p>{data ? 'No matches in this workspace.' : 'Team activity is unavailable.'}</p>
              )}
          </div>
        ) : (
          <>
            <nav aria-label="Operations">
              <small>Operations</small>
              {sections.map((x) => link(...x))}
            </nav>
            <nav aria-label="Brain">
              <small>Brain</small>
              {link('evidence', 'Evidence', ShieldCheck)}
              {link('definitions', 'Shared workflows', Network)}
              {native && library.map((x) => link(...x, true))}
              {(data?.canReview || data?.privateReviews?.length > 0) &&
                link('private', 'Private reviews', NotebookPen)}
            </nav>
          </>
        )}
        <footer>
          <span className="gb-avatar">
            {actor.name
              ?.split(' ')
              .map((x) => x[0])
              .join('')}
          </span>
          <div>
            <strong>{actor.name}</strong>
            <small>{engineer ? 'GTM engineer' : 'Sales'}</small>
          </div>
        </footer>
      </aside>
      <div className="gb-body">
        <header>
          <button aria-label="Menu" className="gb-quiet" onClick={() => setMenu(!menu)}>
            <PanelLeft />
          </button>
          {data?.companies?.length > 1 ? (
            <select
              aria-label="Company"
              value={company.id}
              onChange={(e) => {
                epoch.current++;
                setData(null);
                setSearch('');
                setDraft(null);
                location.replace('#op=day&company=' + encodeURIComponent(e.target.value));
                location.reload();
              }}
            >
              {data.companies.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            company.name
          )}
          <ChevronRight />
          {project && (
            <>
              <span>{project}</span>
              <ChevronRight />
            </>
          )}
          <strong>{sectionName}</strong>
          <div className="gb-spacer" />
          {crm && crm.data.state !== 'checked' && (
            <button
              className="gb-quiet gb-risk"
              title={'Last successful CRM refresh · ' + when(crm.data.lastSuccess)}
              onClick={() => open(crm)}
            >
              <TriangleAlert /> CRM incomplete · {short(crm.data.lastSuccess)}
            </button>
          )}
          <button
            className="gb-quiet ds-mobile"
            aria-label="Search workspace"
            onClick={() => {
              setMenu(true);
              setSearching(true);
              find.current?.focus();
            }}
          >
            <Search />
          </button>
          <button className="gb-quiet" aria-label="Refresh" onClick={refresh}>
            <RefreshCw />
          </button>
          {native && <BrainTools native={native} go={go} section={q.view} />}
        </header>
        {!local && (
          <main>
            {error && <p role="alert">{error}</p>}
            {!error && !data && <p>Checking current activity…</p>}
            {data && (
              <>
                {(['record', 'account', 'meeting'].includes(view) ||
                  (view === 'private' && q.id)) && (
                  <button className="gb-quiet" onClick={back}>
                    <ArrowLeft /> Back
                  </button>
                )}
                {notice && (
                  <p role="status" className="gb-notice">
                    {notice}
                  </p>
                )}
                {editor}
                <React.Fragment key={JSON.stringify([company.id, actor.id, project])}>
                  {page()}
                </React.Fragment>
              </>
            )}
          </main>
        )}
      </div>
    </div>
  );
}
export default function Workspace({ native = null } = {}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? <ReadView native={native} /> : null;
}
