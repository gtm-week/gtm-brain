import assert from 'node:assert/strict';
import { canonical, hash, transaction, put } from '../lib/db.ts';
export async function deskFixture(ctx) {
  assert.match(ctx.id, /^fern-[0-9a-f]{8}$/);
  const write = async (body) => {
    const result = await ctx.ask('desk', body);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body.id;
  };
  for (const [account, buyer, text, stage] of [
    ['ridge', 'Nina Hill', 'Can we review how a new region gets a dedicated owner?', 0],
    ['clover', 'Omar Wells', 'Could you walk us through a campaign handoff?', 1],
    ['tandem', 'Lena Park', 'How do we keep meeting notes attached to the right account?', 2],
    ['orchard', 'Maya Singh', 'We need a repeatable process for German sales hires.', 3],
    ['fieldnote', 'Robin Cole', 'Can we pilot a shared handoff with the analytics team?', 5],
    ['kiln', 'Alex Frost', 'Can our two design teams review a pilot together?', 6],
  ]) {
    const target = await write({ action: 'request', target: account, revision: 1, buyer, text });
    const commands = [
      { action: 'assign', owner: ctx.rep },
      {
        action: 'book',
        start:
          stage >= 4
            ? '2026-12-11T12:00:00Z'
            : stage === 3
              ? '2026-12-14T10:30:00Z'
              : '2026-12-14T14:00:00Z',
        proof: 'Confirmed by ' + buyer + ' in the invitation.',
      },
      {
        action: 'prepare',
        text:
          'Confirm the current workflow with ' +
          buyer +
          '. Identify the next decision and agree who owns it.',
      },
      {
        action: 'notes',
        attendance: 'attended',
        text: buyer + ' asked for a short pilot scope with one success measure.',
      },
      {
        action: 'proposal',
        text: 'Two teams will trial a single intake queue. Review missed handoffs after two weeks.',
      },
      { action: 'review' },
    ];
    for (const [revision, fields] of commands.slice(0, stage).entries())
      await write({ target, revision, ...fields });
  }
  const id = 'appointment:ridge-discovery';
  const segments = [
    [0, 'Casey Reed', 'Which handoff should we look at first?'],
    [8, 'Nina Hill', 'We opened a German office, but new enquiries still reach our central team.'],
    [22, 'Casey Reed', 'When should the regional lead take over?'],
    [34, 'Nina Hill', 'Within one working day. I need to see who accepted the request.'],
    [52, 'Casey Reed', 'Let’s review the ownership trail together next time.'],
  ];
  await transaction(ctx.id, ctx.engineer, async (tx) => {
    await put(tx, {
      id,
      kind: 'appointment',
      account: 'ridge',
      visibility: 'engineer',
      data: {
        occurrence: 'ridge-discovery',
        sourceRevision: 1,
        title: 'Regional handoff',
        host: ctx.rep,
        status: 'confirmed',
        origin: 'inbound',
        start: '2026-12-11T09:30:00Z',
        preparedAt: '2026-12-11T08:30:00Z',
        retention: 'stored',
        evidence: ['ridge'],
      },
    });
    await tx.query('INSERT INTO brain.call_archive VALUES($1,$2,$3,$4)', [
      ctx.id,
      id,
      hash(canonical(segments)),
      JSON.stringify(segments),
    ]);
  });
}
