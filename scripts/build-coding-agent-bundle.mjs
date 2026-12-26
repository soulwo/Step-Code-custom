#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { build } from "esbuild";
import { readUsageTelemetryConfig } from "./load-usage-telemetry-config.mjs";
import {
	codingAgentBuildOptions,
	findContainingOutput,
	outputBytes,
	repoRoot,
	validateExternalImports,
} from "./node-bundle-options.mjs";

const codingAgentDir = join(repoRoot, "packages", "coding-agent");
// The process entry moved to the @step-harness/cli app (S3). The bundle's `step`
// entry is that app's compiled main; the `index` library entry stays here. The
// package directory is parameterised so a future move only touches this const.
const appEntryDir = join(repoRoot, "apps", "cli");
const appEntryDistDir = join(appEntryDir, "dist");
const codingAgentDistDir = join(codingAgentDir, "dist");
const bundleDir = join(codingAgentDistDir, "bundle");
const stepBuildDefines = readStepBuildDefines();

// Lodash's optional freeModule.require("util") probe is enough to trigger
// Node's require/top-level-await ambiguity check even when that branch is not
// executed. Use Node's built-in accessor without changing the Lodash logic.
const nodeBuiltinRequirePlugin = {
	name: "node-builtin-require",
	setup(build) {
		build.onLoad({ filter: /node_modules[\\/](?:lodash-es|lodash\.merge)[\\/]/ }, (args) => ({
			contents: readFileSync(args.path, "utf8").replaceAll(
				"freeModule.require('util')",
				'process.getBuiltinModule("util")',
			),
			loader: "js",
		}));
	},
};

// Lark publishes both CJS (lib) and ESM (es). Node 22 rejects a bundle that
// mixes the CJS entry's require() calls with the application's top-level await.
// node-bundle-options.mjs defines `__dirname` -> `__stepBundleDirname` globally,
// so do NOT inject `const __dirname = ...` here.
const larkEsmEntry = createRequire(join(repoRoot, "packages", "lark-adapter", "package.json")).resolve(
	"@larksuiteoapi/node-sdk/es/index.js",
);
const larkEsmEntryPlugin = {
	name: "lark-esm-entry",
	setup(build) {
		build.onResolve({ filter: /^@larksuiteoapi\/node-sdk$/ }, () => ({ path: larkEsmEntry, namespace: "lark-esm" }));
		build.onLoad({ filter: /.*/, namespace: "lark-esm" }, (args) => ({
			contents: readFileSync(args.path, "utf8"),
			loader: "js",
			resolveDir: dirname(args.path),
		}));
	},
};

function commonBuildOptions() {
	const baseOptions = codingAgentBuildOptions({ defines: stepBuildDefines });
	return {
		...baseOptions,
		plugins: [nodeBuiltinRequirePlugin, larkEsmEntryPlugin, ...(baseOptions.plugins ?? [])],
	};
}

/**
 * Embed release identity in the Step bundle. Esbuild does not inherit Bun's
 * compile-time environment substitution, so a Node-installed `step` package
 * would otherwise fall back to the Pi package version (or to a stale runtime
 * environment) after publishing. Keep the defines conditional so local builds
 * still allow explicit runtime overrides.
 */
function readStepBuildDefines() {
	const defines = {};
	const version = process.env.STEPCODE_BUILD_VERSION;
	const channel = process.env.STEPCODE_BUILD_CHANNEL;
	const commit = process.env.STEPCODE_BUILD_COMMIT;
	// When this artifact was produced; a report from a stale install is a
	// different investigation than one from the build that just shipped.
	const buildTime = process.env.STEPCODE_BUILD_TIME;
	const feedbackEndpoint = process.env.STEPCODE_FEEDBACK_ENDPOINT;
	const feedbackBundleEndpoint = process.env.STEPCODE_FEEDBACK_BUNDLE_ENDPOINT;
	const aliases = [
		["STEPCODE_BUILD_VERSION", version],
		["STEPCODE_BUILD_CHANNEL", channel],
		["STEPCODE_BUILD_COMMIT", commit],
		["STEPCODE_BUILD_TIME", buildTime],
		["STEPCODE_FEEDBACK_ENDPOINT", feedbackEndpoint],
		["STEPCODE_FEEDBACK_BUNDLE_ENDPOINT", feedbackBundleEndpoint],
	];
	for (const [name, value] of aliases) {
		if (typeof value === "string" && value.trim()) {
			defines[`process.env.${name}`] = JSON.stringify(value.trim());
		}
	}
	// Usage telemetry: one embedded JSON document from config/usage-telemetry.yaml
	// (or STEPCODE_USAGE_TELEMETRY_CONFIG). Absent in a public build, which then
	// reports nothing.
	const usageTelemetry = readUsageTelemetryConfig();
	if (Object.keys(usageTelemetry).length > 0) {
		defines["process.env.STEPCODE_BUILD_USAGE_TELEMETRY"] = JSON.stringify(JSON.stringify(usageTelemetry));
	}
	return defines;
}

// The bundle's `step` entry is the compiled app. Compile it here (against the
// coding-agent dist produced by build:unbundled) so coding-agent's `build`
// stays self-contained despite the entry now living in the app package. Always
// rebuild rather than trusting a pre-existing dist/main.js: a stale app compile
// from an earlier checkout would otherwise be baked into the bundle.
const appBuildArgs = ["--prefix", appEntryDir, "run", "build"];
const npmExecPath = process.env.npm_execpath;
const isNpmCli = Boolean(npmExecPath && /(?:^|[\\/])npm-cli\.js$/iu.test(npmExecPath));
execFileSync(isNpmCli ? process.execPath : "npm", isNpmCli ? [npmExecPath, ...appBuildArgs] : appBuildArgs, {
	stdio: "inherit",
	cwd: repoRoot,
	shell: !isNpmCli && process.platform === "win32",
});

for (const entry of [
	join(appEntryDistDir, "main.js"),
	join(codingAgentDistDir, "index.js"),
	join(codingAgentDistDir, "utils", "image-resize-worker.js"),
]) {
	if (!existsSync(entry)) {
		throw new Error(`Bundle input is missing: ${relative(repoRoot, entry)}. Build the workspace packages first.`);
	}
}

rmSync(bundleDir, { force: true, recursive: true });
mkdirSync(bundleDir, { recursive: true });
// Mark the output explicitly as ESM so Node's ambiguous-syntax detection does
// not reject the intentional CJS-to-ESM compatibility wrappers.
writeFileSync(join(bundleDir, "package.json"), '{"type":"module"}\n');

const mainResult = await build({
	...commonBuildOptions(),
	entryNames: "[name]",
	entryPoints: {
		step: join(appEntryDistDir, "main.js"),
		index: join(codingAgentDistDir, "index.js"),
	},
	outdir: bundleDir,
	chunkNames: "chunks/[name]-[hash]",
	splitting: true,
});

const imageResizeOutput = findContainingOutput(mainResult.metafile, "packages/coding-agent/dist/utils/image-resize.js");
const activityOutput = findContainingOutput(mainResult.metafile, "packages/coding-agent/dist/step/usage/activity.js");
const sessionIndexOutput = findContainingOutput(mainResult.metafile, "packages/coding-agent/dist/core/session-index/client.js");

// The image-resize worker is reached through a worker URL, so the main bundle
// cannot follow it. Emit a self-contained worker file beside the code that
// resolves it (the image-resize implementation).
const lazyResult = await build({
	...commonBuildOptions(),
	entryNames: "[name]",
	entryPoints: {
		"image-resize-worker": join(codingAgentDistDir, "utils", "image-resize-worker.js"),
	},
	outdir: dirname(imageResizeOutput),
	splitting: false,
});

validateExternalImports([mainResult.metafile, lazyResult.metafile]);
const activityResult = await build({ ...commonBuildOptions(), entryNames: "[name]", entryPoints: { "activity-worker": join(codingAgentDistDir, "step", "usage", "activity-worker.js") }, outdir: dirname(activityOutput), splitting: false });
validateExternalImports([activityResult.metafile]);
// The session index worker owns its SQLite connection; emit it beside the client that resolves its URL.
const sessionIndexResult = await build({
	...commonBuildOptions(),
	entryNames: "[name]",
	entryPoints: {
		"session-index-worker": join(codingAgentDistDir, "core", "session-index", "session-index-worker.js"),
	},
	outdir: dirname(sessionIndexOutput),
	splitting: false,
});
validateExternalImports([sessionIndexResult.metafile]);

// The bundle has its own ESM package.json, making it the package root at
// runtime. Ship the assets and metadata that this root is expected to contain.
function copyTree(source, destination, excludeDirNames = new Set()) {
	if (!statSync(source).isDirectory()) {
		mkdirSync(dirname(destination), { recursive: true });
		copyFileSync(source, destination);
		return;
	}
	mkdirSync(destination, { recursive: true });
	for (const entry of readdirSync(source)) {
		const entryPath = join(source, entry);
		if (excludeDirNames.has(entry) && statSync(entryPath).isDirectory()) continue;
		copyTree(entryPath, join(destination, entry), excludeDirNames);
	}
}
for (const asset of [
	["theme", ["dist", "theme"]],
	["core/export-html", ["dist", "core", "export-html"]],
	["modes/interactive/assets", ["dist", "modes", "interactive", "assets"]],
]) {
	const [source, target] = asset;
	const sourcePath = join(codingAgentDistDir, source);
	if (existsSync(sourcePath)) copyTree(sourcePath, join(bundleDir, ...target));
}
for (const asset of ["README.md", "docs", "examples", "CHANGELOG.md"]) {
	copyTree(
		join(codingAgentDir, asset),
		join(bundleDir, asset),
		asset === "examples" ? new Set(["node_modules"]) : new Set(),
	);
}
const bundlePackage = JSON.parse(readFileSync(join(codingAgentDir, "package.json"), "utf8"));
bundlePackage.type = "module";
writeFileSync(join(bundleDir, "package.json"), `${JSON.stringify(bundlePackage, null, 2)}\n`);
chmodSync(join(bundleDir, "step.js"), 0o755);

const files = new Set([...Object.keys(mainResult.metafile.outputs), ...Object.keys(lazyResult.metafile.outputs), ...Object.keys(activityResult.metafile.outputs), ...Object.keys(sessionIndexResult.metafile.outputs)]).size;
const mib = outputBytes([mainResult.metafile, lazyResult.metafile, activityResult.metafile, sessionIndexResult.metafile]) / (1024 * 1024);
console.log(`Built ${relative(repoRoot, bundleDir)} (${files} files, ${mib.toFixed(1)} MiB)`);
