import { operate } from './operations';
import { authorizeDesk, desk } from './desk';
import {
  get,
  list,
  put,
  update,
  company,
  hash,
  canonical,
  HttpError,
  uid,
  type Actor,
  type Tx,
} from './db';
import { previewCases, validatePublication } from './policy';
import { ensureWork } from './intake';
function engineer(a: Actor) {
  if (a.role !== 'engineer') throw new HttpError(403, 'Engineer role required');
}
function text(value: unknown, label = 'Wording') {
  if (typeof value !== 'string' || !value.trim() || value.length > 4000)
    throw new HttpError(422, `${label} is required (up to 4000 characters)`);
  return value;
}
function date(value: unknown) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))
    throw new HttpError(422, 'A valid date is required');
  return new Date(value).toISOString();
}
async function owner(tx: Tx, id: string) {
  const c = await company(tx);
  const role = (await tx.query('SELECT brain.member_role($1,$2) role', [c.id, id])).rows[0].role;
  if (!['rep', 'engineer'].includes(role)) throw new HttpError(422, 'Choose an active team member');
  return id;
}
// Authorization precedes idempotency lookup. A replay is still a read of
// the original result, subject to current grants, ownership and evidence.
export async function authorizeMutation(tx: Tx, actor: Actor, path: string, body: any) {
  if (path === 'desk') return authorizeDesk(tx, actor, body);
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new HttpError(422, 'Invalid input');
  if (/^(demo|operations|draft|publications|import|cases)(\/|$)/.test(path)) engineer(actor);
  if (!/^work\/[^/]+\/outcomes$/.test(path)) return;
  const c = await company(tx);
  const w = await get(tx, path.split('/')[1]);
  if (
    w.kind !== 'work' ||
    w.data.owner !== actor.id ||
    !c.settings.outcomeWriters?.includes(actor.id)
  )
    throw new HttpError(403, 'Reporting is restricted to the assigned owner');
  if (w.account_id) await get(tx, w.account_id);
  if (body.evidenceId != null) {
    const evidence = await get(tx, body.evidenceId);
    if (
      evidence.kind !== 'evidence' ||
      !w.account_id ||
      evidence.account_id !== w.account_id ||
      evidence.data.purpose !== (body.kind === 'feedback' ? 'feedback' : 'call')
    )
      throw new HttpError(422, 'Evidence does not support this report');
  }
}
export async function mutate(
  tx: Tx,
  actor: Actor,
  path: string,
  body: any,
): Promise<{ status?: number; body: any }> {
  if (path === 'desk') return desk(tx, actor, body);
  // Serialize publication, pause and draft edits before reading the active
  // version, recipients and grants. Two publishers cannot claim one version.
  if (['draft', 'publications', 'publications/pause'].includes(path))
    await tx.query(
      "SELECT id FROM brain.companies WHERE id=current_setting('brain.company') FOR UPDATE",
    );
  const c = await company(tx),
    now = new Date(c.clock).toISOString();
  const segments = path.split('/'),
    id = segments[1];
  if (
    [
      'operations/booking',
      'operations/capture',
      'operations/revoke',
      'operations/campaign',
    ].includes(path)
  ) {
    engineer(actor);
    return operate(tx, path, body);
  }
  if (path === 'observations/display') {
    const r = await get(tx, body.runId);
    if (r.kind !== 'run') throw new HttpError(422, 'Run required');
    if (r.data.firstDisplayedAt) return { body: { recorded: false } };
    return {
      body: await update(tx, r, {
        firstDisplayedAt: new Date().toISOString(),
        displayedTo: actor.id,
        displayMs: Date.now() - Date.parse(r.data.receiptAt),
      }),
    };
  }
  if (path === 'draft') {
    engineer(actor);
    if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1)
      throw new HttpError(422, 'The current draft revision is required');
    return {
      body: await put(
        tx,
        { id: 'draft', kind: 'draft', data: { spec: body.spec, state: 'draft' } },
        body.expectedRevision,
      ),
    };
  }
  if (path === 'publications/preview') {
    engineer(actor);
    const draft = await get(tx, 'draft');
    const spec = body.spec ?? draft.data.spec;
    const errors = validatePublication(spec);
    if (
      !c.settings.grants.every((g: string) => typeof g === 'string') ||
      !spec.requiredCapabilities?.every((g: string) => c.settings.grants.includes(g))
    )
      errors.push('Required capability unavailable');
    await owner(tx, c.settings.dutyOwner);
    await owner(tx, c.settings.fallbackOwner);
    if (errors.length) throw new HttpError(422, errors.join('; '));
    const digest = hash(canonical(spec));
    const cases = previewCases(spec);
    const p = await put(tx, {
      id: uid('preview'),
      kind: 'preview',
      visibility: 'engineer',
      data: {
        spec,
        digest,
        draftRevision: draft.revision,
        cases,
        author: actor.id,
        testedAt: now,
        grantRevision: hash(canonical(c.settings.grants)),
        recipient: c.settings.dutyOwner,
        externalEffects: 0,
      },
    });
    return { body: p };
  }
  if (path === 'publications') {
    engineer(actor);
    const p = await get(tx, body.previewId);
    if (p.kind !== 'preview') throw new HttpError(422, 'Tested preview required');
    const draft = await get(tx, 'draft');
    if (
      draft.revision !== p.data.draftRevision ||
      hash(canonical(draft.data.spec)) !== p.data.digest
    )
      throw new HttpError(409, 'Draft changed. Preview the current version.');
    if (p.data.grantRevision !== hash(canonical(c.settings.grants)))
      throw new HttpError(409, 'Capabilities changed since preview');
    if (p.data.recipient !== c.settings.dutyOwner)
      throw new HttpError(409, 'Recipient changed since preview');
    await owner(tx, c.settings.dutyOwner);
    await owner(tx, c.settings.fallbackOwner);
    const published = await put(tx, {
      id: uid('publication'),
      kind: 'publication',
      data: {
        ...p.data,
        publisher: actor.id,
        publishedAt: now,
        version: (await list(tx, 'publication')).length + 1,
      },
    });
    await tx.query('UPDATE brain.companies SET settings=settings||$2::jsonb WHERE id=$1', [
      c.id,
      JSON.stringify({ activePublication: published.id, paused: false }),
    ]);
    await update(tx, draft, { state: 'published' });
    return { body: published };
  }
  if (path === 'publications/pause') {
    engineer(actor);
    await tx.query('UPDATE brain.companies SET settings=settings||$2::jsonb WHERE id=$1', [
      c.id,
      JSON.stringify({ paused: !!body.paused }),
    ]);
    if (!body.paused)
      for (const r of await list(tx, 'run'))
        if (r.data.state === 'waiting') {
          await update(tx, r, {
            state: 'queued',
            runtimeId: null,
            step: 'Resumed after revalidation',
          });
          await tx.query(
            'UPDATE brain.outbox SET acknowledged=false,last_attempt=NULL WHERE company_id=$1 AND run_id=$2',
            [c.id, r.id],
          );
        }
    await put(tx, {
      id: uid('activity'),
      kind: 'activity',
      data: { text: body.paused ? 'Routine paused' : 'Routine resumed', author: actor.id, at: now },
    });
    return { body: { paused: !!body.paused } };
  }
  if (segments[0] === 'claims' && segments[2] === 'corrections') {
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`${c.id}:claim:${id}`]);
    const claim = await get(tx, id);
    if (claim.kind !== 'claim') throw new HttpError(422, 'Claim required');
    const wording = text(body.text),
      source = await get(tx, body.evidenceId);
    if (source.kind !== 'evidence' || source.account_id !== claim.account_id)
      throw new HttpError(422, 'Dated evidence required');
    if (claim.revision !== body.expectedRevision) {
      const conflict = await put(tx, {
        id: uid('conflict'),
        kind: 'case',
        account: claim.account_id,
        data: {
          title: 'Competing correction',
          state: 'open',
          claim: id,
          baseRevision: body.expectedRevision,
          currentRevision: claim.revision,
          proposed: wording,
          source: source.id,
          author: actor.id,
          owner: c.settings.fallbackOwner,
          dueAt: now,
          reason: 'Another person changed this claim first. Both versions are preserved.',
        },
      });
      return {
        status: 409,
        body: { error: 'Correction retained for review', conflict, revision: claim.revision },
      };
    }
    return {
      body: await update(tx, claim, {
        text: body.action === 'withdraw' ? null : wording,
        state: body.action === 'withdraw' ? 'withdrawn' : 'current',
        reason: body.action === 'withdraw' ? wording : null,
        author: actor.id,
        source: source.id,
        scope: 'account',
        at: now,
        supersedes: claim.revision,
      }),
    };
  }
  if (segments[0] === 'cases' && segments[2] === 'decisions') {
    engineer(actor);
    const review = await get(tx, id);
    if (review.kind !== 'case' || review.data.state !== 'open')
      throw new HttpError(409, 'Review is no longer open');
    const reason = text(body.reason, 'Decision reason');
    if (body.accept) {
      const claim = await get(tx, review.data.claim);
      if (claim.revision !== body.expectedRevision) throw new HttpError(409, 'Claim changed again');
      await update(tx, claim, {
        text: review.data.proposed,
        state: 'current',
        author: actor.id,
        source: review.data.source,
        reason,
        at: now,
      });
    }
    return {
      body: await update(tx, review, {
        state: 'resolved',
        reason,
        decidedBy: actor.id,
        decision: body.accept ? 'accepted' : 'kept-current',
        at: now,
      }),
    };
  }
  if (segments[0] === 'accounts' && ['notes', 'comments', 'next-steps'].includes(segments[2])) {
    const account = await get(tx, id);
    if (account.kind !== 'account') throw new HttpError(422, 'Account required');
    const wording = text(body.text);
    if (segments[2] === 'next-steps')
      return {
        body: await put(tx, {
          id: uid('work'),
          kind: 'work',
          account: id,
          data: {
            kind: 'next-step',
            title: wording,
            status: 'open',
            owner: await owner(tx, body.owner),
            fallback: c.settings.fallbackOwner,
            dueAt: date(body.dueAt),
            reason: 'Explicit next step',
            author: actor.id,
            evidence: [],
          },
        }),
      };
    return {
      body: await put(tx, {
        id: uid('note'),
        kind: segments[2] === 'comments' ? 'comment' : 'evidence',
        account: id,
        data: {
          title: segments[2] === 'comments' ? 'Team comment' : 'Team note',
          text: wording,
          author: actor.id,
          occurredAt: now,
          observedAt: now,
          source: 'Team report',
          verification: 'reported',
        },
      }),
    };
  }
  if (/^work\/[^/]+\/outcomes$/.test(path)) {
    const w = await get(tx, id);
    if (w.kind !== 'work') throw new HttpError(422, 'Work item required');
    if (w.revision !== body.expectedRevision)
      throw new HttpError(409, 'Work changed. Review the current state.');
    if (!['open', 'waiting'].includes(w.data.status))
      throw new HttpError(409, 'Work already closed');
    if (!['attempt', 'reached', 'feedback', 'waive', 'complete'].includes(body.kind))
      throw new HttpError(422, 'Choose an outcome');
    const wording = text(body.text),
      outcomeId = uid('outcome');
    if (body.kind === 'reached' && !['contact', 'callback'].includes(w.data.kind))
      throw new HttpError(422, 'Reached applies to a contact or callback');
    if (body.kind === 'feedback' && !['feedback', 'callback'].includes(w.data.kind))
      throw new HttpError(422, 'Feedback applies to feedback or callback work');
    if (
      body.kind === 'complete' &&
      !['next-step', 'review', 'intake', 'meeting-prep'].includes(w.data.kind)
    )
      throw new HttpError(422, 'This work requires its own verification');
    if (w.data.kind === 'crm-confirmation')
      throw new HttpError(422, 'CRM completion requires an independent source read');
    let linkedFeedback = null;
    if (body.kind === 'feedback') {
      if (!body.evidenceId) throw new HttpError(422, 'Select feedback evidence');
      const evidence = await get(tx, body.evidenceId);
      if (w.data.kind === 'callback') {
        if (!w.data.feedbackWork)
          throw new HttpError(422, 'Choose the specific feedback obligation');
        linkedFeedback = await get(tx, w.data.feedbackWork);
        if (
          linkedFeedback.kind !== 'work' ||
          linkedFeedback.data.kind !== 'feedback' ||
          linkedFeedback.account_id !== w.account_id ||
          linkedFeedback.data.owner !== actor.id ||
          !['open', 'waiting'].includes(linkedFeedback.data.status)
        )
          throw new HttpError(422, 'Check the linked feedback obligation');
      }
      if (
        evidence.kind !== 'evidence' ||
        evidence.account_id !== w.account_id ||
        evidence.data.purpose !== 'feedback' ||
        (evidence.data.work && evidence.data.work !== (linkedFeedback ?? w).id) ||
        evidence.data.verification !== 'verified fixture'
      )
        throw new HttpError(422, 'Evidence does not verify this feedback');
      // Older proof may have no explicit work ID. Bind it to the first
      // authorized report, including when two promises are settled at once.
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `${c.id}:feedback:${evidence.id}`,
      ]);
      const used = await tx.query(
        `SELECT 1 FROM brain.records WHERE company_id=$1 AND kind='outcome'
         AND data->>'kind'='feedback' AND data->'evidence' ? $2 LIMIT 1`,
        [c.id, evidence.id],
      );
      if (used.rowCount) throw new HttpError(422, 'Evidence already used for feedback');
    }
    if (body.kind === 'attempt' && !['callback', 'contact'].includes(w.data.kind))
      throw new HttpError(422, 'Attempt requires a call');
    const occurredAt = date(body.occurredAt ?? now);
    if (Date.parse(occurredAt) > Date.parse(now))
      throw new HttpError(422, 'Call cannot be in the future');
    const zone = body.timeZone ?? c.timezone;
    if (
      typeof zone !== 'string' ||
      (!Intl.supportedValuesOf('timeZone').includes(zone) && zone !== 'UTC')
    )
      throw new HttpError(422, 'Choose a time zone');
    const callbackDate =
      body.kind === 'reached' && body.callbackAt != null ? date(body.callbackAt) : null;
    if (callbackDate && Date.parse(callbackDate) <= Date.parse(now))
      throw new HttpError(422, 'Callback must be in the future');
    const o = await put(tx, {
      id: outcomeId,
      kind: 'outcome',
      account: w.account_id,
      data: {
        kind: body.kind,
        text: wording,
        author: actor.id,
        occurredAt,
        savedAt: new Date().toISOString(),
        timeZone: zone,
        work: id,
        workRevision: w.revision,
        authorName: actor.name,
        evidence: [
          ...new Set([...(w.data.evidence ?? []), ...(body.evidenceId ? [body.evidenceId] : [])]),
        ],
        verification: body.kind === 'feedback' ? 'verified fixture' : 'reported',
      },
    });
    const result = await update(tx, w, {
      status: body.kind === 'attempt' ? 'open' : body.kind === 'waive' ? 'waived' : 'fulfilled',
      lastOutcome: o.id,
      outcomeRevision: o.revision,
      proof: body.evidenceId ?? o.id,
      closedAt: body.kind === 'attempt' ? null : now,
    });
    let callback = null;
    if (callbackDate)
      callback = await ensureWork(tx, w.account_id, `callback:${w.id}`, {
        kind: 'callback',
        title: w.data.feedbackWork
          ? 'Call back for introduction feedback'
          : 'Call back as requested',
        owner: w.data.owner,
        fallback: w.data.fallback,
        status: 'open',
        dueAt: callbackDate,
        reason: 'Callback requested during the reported conversation.',
        timeZone: zone,
        outcomeRevision: o.revision,
        parentWork: w.id,
        feedbackWork: w.data.feedbackWork,
        evidence: [o.id],
        crmStatus: 'open',
      });
    if (linkedFeedback)
      await update(tx, linkedFeedback, {
        status: 'fulfilled',
        proof: body.evidenceId,
        closedAt: now,
        lastOutcome: o.id,
        outcomeRevision: o.revision,
      });
    return { body: { outcome: o, work: result, callback } };
  }
  if (segments[0] === 'preferences') {
    const item = await get(tx, id);
    if (!['work', 'signal', 'campaign-review', 'account'].includes(item.kind))
      throw new HttpError(422, 'Choose a visible item');
    if (!['keep', 'snooze', 'clear'].includes(body.action))
      throw new HttpError(422, 'Invalid view preference');
    return {
      body: await put(tx, {
        id: `pref-${actor.id}-${id}`,
        kind: 'preference',
        account: item.account_id ?? (item.kind === 'account' ? item.id : null),
        visibility: `user:${actor.id}`,
        data: {
          owner: actor.id,
          item: id,
          evidence: [item.id],
          keep: body.action === 'keep',
          snoozeUntil: body.action === 'snooze' ? date(body.until) : null,
          at: now,
        },
      }),
    };
  }
  if (path === 'review/acknowledge')
    return {
      body: await put(tx, {
        id: `review-cursor-${actor.id}`,
        kind: 'preference',
        visibility: `user:${actor.id}`,
        data: { reviewedAt: now, owner: actor.id },
      }),
    };
  if (path === 'review/proposal') {
    const occurrence = await get(tx, 'review-today');
    if (body.occurrenceId !== occurrence.id) throw new HttpError(422, 'Unknown review occurrence');
    const max = (await tx.query('SELECT COALESCE(max(seq),0)::int seq FROM brain.changes')).rows[0]
      .seq;
    if (body.inputRevision !== max) throw new HttpError(409, 'Review is stale; read current work');
    for (const s of body.suggestions ?? []) {
      const w = await get(tx, s.workId);
      if (w.kind !== 'work' || !['open', 'waiting'].includes(w.data.status))
        throw new HttpError(409, 'Suggested work is no longer open');
    }
    return {
      body: await update(tx, occurrence, {
        state: 'received',
        suggestions: body.suggestions,
        author: actor.id,
        at: now,
      }),
    };
  }
  if (path === 'import/resume') {
    engineer(actor);
    if (!(await list(tx, 'submission')).some((r) => r.id === 'history-page-2'))
      await put(tx, {
        id: 'history-page-2',
        kind: 'submission',
        account: c.id === 'relay' ? 'northwind' : 'atlas',
        key: 'signup-0:r1',
        data: {
          submissionId: 'signup-0',
          sourceRevision: 1,
          formVersion: 'form-v0',
          answers: { teams: 1, request: 'First interest in introductions' },
          occurredAt: '2026-11-05T10:00:00.000Z',
          mode: 'history',
          eligible: false,
          source: 'form-fixture',
        },
      });
    const coverage = await get(tx, 'source-history');
    return {
      body: await update(tx, coverage, {
        state: 'checked',
        cursor: 2,
        checkedTo: now,
        lastSuccess: now,
        lastAttempt: now,
        gap: null,
        missing: [],
      }),
    };
  }
  if (path === 'import/manifest') {
    engineer(actor);
    if (body.manifestId !== 'synthetic-share-v1')
      throw new HttpError(422, 'Only the reviewed synthetic manifest is supported in M1');
    const existing = (await list(tx, 'evidence')).find((x) => x.id === 'shared-local-note');
    if (existing)
      return {
        body: {
          imported: 0,
          reused: 1,
          records: [existing.id],
          excluded: ['private source', 'machine paths', 'chat history'],
          writer: 'service',
        },
      };
    const row = await put(tx, {
      id: 'shared-local-note',
      kind: 'evidence',
      account: c.id === 'relay' ? 'northwind' : 'atlas',
      data: {
        title: 'Selected local note',
        text: 'Three introductions requested. Feedback will be collected by the rep.',
        source: 'synthetic-share-v1 / note-1',
        author: 'alex',
        occurredAt: '2026-12-10T09:00:00.000Z',
        verification: 'reported',
      },
    });
    return {
      body: {
        imported: 1,
        reused: 0,
        records: [row.id],
        excluded: ['private source', 'machine paths', 'chat history'],
        writer: 'service',
      },
    };
  }
  if (path.startsWith('demo/')) {
    engineer(actor);
    if (process.env.DEMO_MODE !== '1') throw new HttpError(403, 'Fixture controls unavailable');
    if (path === 'demo/source-scenario') {
      const account = await get(tx, body.accountId);
      if (account.kind !== 'account') throw new HttpError(422, 'Account required');
      const campaign = (await list(tx, 'campaign')).find((r) => r.account_id === account.id);
      if (campaign)
        await update(tx, campaign, {
          offer: body.sameOffer ? 'community' : 'operators',
          active: true,
        });
      await put(tx, {
        id: `fixture-booking-${account.id}`,
        kind: 'booking',
        account: account.id,
        data: {
          id: `calendar-${account.id}-1`,
          offer: 'community',
          confirmed: body.booked === true,
          startsAt: new Date(Date.parse(now) + 86400000).toISOString(),
          host: c.settings.dutyOwner,
          source: 'Read-only calendar fixture',
          verification: body.booked ? 'verified fixture' : 'not confirmed',
        },
      });
      return { body: { scenarioConfigured: true, account: account.id, providerWrites: 0 } };
    }
    if (path === 'demo/clock') {
      const at = date(body.at);
      await tx.query('UPDATE brain.companies SET clock=$2 WHERE id=$1', [c.id, at]);
      await put(tx, {
        id: uid('clock'),
        kind: 'activity',
        data: { text: 'Demo clock changed', at, author: actor.id },
      });
      return { body: { clock: at } };
    }
    if (path === 'demo/settings') {
      const allowed: any = {};
      if (['fixture-score', 'fixture-alternate', 'fixture-unavailable'].includes(body.adapter))
        allowed.adapter = body.adapter;
      if ([null, 'after-intake', 'after-start'].includes(body.fault)) allowed.fault = body.fault;
      if (typeof body.revokeGrant === 'boolean')
        allowed.grants = body.revokeGrant
          ? ['submissions.read', 'enrichment.read', 'campaigns.read']
          : ['crm.read', 'submissions.read', 'enrichment.read', 'campaigns.read'];
      await tx.query('UPDATE brain.companies SET settings=settings||$2::jsonb WHERE id=$1', [
        c.id,
        JSON.stringify(allowed),
      ]);
      await put(tx, {
        id: uid('activity'),
        kind: 'activity',
        data: { text: 'Synthetic adapter configuration changed', author: actor.id, at: now },
      });
      return { body: allowed };
    }
    if (path === 'demo/feedback') {
      const account = await get(tx, body.accountId);
      return {
        body: await put(tx, {
          id: `feedback-proof-${account.id}`,
          kind: 'evidence',
          account: account.id,
          data: {
            title: 'Verified feedback receipt',
            text: 'Acorn and Coast introductions were useful. Please continue the pilot with three teams.',
            source: 'Independent fixture inbox read',
            sourceId: 'feedback-message-47',
            purpose: 'feedback',
            work: 'feedback-first',
            verification: 'verified fixture',
            occurredAt: now,
            observedAt: now,
          },
        }),
      };
    }
    if (path === 'demo/crm-confirm') {
      const w = await get(tx, 'crm-task');
      return {
        body: await update(tx, w, {
          status: 'fulfilled',
          crmStatus: 'closed',
          proof: 'crm-task-41.r4',
          verifiedAt: now,
          reason: 'Independent read-only fixture read confirms closed status',
        }),
      };
    }
    if (path === 'demo/retry-source') {
      const cov = await get(tx, body.id);
      if (cov.kind !== 'coverage') throw new HttpError(422, 'Source required');
      return {
        body: await update(tx, cov, {
          state: body.fail ? 'failed' : 'checked',
          lastAttempt: now,
          lastSuccess: body.fail ? cov.data.lastSuccess : now,
          gap: body.fail ? 'Synthetic provider read failed' : null,
        }),
      };
    }
  }
  throw new HttpError(404, 'Operation unavailable');
}
