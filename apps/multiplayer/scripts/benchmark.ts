import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { api, login, waitFor } from '../test/helpers';
const token = await login();
assert.equal((await api(token, 'v1/companies/relay/demo/reset', {})).status, 200);
for (const company of ['relay', 'verdant']) {
  const p = await api(token, `v1/companies/${company}/publications/preview`, {});
  assert.equal(p.status, 200);
  assert.equal(
    (await api(token, `v1/companies/${company}/publications`, { previewId: p.body.id })).status,
    200,
  );
}
const samples: { company: string; run: string; acceptedMs: number; visibleMs: number }[] = [];
const begin = Date.now();
for (let burst = 0; burst < 10; burst++) {
  const submissions = Promise.all(
    Array.from({ length: 10 }, async (_, index) => {
      const i = burst * 10 + index,
        company = i % 2 ? 'verdant' : 'relay',
        root = `v1/companies/${company}/`,
        start = Date.now();
      const response = await api(token, root + 'demo/event', {
        accountId: company === 'relay' ? 'northwind' : 'atlas',
        eventId: `bench-event-${i}`,
        submissionId: `bench-submission-${i}`,
      });
      assert.equal(response.status, 202);
      const acceptedMs = Date.now() - start;
      const s = await api(token, root + 'day');
      assert.equal(s.status, 200);
      assert.ok(s.body.records.some((r: any) => r.id === response.body.receipt.submissionId));
      assert.ok(
        s.body.records.some(
          (r: any) =>
            r.kind === 'work' &&
            r.data.kind === 'intake' &&
            r.data.parentRun === response.body.receipt.runId &&
            r.data.owner,
        ),
      );
      samples.push({
        company,
        run: response.body.receipt.runId,
        acceptedMs,
        visibleMs: Date.now() - start,
      });
    }),
  );
  // Resume both incomplete history pages concurrently with the fourth burst.
  await Promise.all([
    submissions,
    ...(burst === 3
      ? ['relay', 'verdant'].map(async (company) => {
          const report = await api(token, `v1/companies/${company}/import/resume`, {});
          assert.equal(report.status, 200);
          assert.equal(report.body.data.cursor, 2);
        })
      : []),
  ]);
}
const completed = await waitFor(
  async () => {
    const all = await Promise.all(
      ['relay', 'verdant'].map(async (c) => {
        const rows = (await api(token, `v1/companies/${c}/day`)).body.records;
        return rows
          .filter((r: any) => r.kind === 'run')
          .map((r: any) => {
            const d = rows.find((x: any) => x.id === r.data.decision);
            return {
              ...r,
              owned:
                !!d?.data.owner &&
                d.data.handoffs.some((id: string) =>
                  rows.some(
                    (x: any) =>
                      x.id === id && x.data.kind === 'contact' && x.data.owner === d.data.owner,
                  ),
                ),
            };
          });
      }),
    );
    return all.flat();
  },
  (rows) => rows.length === 100 && rows.every((r: any) => r.data.state === 'succeeded'),
  60000,
);
const distribution = (xs: number[]) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return {
    samples: xs.length,
    min: sorted[0],
    p50: sorted[Math.ceil(xs.length * 0.5) - 1],
    p95: sorted[Math.ceil(xs.length * 0.95) - 1],
    max: sorted.at(-1),
  };
};
assert.equal(new Set(samples.map((s) => s.run)).size, 100);
assert.ok(
  completed.every((r: any) => r.owned && samples.some((s) => s.run === r.id)),
  'Every run needs a decision with an assigned contact',
);
const result = {
  label: 'Synthetic local measurement. API visibility, not browser paint.',
  count: 100,
  companies: 2,
  burstSize: 10,
  historyImportDuringRun: true,
  elapsedMs: Date.now() - begin,
  acceptedMs: distribution(samples.map((s) => s.acceptedMs)),
  authorizedReadVisibilityMs: distribution(samples.map((s) => s.visibleMs)),
  receiptToDecisionMs: distribution(completed.map((r: any) => r.data.routingMs)),
  overFiveSeconds: samples.filter((s) => s.visibleMs > 5000).length,
  overSixtySeconds: completed.filter((r: any) => r.data.routingMs > 60000).length,
  failed: completed.filter((r: any) => r.data.state !== 'succeeded').length,
  externalEffects: completed.reduce((sum: number, r: any) => sum + r.data.externalEffects, 0),
  measuredAt: new Date().toISOString(),
};
mkdirSync('output', { recursive: true });
writeFileSync('output/benchmark.json', JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
