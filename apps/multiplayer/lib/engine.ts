import { transaction, get, list, put, update, company, uid } from './db';
import { evaluate, type DecisionInput } from './policy';
import {
  ensureWork,
  lockSignup,
  retainAssignment,
  roster,
  signupRevisions,
  stopReview,
  workByKey,
} from './intake';

const active = (status: string) => ['open', 'waiting'].includes(status);
const permitted = (settings: any) =>
  !settings.paused &&
  ['crm.read', 'enrichment.read', 'submissions.read', 'campaigns.read'].every((g) =>
    settings.grants.includes(g),
  );
export async function claimRun(cid: string, runId: string, runtimeId: string) {
  return transaction(cid, 'worker', async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [runId]);
    let r;
    try {
      r = await get(tx, runId);
    } catch {
      return null;
    }
    const c = await company(tx);
    if (r.data.epoch !== c.settings.epoch || ['succeeded', 'canceled'].includes(r.data.state))
      return null;
    if (!permitted(c.settings)) {
      await update(tx, r, {
        state: 'waiting',
        step: 'Paused or grant revoked',
        blocker: 'Current publication or read grant is inactive',
      });
      return null;
    }
    if (
      r.data.runtimeId &&
      r.data.runtimeId !== runtimeId &&
      Date.parse(r.data.leaseUntil) > Date.now()
    )
      return null;
    const generation = r.data.generation + 1;
    await update(tx, r, {
      state: 'running',
      step: 'Claimed by Workflow SDK',
      generation,
      runtimeId,
      attempts: r.data.attempts + 1,
      leaseUntil: new Date(Date.now() + 30000).toISOString(),
      startedAt: new Date().toISOString(),
    });
    return { generation, epoch: c.settings.epoch };
  });
}
export async function readDecision(cid: string, runId: string) {
  return transaction(cid, 'worker', async (tx) => {
    const r = await get(tx, runId),
      trigger = await get(tx, r.data.submission),
      p = await get(tx, r.data.publication),
      c = await company(tx);
    // Keep the original trigger on the run. A correction can replace its
    // evaluation input without relabeling another signup's evidence.
    const revisions = await signupRevisions(tx, trigger.data.submissionId);
    const s = revisions.find((x) => x.data.mode === 'live') ?? trigger;
    const a = s.account_id ? await get(tx, s.account_id) : null;
    const campaigns = (a ? await list(tx, 'campaign') : [])
      .filter((x) => x.account_id === s.account_id)
      .map((x) => ({ id: x.id, offer: x.data.offer, active: x.data.active }));
    const booking = (a ? await list(tx, 'booking') : []).find(
      (x) =>
        x.account_id === s.account_id &&
        x.data.confirmed &&
        x.data.offer === s.data.offer &&
        Date.parse(x.data.startsAt) > Date.parse(r.data.evaluatedAt),
    )?.data;
    const input: DecisionInput = {
      identity: a?.data.identity === 'verified' ? s.data.identity : 'ambiguous',
      offer: s.data.offer,
      mode: s.data.mode,
      values: a ? (s.data.values ?? a.data.values ?? {}) : {},
      observedAt: s.data.values ? (s.data.observedAt ?? s.data.occurredAt) : a?.data.observedAt,
      campaigns,
      booking: booking as any,
      readFailed: c.settings.adapter === 'fixture-unavailable',
    };
    // Adapter substitution changes the mapped input, not the routing code.
    if (c.settings.adapter === 'fixture-alternate' && a)
      input.values = { ...input.values, fit_score: 88 };
    const decision = evaluate(p.data.spec, input, r.data.evaluatedAt);
    const evidence = [s.id];
    if (!s.data.values && a) evidence.push(a.data.latestSubmission ?? a.id);
    return {
      decision,
      account: s.account_id,
      submission: s.id,
      submissionId: s.data.submissionId,
      offer: s.data.offer,
      evidence,
      owner: a?.data.owner ?? c.settings.dutyOwner,
      fallback: c.settings.fallbackOwner,
      cycle: a?.data.cycle ?? s.id,
      dueAt: new Date(
        Date.parse(r.data.evaluatedAt) + p.data.spec.timing.reviewWithinMinutes * 60000,
      ).toISOString(),
      accountRevision: a?.revision ?? null,
    };
  });
}
export async function finishRun(
  cid: string,
  runId: string,
  claim: { generation: number; epoch: string },
  basis: Awaited<ReturnType<typeof readDecision>>,
) {
  return transaction(cid, 'worker', async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [runId]);
    let r;
    try {
      r = await get(tx, runId);
    } catch {
      return { state: 'stale' };
    }
    await lockSignup(tx, cid, basis.submissionId);
    await tx.query('SELECT id FROM brain.companies WHERE id=$1 FOR SHARE', [cid]);
    const c = await company(tx);
    if (
      r.data.generation !== claim.generation ||
      c.settings.epoch !== claim.epoch ||
      r.data.state !== 'running' ||
      Date.parse(r.data.leaseUntil) <= Date.now()
    )
      return { state: 'stale' };
    if (!permitted(c.settings)) {
      await update(tx, r, { state: 'waiting', step: 'Current grant or publication is paused' });
      return { state: 'waiting' };
    }
    const latest = (await signupRevisions(tx, basis.submissionId)).find(
      (x) => x.data.mode === 'live',
    );
    const accountRevision = basis.account
      ? (
          await tx.query(
            'SELECT revision FROM brain.records WHERE company_id=$1 AND id=$2 FOR SHARE',
            [cid, basis.account],
          )
        ).rows[0]?.revision
      : null;
    if (latest?.id !== basis.submission || accountRevision !== basis.accountRevision) {
      await update(tx, r, {
        state: 'queued',
        step: 'Source changed; reconcile current revision',
        runtimeId: null,
      });
      await tx.query(
        'UPDATE brain.outbox SET acknowledged=false,last_attempt=NULL WHERE company_id=$1 AND run_id=$2',
        [cid, runId],
      );
      return { state: 'reconcile' };
    }
    const team = await roster(tx);
    if (!team.has(basis.fallback)) {
      await update(tx, r, {
        state: 'waiting',
        step: 'Fallback unavailable; administrator repair required',
      });
      return { state: 'waiting' };
    }
    let owner = [basis.owner, c.settings.dutyOwner].find((id) => team.has(id)) ?? basis.fallback;
    const d = basis.decision;
    const handoffs: string[] = [];
    let nextCheck = null;
    let terminalReason = null;
    if (['qualified', 'uncertain', 'confirmedBooking'].includes(d.branch)) {
      const kind =
        d.branch === 'qualified'
          ? 'contact'
          : d.branch === 'confirmedBooking'
            ? 'meeting-prep'
            : 'review';
      let w = await ensureWork(
        tx,
        basis.account,
        `${basis.account ?? basis.submission}:${kind}:${basis.cycle}`,
        {
          title:
            kind === 'contact'
              ? 'Follow up on the latest request'
              : kind === 'review'
                ? 'Review qualification'
                : 'Prepare confirmed meeting',
          kind,
          owner,
          fallback: basis.fallback,
          dueAt: basis.dueAt,
          reason: d.reasons.join('. '),
          evidence: basis.evidence,
          parentRun: runId,
        },
      );
      // Follow this exact commitment's successors. A different promise
      // on the account cannot stand in for the one already fulfilled.
      while (kind === 'contact' && !active(w.data.status)) {
        const next = await workByKey(tx, `callback:${w.id}`);
        if (!next) break;
        w = next;
      }
      if (active(w.data.status)) {
        w = await retainAssignment(tx, w, team, owner, basis.fallback);
        owner = w.data.owner;
        handoffs.push(w.id);
        nextCheck = w.data.dueAt;
      } else {
        terminalReason = `The ${w.data.kind} for this cycle was already ${w.data.status}.`;
      }
    }
    if (d.blocks.length && basis.account) {
      const w = await stopReview(
        tx,
        basis.account,
        basis.offer,
        owner,
        basis.fallback,
        r.data.evaluatedAt,
        basis.submission,
        d.blocks,
      );
      if (active(w.data.status)) {
        handoffs.push(w.id);
        nextCheck ??= w.data.dueAt;
      }
    }
    const decision = await put(tx, {
      id: uid('decision'),
      kind: 'decision',
      account: basis.account,
      key: runId,
      data: {
        ...d,
        owner,
        fallback: basis.fallback,
        submission: basis.submission,
        policyDigest: r.data.digest,
        evaluatedAt: r.data.evaluatedAt,
        evidence: basis.evidence,
        handoffs,
        nextCheck,
        terminalReason: terminalReason ?? (handoffs.length ? null : d.reasons.join('. ')),
        run: runId,
      },
    });
    const intake = await workByKey(tx, `triage:${basis.submissionId}`);
    if (
      intake?.data.kind === 'intake' &&
      intake.data.parentRun === runId &&
      intake.data.status === 'open'
    )
      await update(tx, intake, {
        status: 'fulfilled',
        reason: 'Intake routed with a recorded decision and any required successor work.',
        proof: decision.id,
      });
    await update(tx, r, {
      state: 'succeeded',
      step: 'Decision and owned handoff committed',
      decision: decision.id,
      completedAt: new Date().toISOString(),
      routingMs: Date.now() - Date.parse(r.data.receiptAt),
      handoffs,
      externalEffects: 0,
    });
    return { state: 'succeeded', decision: decision.id };
  });
}
export async function sweep(cid: string) {
  return transaction(cid, 'worker', async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`${cid}:sweep`]);
    const c = await company(tx);
    const now = new Date(c.clock).getTime();
    const team = await roster(tx);
    const escalated = new Set((await list(tx, 'escalation')).map((r) => r.business_key));
    for (const work of await list(tx, 'work')) {
      if (!active(work.data.status)) continue;
      const w = await retainAssignment(
        tx,
        work,
        team,
        c.settings.dutyOwner,
        c.settings.fallbackOwner,
      );
      if (Date.parse(w.data.dueAt) < now) {
        const key = `escalation:${w.id}:1`;
        if (!escalated.has(key))
          await put(tx, {
            id: uid('escalation'),
            kind: 'escalation',
            account: w.account_id,
            key,
            data: {
              work: w.id,
              level: 1,
              owner: w.data.owner,
              fallback: w.data.fallback,
              title: w.data.title,
              at: new Date(c.clock).toISOString(),
              reason: 'Commitment overdue. Acknowledgement does not close it.',
            },
          });
      }
    }
    // A runtime start receipt is not a claim. Reoffer only queued work
    // whose runtime never reached claimRun within the lease interval.
    await tx.query(
      `UPDATE brain.outbox o SET acknowledged=false,last_attempt=NULL
       FROM brain.records r WHERE o.company_id=$1 AND o.acknowledged
       AND (o.last_attempt IS NULL OR o.last_attempt < now() - interval '30 seconds')
       AND r.company_id=o.company_id AND r.id=o.run_id AND r.kind='run'
       AND r.data->>'state'='queued'`,
      [cid],
    );
    for (const r of await list(tx, 'run'))
      if (r.data.state === 'running' && Date.parse(r.data.leaseUntil) < Date.now()) {
        await update(tx, r, {
          state: 'queued',
          runtimeId: null,
          step: 'Expired worker claim recovered',
        });
        await tx.query(
          'UPDATE brain.outbox SET acknowledged=false,last_attempt=NULL WHERE company_id=$1 AND run_id=$2',
          [cid, r.id],
        );
      }
    const hb = (await list(tx, 'health')).find((r) => r.id === 'worker-health');
    if (!hb || Date.now() - Date.parse(hb.data.heartbeat) > 10000)
      await put(tx, {
        id: 'worker-health',
        kind: 'health',
        data: {
          heartbeat: new Date().toISOString(),
          source: 'Company service',
          runtime: 'Workflow SDK / Postgres World',
        },
      });
  });
}
