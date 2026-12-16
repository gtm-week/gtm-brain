import { build } from 'esbuild';
await build({
  entryPoints: ['ui/local.jsx'],
  bundle: true,
  minify: true,
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: '../../plugins/gtm-brain/scripts/gtm-brain-render/ui/workspace.js',
  external: ['/fonts/*'],
  target: 'es2022',
});

import { readFileSync, writeFileSync } from 'node:fs';
const path = '../../plugins/gtm-brain/scripts/gtm-brain-render/ui/workspace.css';
writeFileSync(
  path,
  readFileSync(path, 'utf8').replaceAll('/fonts/inter-latin.woff2', 'fonts/inter-latin.woff2'),
);
