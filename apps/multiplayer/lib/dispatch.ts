import { start } from 'workflow/api';
import { inboundWorkflow } from '../workflows/inbound';
import { pool, transaction, company, get } from './db';
import { sweep } from './engine';
export async function dispatch(cid: string) {
  const starts = await transaction(cid, 'worker', async (tx) => {
    const c = await company(tx);
    if (c.settings.paused || c.settings.fault === 'after-intake') return [];
    const q = await tx.query(
      `SELECT * FROM brain.outbox WHERE company_id=$1 AND NOT acknowledged AND (last_attempt IS NULL OR last_attempt<now()-interval '5 seconds') FOR UPDATE SKIP LOCKED`,
      [cid],
    );
    for (const row of q.rows)
      await tx.query(
        'UPDATE brain.outbox SET last_attempt=now(),attempts=attempts+1 WHERE company_id=$1 AND run_id=$2',
        [cid, row.run_id],
      );
    return q.rows;
  });
  for (const entry of starts) {
    try {
      const runtime = await start(inboundWorkflow, [cid, entry.run_id]);
      await transaction(cid, 'worker', async (tx) => {
        const c = await company(tx);
        if (c.settings.fault === 'after-start') return;
        await tx.query(
          'UPDATE brain.outbox SET runtime_id=$3,acknowledged=true WHERE company_id=$1 AND run_id=$2',
          [cid, entry.run_id, runtime.runId],
        );
      });
    } catch {
      /* Durable outbox remains eligible for the recovery sweep. */
    }
  }
}
export async function recover() {
  const eligible = await pool.query('SELECT brain.worker_companies() AS id');
  for (const { id } of eligible.rows) {
    try {
      await sweep(id);
      await dispatch(id);
    } catch {
      console.error('Recovery deferred for one company');
    }
  }
}
