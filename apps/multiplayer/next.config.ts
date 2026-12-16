import { withWorkflow } from 'workflow/next';
import type { NextConfig } from 'next';
import path from 'node:path';
const config: NextConfig = {
  turbopack: { root: path.resolve('../..') },
  outputFileTracingRoot: path.resolve('../..'),
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  serverExternalPackages: ['pg', '@workflow/world-postgres'],
  poweredByHeader: false,
};
export default withWorkflow(config);
