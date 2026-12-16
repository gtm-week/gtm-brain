# Run Operating Day locally

[Try the two companies](../../docs/multiplayer/demo.md) for a guided exercise with a real service, local plugin and synthetic connections. [See the data boundaries](../../docs/multiplayer/architecture.md) before using it. The team service is for a trusted, isolated development account. Keep its loopback ports private. The database trusts local connections.

## Build from a checkout

Check the [prerequisites](../../docs/multiplayer/demo.md#start-from-a-clean-checkout). Run from the repository root. Start in a fresh checkout with no other demo on the same ports. Stop a running demo before rebuilding.

```sh
npm ci --prefix frontend/dashboard
npm run build --prefix frontend/dashboard
npm ci --prefix apps/multiplayer
npm run build:workspace --prefix apps/multiplayer
node scripts/sync-derived.mjs --check
node docs/multiplayer/diagrams/render.mjs --check
git diff --exit-code -- plugins/gtm-brain/scripts/gtm-brain-render/ui
cd apps/multiplayer
npm run typecheck
npm run build
```

The two frontends share the committed plugin assets. A person installing the plugin needs neither npm install nor a database. Team dependencies stay in this directory.

## Exercise recovery

Run the following from `apps/multiplayer`. The component tests own ports 47530 and 56530 and disposable companies Relay and Verdant. They replace those records. Keep them separate from the interactive companies. The smaller database tests use private Unix sockets.

```sh
npm run demo -- --components --setup-only
npm test
npm run test:restart
npm run benchmark
npm run test:restore
npm run demo -- --components --stop
```

- **Tests** run the acceptance cases against the built service and isolated database fixtures. The [coverage table](../../docs/multiplayer/checks.md) maps IDs to evidence.
- **Restart** kills only the service process group the test launched. Both crash points should recover one logical result. Inspect `output/restart-server.log` for startup errors.
- **Benchmark** sends ten bursts of ten signups, resuming two interrupted history imports during burst four. Find API visibility, assignment, target misses and failures in `output/benchmark.json`. A failed assertion invalidates the run. [Timing definitions](../../docs/multiplayer/checks.md#timing).
- **Restore** needs the component database running with no app clients. It checks the source directory, stops that cluster, copies the entire data directory, boots the copy on a private socket and compares table contents before and after replaying [migrations](migrations/). It restarts the original. If interrupted, rerun setup and inspect `.data/components/postgres.log`. This drill creates no long-term backup.

## Run browser and plugin checks

Use Chrome or set `GTMB_CHROMIUM` to a Chromium executable. From `apps/multiplayer` run

```sh
npm run demo -- --detach
npm run test:native
npm run demo -- --stop
```

This creates fresh test companies with demo login routes disabled. It starts the existing server through its manifest, stops the engineer process, delivers two signed events per company and opens two secured browser sessions. It checks the handoff, dashboard, meeting, stale tabs, rule changes and revoked permissions. Expect **Native checks passed** and a run directory under `output/`. The private output contains synthetic records and temporary links. Keep it out of Git. The company service log is `.data/team/app.log`.

## Check Codex

Optional. Install a Codex CLI with plugin and app-server support. From the repository root use a disposable profile. The installer configures the Git hooks for this checkout.

```sh
profile="$(mktemp -d)"
export TEST_CODEX_HOME="$profile/.codex"
mkdir -m 700 "$TEST_CODEX_HOME"
HOME="$profile" CODEX_HOME="$TEST_CODEX_HOME" ./scripts/dev-install.sh
cd apps/multiplayer
npm run demo -- --detach
npm run test:native
npm run demo -- --stop
```

With `TEST_CODEX_HOME` set the same command additionally checks the real app-server inventory, company and project reads, dashboard launch and the full score preview, publication, first run and pause sequence. It creates no model turn. Do not point the variable at your personal profile. If the inventory is stale, repeat the isolated install after a rebuild.

## Record the walkthrough

With FFmpeg on PATH, start the service with `npm run demo -- --detach`. Run `npm run record` in place of `npm run test:native`. The [recorder](test/browser/record.mjs) samples the real browser at up to five frames per second, crops the working area and adds captions. It omits the private snooze and correction between the two call segments. The run directory contains `handoff.gif` and `investigation.gif`. Check each crop and replace only those two files under [recordings](../../docs/multiplayer/recordings/) when the interface changes. Stop the service after the run.

## Diagnose an issue

Check the [demo recovery guide](../../docs/multiplayer/demo.md#restart-reset-or-stop) for session expiry, ports and scoped reset. If the app starts but work stalls, check the [receipt, business run and worker separately](../../docs/multiplayer/execution.md#investigate-a-stalled-run). For a real deployment, resolve the [access and provider gaps](../../docs/multiplayer/providers.md) first.
