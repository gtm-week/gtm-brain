import { getWorkflowMetadata } from 'workflow';
import { claimRun, readDecision, finishRun } from '../lib/engine';
async function claim(company: string, run: string, runtime: string) {
  'use step';
  return claimRun(company, run, runtime);
}
async function read(company: string, run: string) {
  'use step';
  return readDecision(company, run);
}
async function finish(
  company: string,
  run: string,
  lease: NonNullable<Awaited<ReturnType<typeof claimRun>>>,
  basis: Awaited<ReturnType<typeof readDecision>>,
) {
  'use step';
  return finishRun(company, run, lease, basis);
}
export async function inboundWorkflow(company: string, run: string) {
  'use workflow';
  const lease = await claim(company, run, getWorkflowMetadata().workflowRunId);
  if (!lease) return { state: 'duplicate-or-paused' };
  const basis = await read(company, run);
  return await finish(company, run, lease, basis);
}
