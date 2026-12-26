# Upstream synchronization guide

This repository is a private downstream build of [`stepfun-ai/Step-Code`](https://github.com/stepfun-ai/Step-Code). Two Git remotes keep upstream tracking and private development separate.

| Remote | Repository | Purpose |
| --- | --- | --- |
| `origin` | `https://github.com/stepfun-ai/Step-Code.git` | Fetch upstream changes |
| `custom` | `https://github.com/soulwo/Step-Code-custom.git` | Push private downstream changes |

Confirm the mapping with:

```bash
git remote -v
git status --short --branch
```

## Publish local changes

Run the relevant verification first, then create a normal commit and push it to the private repository:

```bash
git add -A
git commit -m "Describe the change"
git push custom main
```

Do not push private commits to `origin`.

## Merge a new upstream version

Start with a clean working tree and preserve the existing rollback tag/branch (for example `backup/pre-sync-audit-20261226`). Fetch and merge upstream into the local `main` branch:

```bash
git -c http.sslBackend=openssl fetch origin
git merge origin/main
```

If Git reports conflicts, resolve them before continuing. Review these areas especially carefully:

- `packages/custom`: preserve the isolated customization package and its browser-safe/Node-only split (`@step-harness/custom` + `@step-harness/custom/node`), plus the unified `=0` fallback behavior.
- `apps/cli`: preserve startup configuration loading and selective warning filtering alongside upstream `acp` mode wiring.
- `packages/coding-agent`: preserve atomic state writes, bounded I/O (`findStatConcurrency` in `tool-profile.ts`, `sessionScanConcurrency` in `listStepSessionRoot` and `createStepSessionListCache`), canonical `getStepAuthPath(env)`, and model-catalog freshness behavior (`checkedAt` + failure fallback).
- `packages/providers`: preserve throttled intermediate parsing and mandatory upstream final parsing (`parseFinalToolArguments`).
- Packaging & workspace registration: retain `packages/custom` in `package.json`, `pnpm-lock.yaml`, TypeScript paths, Vitest aliases, and `scripts/workspace-registry.json`, and preserve `scripts/build-coding-agent-bundle.mjs` Node 22 ESM bundle plugins (`lazyJitiPlugin`, `httpsProxyAgentNamedExportPlugin`), Windows `npm` invocation fallback, and `examples/**/node_modules` pruning.

After resolving conflicts:

```bash
git add -A
git commit --no-edit
```

Install from the updated lockfile and verify the combined tree:

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build:offline
pnpm run check
pnpm audit --prod --audit-level low
npm --prefix packages/coding-agent/examples/extensions/sandbox audit --workspaces=false --audit-level low
node scripts/check-docs-and-svgs.mjs
node apps/cli/dist/main.js --version
node packages/coding-agent/dist/bundle/step.js --version
pnpm run profile:rpc --bundle --runs 1 --isolated-agent-dir --skip-build
```

Run focused tests for any behavior touched by the merge (`pnpm run test:scripts`, `pnpm --filter @step-harness/custom test`, etc.). When inspecting official binary releases (`latest.json`) against public `origin/main`, never copy internal metadata such as internal GitLab repository addresses or private URLs into tracked files—`pnpm run check:public-boundary` will fail. Once the combined tree is verified, publish it only to the private remote:

```bash
git -c http.sslBackend=openssl push custom main
```

To abandon a merge before committing it:

```bash
git merge --abort
```

## Merge rules

- Prefer upstream improvements to shared logic, then reconnect local policy through `packages/custom`.
- Do not maintain two competing implementations of the same behavior in an upstream module and the custom package.
- Do not replace `packages/custom` wholesale with upstream content.
- Treat build or test success before the merge as historical information; verify the merged tree again.
- Keep private project details, credentials, and machine-specific configuration out of commits.
