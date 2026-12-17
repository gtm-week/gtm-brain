import assert from 'node:assert/strict';
import { transaction, get, put } from '../lib/db.ts';

// Fictional, read-only provider observations in the same company as the handoff.
export async function tableEvidence({ id, engineer }) {
  assert.match(id, /^fern-[0-9a-f]{8}$/);
  assert.equal(
    process.env.DEMO_ADMIN_DATABASE_URL,
    'postgresql://demo_owner@127.0.0.1:56528/brain_m1',
  );
  return transaction(id, engineer, async (tx) => {
    const add = async (key, account, data, kind = 'evidence') => {
      assert.equal(
        (await tx.query('SELECT id FROM brain.records WHERE company_id=$1 AND id=$2', [id, key]))
          .rowCount,
        0,
      );
      await put(tx, { id: key, account, data, kind });
    };
    const at = '2026-12-14T07:54:00Z';
    for (const [key, name, person, stage] of [
      ['ridge', 'Ridge Works', 'Nina Hill', 'Discovery'],
      ['clover', 'Clover Labs', 'Omar Wells', 'Nurture'],
      ['tandem', 'Tandem Rail', 'Lena Park', 'Waitlisted'],
      ['kiln', 'Kiln Design', 'Alex Frost', 'Nurture'],
    ]) {
      await add('crm-' + key, key, {
        title: 'CRM snapshot · ' + name,
        source: 'Attio',
        sourceId: 'crm-company-' + key,
        coverage: 'source-crm',
        observedAt: at,
        text: person + ' · ' + stage,
      });
      await add(
        key,
        null,
        {
          name,
          person,
          stage,
          email: 'hello@' + key + '.example',
          source: 'crm-company-' + key,
          observedAt: at,
          evidence: ['crm-' + key],
          identity: 'verified',
        },
        'account',
      );
    }
    for (const [key, watch] of [
      ['northwind', 'On'],
      ['orchard', 'On'],
      ['fieldnote', 'Off'],
      ['ridge', 'On'],
      ['clover', 'On'],
      ['tandem', 'Off'],
      ['kiln', null],
    ]) {
      const sourceId = (await get(tx, key)).data.source;
      const domain = key === 'kiln' ? null : key + '.example';
      await add('attio-' + key, key, {
        source: 'Attio',
        sourceId,
        domain,
        title: 'Attio · ' + (domain || 'No saved domain'),
        text: domain || 'No verified company domain',
        occurredAt: at,
        evidence: ['crm-' + key],
      });
      if (watch)
        await add('monitor-' + key, key, {
          source: 'ZYNT',
          sourceId: 'watch-' + key,
          title: 'ZYNT · ' + domain,
          monitoring: watch,
          occurredAt: '2026-12-14T06:10:00Z',
          text: 'Monitoring ' + watch,
          evidence: ['attio-' + key],
        });
    }
    for (const [key, row, score, industry, size, country, revenue] of [
      ['orchard', 12, 91, 'Software', 120, 'Germany', '€10M to €20M'],
      ['fieldnote', 14, 72, 'Analytics', 120, 'France'],
      ['ridge', 19, 83, 'Logistics', 85, 'Sweden', '€5M to €10M'],
      ['clover', 28, 54, 'Research', 53],
      ['northwind', 54, 62],
    ]) {
      const held = key === 'northwind',
        workbook = held ? 'Harbor prospects' : 'European accounts',
        table = held ? 'Signups' : 'Company profiles';
      await add('profile-' + key, key, {
        source: 'Clay',
        sourceId: 'profile-' + row,
        title: workbook + ' · ' + table + ' · row ' + row,
        workbook,
        table,
        row,
        occurredAt: held ? '2026-12-12T10:00:00Z' : '2026-12-13T16:30:00Z',
        text: held ? 'Domain missing. Hold for verification.' : 'Matched by company domain.',
        matchedBy: held ? [] : [key + '.example'],
        reasons: held ? ['Missing verified domain'] : [],
        answers: {
          Final_Company_Score: score,
          Industry: industry,
          'Employee count': size,
          'HQ country': country,
          'Annual revenue': revenue,
        },
        evidence: ['attio-' + key, ...(held ? ['row-54'] : [])],
      });
    }
    for (const [key, title, at] of [
      ['ridge', 'Opened a German office', '2026-12-12T14:00:00Z'],
      ['clover', 'Series A funding', '2026-12-09T08:30:00Z'],
      ['orchard', 'Sales hiring', '2026-12-13T16:30:00Z'],
    ]) {
      await add(
        'signal-' + key,
        key,
        {
          source: 'ZYNT',
          sourceId: 'signal-' + key,
          title,
          occurredAt: at,
          subjectAccount: key,
          evidence: ['monitor-' + key],
        },
        'signal',
      );
    }
    await add('harbor-stats', 'northwind', {
      source: 'HeyReach',
      sourceId: 'winter-activity',
      campaign: 'harbor',
      title: 'Harbor · provider activity',
      text: 'Aggregate activity for the reporting window. No recipient attribution.',
      occurredAt: '2026-12-13T16:30:00Z',
      start: '2026-12-07T08:00:00Z',
      metrics: { audience: 72, pending: 0, contacted: 53, messages: 76, replies: 9, booked: 3 },
      evidence: ['harbor', 'row-54'],
    });
    await add('autumn-stats', 'northwind', {
      source: 'Woodpecker',
      sourceId: 'autumn-activity',
      campaign: 'legacy',
      title: 'Autumn · saved audience',
      text: 'Only the audience size was saved.',
      occurredAt: '2026-10-12T10:00:00Z',
      metrics: { audience: 24 },
      evidence: ['legacy'],
    });
  });
}
