import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../../../docs/multiplayer/contracts/publication.schema.json';
import example from '../../../docs/multiplayer/contracts/inbound.json';
export const samplePublication = example;
const validate = new Ajv2020({ allErrors: true }).compile(schema);
export function validatePublication(p: any) {
  if (!validate(p as unknown))
    return (validate.errors ?? []).map((e) => `${e.instancePath} ${e.message}`);
  const errors: string[] = [];
  if (p.policy.intakeQueue !== 'sales-intake') errors.push('Unknown intake queue');
  if (p.policy.fallbackOwner !== 'revops-on-duty')
    errors.push('Fallback must resolve to the active RevOps duty owner');
  if (p.mappingRevision !== 'sales-fields@3' || p.skillRevisions.join(',') !== 'lead-review@2')
    errors.push('Untested mapping or skill revision');
  return errors;
}
export type DecisionInput = {
  identity: 'verified' | 'ambiguous';
  offer: string;
  mode: 'live' | 'history';
  values: Record<string, unknown>;
  observedAt: string;
  readFailed?: boolean;
  booking?: { id: string; offer: string; confirmed: boolean; startsAt: string };
  campaigns?: { id: string; offer: string; active: boolean }[];
};
export function evaluate(p: any, input: DecisionInput, at: string) {
  const result = {
    branch: 'uncertain',
    handoff: 'review.requested.v1',
    reasons: [] as string[],
    blocks: [] as string[],
    flags: [] as string[],
    value: input.values[p.policy.qualification.field] ?? null,
    booking: null as string | null,
  };
  if (input.mode === 'history') {
    return {
      ...result,
      branch: 'history',
      handoff: null,
      reasons: ['Historical occurrence: evidence only'],
    };
  }
  if (input.offer !== p.policy.offer)
    return {
      ...result,
      branch: 'outsideCriteria',
      handoff: 'disposition.recorded.v1',
      reasons: ['Offer does not match this routine'],
    };
  if (input.identity !== 'verified')
    return { ...result, reasons: ['Identity is ambiguous: review before linking records'] };
  for (const c of input.campaigns ?? [])
    if (c.active) {
      if (c.offer === input.offer) result.blocks.push(c.id);
      else result.flags.push(c.id);
    }
  const b = input.booking;
  if (b?.confirmed && b.offer === input.offer && Date.parse(b.startsAt) > Date.parse(at))
    return {
      ...result,
      branch: 'confirmedBooking',
      handoff: 'meeting.confirmed.v1',
      reasons: ['Current matching booking already confirmed'],
      booking: b.id,
    };
  if (input.readFailed)
    return {
      ...result,
      reasons: ['Qualification source read failed; last successful evidence retained'],
    };
  const q = p.policy.qualification,
    v = input.values[q.field];
  const age = (Date.parse(at) - Date.parse(input.observedAt)) / 3600000;
  if (v === null || v === undefined)
    return { ...result, reasons: [`Missing ${q.field}; unknown is not zero`] };
  if (!Number.isFinite(age) || age < 0)
    return { ...result, reasons: ['Qualification observation is invalid or future-dated'] };
  if (age > q.maxAgeHours)
    return { ...result, reasons: [`Qualification is older than ${q.maxAgeHours} hours`] };
  if (q.kind === 'score' && (typeof v !== 'number' || v < 0 || v > 100))
    return { ...result, reasons: ['Score outside mapped range 0 to 100'] };
  if (q.kind === 'category' && typeof v !== 'string')
    return { ...result, reasons: ['Unrecognized qualification category'] };
  const qualifies = q.kind === 'score' ? (v as number) >= q.minimum : q.acceptedValues.includes(v);
  return {
    ...result,
    branch: qualifies ? 'qualified' : 'outsideCriteria',
    handoff: qualifies ? p.handoffs.qualified : p.handoffs.outsideCriteria,
    reasons: [
      q.kind === 'score'
        ? `Verified ${q.field} ${v}; inclusive threshold ${q.minimum}`
        : `Mapped ${q.field}: ${v}`,
    ],
  };
}
export function previewCases(p: any, at = '2026-12-14T08:00:00.000Z') {
  const base: DecisionInput = {
    identity: 'verified',
    offer: p.policy.offer,
    mode: 'live',
    values: {
      [p.policy.qualification.field]: p.policy.qualification.kind === 'score' ? 85 : 'priority',
    },
    observedAt: '2026-12-14T07:00:00.000Z',
  };
  return [
    {
      name: p.policy.qualification.kind === 'score' ? 'Score 85' : 'Category priority',
      input: base,
    },
    { name: 'Ambiguous person', input: { ...base, identity: 'ambiguous' as const } },
    { name: 'Unavailable source', input: { ...base, readFailed: true } },
    { name: 'Replay', input: base },
  ].map((c) => ({ ...c, decision: evaluate(p, c.input, at), externalEffects: 0 }));
}
