// An offline MCP client for the disposable Fern engineer. Uses exactly the
// existing server's workflow tool, without a model session or a second API.
import { readPair } from './demo-state.mjs';
import { start } from '../test/native-client.mjs';
const [action, value, ...extra] = process.argv.slice(2);
if (
  !['status', 'preview', 'publish', 'pause', 'resume'].includes(action) ||
  extra.length ||
  ['preview', 'publish'].includes(action) !== !!value
)
  throw Error('Use npm run rule -- status | preview 90 | publish PREVIEW_ID | pause | resume');
const { s } = readPair();
const server = await start(s);
try {
  console.log(
    await server.call('workflow', {
      action: 'team_' + action,
      ...(action === 'preview'
        ? { minimum: Number(value) }
        : action === 'publish'
          ? { preview: value }
          : {}),
    }),
  );
} finally {
  await server.stop();
}
