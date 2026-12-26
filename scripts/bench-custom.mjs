#!/usr/bin/env node

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");

function resolveDist(relativePath) {
	const full = path.join(repoRoot, relativePath);
	if (!existsSync(full)) {
		throw new Error(`Missing build artifact: ${relativePath}. Run "corepack.cmd pnpm run build:offline" first.`);
	}
	return pathToFileURL(full).href;
}

const customMod = await import(resolveDist("packages/custom/dist/index.js"));
const jsonParseMod = await import(resolveDist("packages/providers/dist/utils/json-parse.js"));
const modelRuntimeMod = await import(resolveDist("packages/coding-agent/dist/core/model-runtime.js"));
const stepProviderMod = await import(resolveDist("packages/coding-agent/dist/features/step-provider/index.js"));
const sessionMod = await import(resolveDist("packages/coding-agent/dist/step/session.js"));

const {
	configureCustom,
	createStreamingParseState,
	DEFAULT_CUSTOM_CONFIG,
	isModelCatalogStale,
	mapWithConcurrency,
	parseStreamingWithSchedule,
	resetCustomConfigForTests,
} = customMod;
const { parseFinalToolArguments, parseStreamingJson } = jsonParseMod;
const { ModelRuntime } = modelRuntimeMod;
const { createStepProviderConfig, refreshStepCatalogs, STEP_PROVIDER_ID, stepCatalogProviderIds } = stepProviderMod;
const { createStepSessionListCache } = sessionMod;

function summarize(values) {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
	const avg = values.reduce((acc, item) => acc + item, 0) / values.length;
	return {
		minMs: Number(sorted[0].toFixed(2)),
		medianMs: Number(median.toFixed(2)),
		avgMs: Number(avg.toFixed(2)),
		maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
		samplesMs: values.map((v) => Number(v.toFixed(2))),
	};
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildJsonPayload(targetBytes) {
	const line = "export const row = { index: 12345, status: 'verified', message: 'payload-line' };\\n";
	const prefix = '{"path":"src/generated/large-artifact.ts","content":"';
	const suffix = '"}';
	const repeats = Math.max(1, Math.ceil((targetBytes - prefix.length - suffix.length) / line.length));
	return `${prefix}${line.repeat(repeats)}${suffix}`;
}

function splitDeltas(payload, targetDeltaCount) {
	const step = Math.max(1, Math.ceil(payload.length / targetDeltaCount));
	const deltas = [];
	for (let offset = 0; offset < payload.length; offset += step) {
		deltas.push(payload.slice(offset, offset + step));
	}
	return deltas;
}

async function runStreamingVariant(deltas, intervalMs, minChars, delayPerDeltaMs) {
	configureCustom({ streamingParseIntervalMs: intervalMs, streamingParseMinChars: minChars });
	const state = createStreamingParseState();
	let partial = "";
	let parses = 0;
	let lastIntermediate = {};
	let cpuMs = 0;

	if (delayPerDeltaMs <= 0) {
		for (const delta of deltas) {
			partial += delta;
			const t0 = performance.now();
			const parsed = parseStreamingWithSchedule(
				state,
				partial,
				(raw) => {
					parses++;
					return parseStreamingJson(raw);
				},
				false,
			);
			cpuMs += performance.now() - t0;
			if (parsed !== undefined) lastIntermediate = parsed;
		}
	} else {
		// Pace delivery on a real wall-clock schedule (~2 ms/delta) so OS timer
		// granularity (e.g. ~15.6 ms on Windows) does not stretch a 2s stream to 15s.
		const startWall = performance.now();
		let index = 0;
		while (index < deltas.length) {
			const elapsed = performance.now() - startWall;
			const targetIndex = Math.min(deltas.length, Math.floor(elapsed / delayPerDeltaMs) + 1);
			if (index >= targetIndex) {
				await sleep(1);
				continue;
			}
			while (index < targetIndex) {
				partial += deltas[index++];
				const t0 = performance.now();
				const parsed = parseStreamingWithSchedule(
					state,
					partial,
					(raw) => {
						parses++;
						return parseStreamingJson(raw);
					},
					false,
				);
				cpuMs += performance.now() - t0;
				if (parsed !== undefined) lastIntermediate = parsed;
			}
		}
	}

	const tFinal = performance.now();
	const finalResult = parseFinalToolArguments(partial);
	cpuMs += performance.now() - tFinal;

	return {
		payloadBytes: Buffer.byteLength(partial, "utf8"),
		deltas: deltas.length,
		parses,
		cpuMs: Number(cpuMs.toFixed(2)),
		lastIntermediate,
		finalResult,
	};
}

async function benchStreamingParsing() {
	const cases = [
		{ label: "135 KB", targetBytes: 135 * 1024, targetDeltas: 997 },
		{ label: "300 KB", targetBytes: 300 * 1024, targetDeltas: 1995 },
	];
	const results = [];

	try {
		for (const item of cases) {
			const payload = buildJsonPayload(item.targetBytes);
			const deltas = splitDeltas(payload, item.targetDeltas);

			const pacedUpstream = await runStreamingVariant(deltas, 0, DEFAULT_CUSTOM_CONFIG.streamingParseMinChars, 2);
			const pacedCustom = await runStreamingVariant(
				deltas,
				DEFAULT_CUSTOM_CONFIG.streamingParseIntervalMs,
				DEFAULT_CUSTOM_CONFIG.streamingParseMinChars,
				2,
			);
			assert.equal(
				JSON.stringify(pacedUpstream.finalResult),
				JSON.stringify(pacedCustom.finalResult),
				`Streaming final parsed output mismatch for ${item.label} (paced)`,
			);
			assert.equal(pacedUpstream.finalResult.error, undefined);

			const burstUpstream = await runStreamingVariant(deltas, 0, DEFAULT_CUSTOM_CONFIG.streamingParseMinChars, 0);
			const burstCustom = await runStreamingVariant(
				deltas,
				DEFAULT_CUSTOM_CONFIG.streamingParseIntervalMs,
				DEFAULT_CUSTOM_CONFIG.streamingParseMinChars,
				0,
			);
			assert.equal(
				JSON.stringify(burstUpstream.finalResult),
				JSON.stringify(burstCustom.finalResult),
				`Streaming final parsed output mismatch for ${item.label} (burst)`,
			);

			results.push({
				label: item.label,
				payloadBytes: pacedUpstream.payloadBytes,
				deltas: pacedUpstream.deltas,
				paced: {
					upstreamInterval0: { parses: pacedUpstream.parses, cpuMs: pacedUpstream.cpuMs },
					customDefault: {
						intervalMs: DEFAULT_CUSTOM_CONFIG.streamingParseIntervalMs,
						minChars: DEFAULT_CUSTOM_CONFIG.streamingParseMinChars,
						parses: pacedCustom.parses,
						cpuMs: pacedCustom.cpuMs,
					},
					cpuReductionPct: Number(
						(((pacedUpstream.cpuMs - pacedCustom.cpuMs) / Math.max(pacedUpstream.cpuMs, 0.01)) * 100).toFixed(1),
					),
					speedup: Number((pacedUpstream.cpuMs / Math.max(pacedCustom.cpuMs, 0.01)).toFixed(1)),
				},
				burst: {
					upstreamInterval0: { parses: burstUpstream.parses, cpuMs: burstUpstream.cpuMs },
					customDefault: { parses: burstCustom.parses, cpuMs: burstCustom.cpuMs },
					speedup: Number((burstUpstream.cpuMs / Math.max(burstCustom.cpuMs, 0.01)).toFixed(1)),
				},
				parityVerified: true,
			});
		}
	} finally {
		resetCustomConfigForTests();
	}

	return results;
}

async function startDelayedModelsServer(delayMs) {
	const modelsPayload = JSON.stringify({
		data: [
			{ id: "step-3.5-flash", model_type: "大语言模型", max_input_tokens: 262144, enable_reason: true },
			{ id: "step-router-v1", model_type: "路由模型", max_input_tokens: 131072 },
			{ id: "step-5-preview", model_type: "大语言模型", max_input_tokens: 262144, enable_reason: true },
		],
	});
	let requestCount = 0;
	const pending = new Set();

	const server = createServer((req, res) => {
		if (req.url === "/step_plan/v1/models") {
			requestCount++;
			const timer = setTimeout(() => {
				pending.delete(timer);
				if (!res.destroyed) {
					res.writeHead(200, { "content-type": "application/json" });
					res.end(modelsPayload);
				}
			}, delayMs);
			pending.add(timer);
			res.on("close", () => {
				clearTimeout(timer);
				pending.delete(timer);
			});
			return;
		}
		res.writeHead(404);
		res.end("not found");
	});

	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	const baseUrl = `http://127.0.0.1:${address.port}/step_plan`;
	return {
		baseUrl,
		getRequestCount: () => requestCount,
		close: async () => {
			for (const timer of pending) clearTimeout(timer);
			pending.clear();
			await new Promise((resolve) => server.close(resolve));
		},
	};
}

async function runStartupCatalogProbe(agentDir, apiBaseUrl, ttlMs) {
	configureCustom({ modelCatalogTtlMs: ttlMs });
	const authPath = path.join(agentDir, "auth.json");
	const modelsPath = path.join(agentDir, "models.json");
	const modelsStorePath = path.join(agentDir, "models-store.json");

	const t0 = performance.now();
	const runtime = await ModelRuntime.create({
		authPath,
		modelsPath,
		modelsStorePath,
		allowModelNetwork: false,
		includeDefaultBuiltins: false,
		refreshOnCreate: false,
	});
	runtime.registerProvider(STEP_PROVIDER_ID, createStepProviderConfig({ apiBaseUrl, env: {} }));
	await new Promise((resolve) => setImmediate(resolve));
	await runtime.refresh({ allowNetwork: false });

	const configuredIds = stepCatalogProviderIds(runtime).filter((id) => runtime.getProviderAuthStatus(id).configured);
	const availableSnapshot = runtime.getAvailableSnapshot();
	const cacheStatuses = await Promise.all(
		configuredIds.map(async (id) => ({
			hasCached: availableSnapshot.some((model) => model.provider === id),
			checkedAt: await runtime.getProviderCatalogCheckedAt(id).catch(() => undefined),
		})),
	);
	const allFresh = cacheStatuses.length > 0 && cacheStatuses.every((s) => s.hasCached && !isModelCatalogStale(s.checkedAt));
	let backgroundRefresh = null;
	if (allFresh) {
		backgroundRefresh = refreshStepCatalogs(runtime);
	} else {
		await refreshStepCatalogs(runtime);
	}
	const elapsedMs = performance.now() - t0;
	const visibleIds = runtime
		.getAvailableSnapshot()
		.filter((m) => m.provider === STEP_PROVIDER_ID)
		.map((m) => m.id);
	if (backgroundRefresh) await backgroundRefresh;
	return { elapsedMs, visibleIds, fastHit: allFresh };
}

async function benchModelCatalogWarmStartup(runs = 5) {
	const root = await mkdtemp(path.join(tmpdir(), "step-bench-catalog-"));
	const server = await startDelayedModelsServer(800);
	try {
		await writeFile(
			path.join(root, "auth.json"),
			JSON.stringify({
				[STEP_PROVIDER_ID]: { type: "api_key", key: "bench-token" },
			}),
		);

		// Cold start (no cache yet)
		const cold = await runStartupCatalogProbe(root, server.baseUrl, DEFAULT_CUSTOM_CONFIG.modelCatalogTtlMs);
		assert.deepEqual(cold.visibleIds, ["step-5-preview", "step-3.5-flash", "step-router-v1"]);

		const upstreamSamples = [];
		const customSamples = [];
		let customFastHits = 0;

		for (let i = 0; i < runs; i++) {
			const upstream = await runStartupCatalogProbe(root, server.baseUrl, 0);
			assert.deepEqual(upstream.visibleIds, cold.visibleIds);
			upstreamSamples.push(upstream.elapsedMs);

			const custom = await runStartupCatalogProbe(root, server.baseUrl, DEFAULT_CUSTOM_CONFIG.modelCatalogTtlMs);
			assert.deepEqual(custom.visibleIds, cold.visibleIds);
			if (custom.fastHit) customFastHits++;
			customSamples.push(custom.elapsedMs);
		}

		const upstreamStats = summarize(upstreamSamples);
		const customStats = summarize(customSamples);
		return {
			simulatedDelayMs: 800,
			runs,
			coldStartMs: Number(cold.elapsedMs.toFixed(2)),
			upstreamTtl0: upstreamStats,
			customDefault: {
				ttlMs: DEFAULT_CUSTOM_CONFIG.modelCatalogTtlMs,
				fastHits: `${customFastHits}/${runs}`,
				...customStats,
			},
			speedup: Number((upstreamStats.medianMs / Math.max(customStats.medianMs, 0.01)).toFixed(1)),
			savedMs: Number((upstreamStats.medianMs - customStats.medianMs).toFixed(2)),
			visibleModels: cold.visibleIds,
			parityVerified: true,
		};
	} finally {
		resetCustomConfigForTests();
		await server.close();
		await rm(root, { recursive: true, force: true });
	}
}

async function benchBoundedFileScan(runs = 5) {
	const root = await mkdtemp(path.join(tmpdir(), "step-bench-scan-"));
	const dirCount = 30;
	const filesPerDir = 100;
	const filePaths = [];

	try {
		for (let d = 0; d < dirCount; d++) {
			const dir = path.join(root, `dir-${String(d).padStart(2, "0")}`);
			await mkdir(dir, { recursive: true });
			const batch = [];
			for (let f = 0; f < filesPerDir; f++) {
				const file = path.join(dir, `file-${String(f).padStart(3, "0")}.ts`);
				filePaths.push(file);
				batch.push(writeFile(file, `export const id = ${d * filesPerDir + f};\n`));
			}
			await Promise.all(batch);
		}

		const runScan = async (limit) => {
			let active = 0;
			let peak = 0;
			const t0 = performance.now();
			const rows = await mapWithConcurrency(filePaths, limit, async (file) => {
				active++;
				if (active > peak) peak = active;
				try {
					const info = await stat(file);
					return { file, mtimeMs: info.mtimeMs };
				} finally {
					active--;
				}
			});
			rows.sort((a, b) => b.mtimeMs - a.mtimeMs || a.file.localeCompare(b.file, "en"));
			const elapsedMs = performance.now() - t0;
			return { elapsedMs, peak, sortedFiles: rows.map((r) => r.file) };
		};

		const unboundedSamples = [];
		const boundedSamples = [];
		let unboundedPeak = 0;
		let boundedPeak = 0;

		for (let i = 0; i < runs; i++) {
			const unbounded = await runScan(0);
			const bounded = await runScan(DEFAULT_CUSTOM_CONFIG.findStatConcurrency);
			assert.deepEqual(bounded.sortedFiles, unbounded.sortedFiles, "Sorted 3,000-file output mismatch");
			assert.equal(bounded.sortedFiles.length, dirCount * filesPerDir);
			assert.ok(bounded.peak <= DEFAULT_CUSTOM_CONFIG.findStatConcurrency);
			unboundedPeak = Math.max(unboundedPeak, unbounded.peak);
			boundedPeak = Math.max(boundedPeak, bounded.peak);
			unboundedSamples.push(unbounded.elapsedMs);
			boundedSamples.push(bounded.elapsedMs);
		}

		return {
			fileCount: filePaths.length,
			directories: dirCount,
			runs,
			upstreamLimit0: { peakConcurrency: unboundedPeak, ...summarize(unboundedSamples) },
			customBounded: {
				limit: DEFAULT_CUSTOM_CONFIG.findStatConcurrency,
				peakConcurrency: boundedPeak,
				...summarize(boundedSamples),
			},
			peakReductionPct: Number((((unboundedPeak - boundedPeak) / unboundedPeak) * 100).toFixed(1)),
			parityVerified: true,
		};
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}

async function benchSessionListCache(runs = 5) {
	const root = await mkdtemp(path.join(tmpdir(), "step-bench-sessions-"));
	const agentDir = path.join(root, ".stepcode", "agent");
	const sessionsRoot = path.join(agentDir, "sessions");
	const projectCount = 120;
	const sessionsPerProject = 4;

	try {
		await mkdir(sessionsRoot, { recursive: true });
		for (let p = 0; p < projectCount; p++) {
			const projectDir = path.join(sessionsRoot, `--work-project-${String(p).padStart(3, "0")}--`);
			await mkdir(projectDir, { recursive: true });
			const projectCwd = `/work/project-${p}`;
			const writes = [];
			for (let s = 0; s < sessionsPerProject; s++) {
				const sessionId = `sess-${p}-${s}`;
				const ts = new Date(1_766_000_000_000 + (p * sessionsPerProject + s) * 1000).toISOString();
				const header = JSON.stringify({ type: "session", version: 3, id: sessionId, timestamp: ts, cwd: projectCwd });
				const msg = JSON.stringify({
					type: "message",
					id: `m-${p}-${s}`,
					parentId: null,
					timestamp: ts,
					message: { role: "user", content: [{ type: "text", text: `Session ${p}-${s}` }], timestamp: Date.now() },
				});
				writes.push(writeFile(path.join(projectDir, `2026-12-25_${sessionId}.jsonl`), `${header}\n${msg}\n`));
			}
			await Promise.all(writes);
		}

		const runCold = async (concurrency) => {
			configureCustom({ sessionScanConcurrency: concurrency });
			const cache = createStepSessionListCache({ agentDir });
			const t0 = performance.now();
			const rows = await cache.list();
			const coldMs = performance.now() - t0;
			const tWarm0 = performance.now();
			const warmRows = await cache.list();
			const warmMs = performance.now() - tWarm0;
			assert.equal(rows.length, projectCount * sessionsPerProject);
			assert.deepEqual(
				warmRows.map((r) => r.id),
				rows.map((r) => r.id),
			);
			return { coldMs, warmMs, ids: rows.map((r) => `${r.id}:${r.messageCount}`) };
		};

		const unboundedCold = [];
		const boundedCold = [];
		const boundedWarm = [];

		for (let i = 0; i < runs; i++) {
			const unbounded = await runCold(0);
			const bounded = await runCold(DEFAULT_CUSTOM_CONFIG.sessionScanConcurrency);
			assert.deepEqual(bounded.ids, unbounded.ids, "createStepSessionListCache output mismatch between 0 and bounded");
			unboundedCold.push(unbounded.coldMs);
			boundedCold.push(bounded.coldMs);
			boundedWarm.push(bounded.warmMs);
		}

		return {
			directories: projectCount,
			sessions: projectCount * sessionsPerProject,
			runs,
			unboundedLimit0Cold: summarize(unboundedCold),
			customBoundedCold: { limit: DEFAULT_CUSTOM_CONFIG.sessionScanConcurrency, ...summarize(boundedCold) },
			customWarmCacheHit: summarize(boundedWarm),
			parityVerified: true,
		};
	} finally {
		resetCustomConfigForTests();
		await rm(root, { recursive: true, force: true });
	}
}

const jsonOnly = process.argv.includes("--json");
const startedAt = new Date().toISOString();

const streaming = await benchStreamingParsing();
const catalog = await benchModelCatalogWarmStartup(5);
const fileScan = await benchBoundedFileScan(5);
const sessionCache = await benchSessionListCache(5);

const report = {
	generatedAt: startedAt,
	nodeVersion: process.version,
	platform: `${process.platform} ${process.arch}`,
	defaults: DEFAULT_CUSTOM_CONFIG,
	benchmarks: {
		streaming,
		catalog,
		fileScan,
		sessionCache,
	},
};

if (jsonOnly) {
	console.log(JSON.stringify(report, null, 2));
} else {
	console.log(`# Step Code Custom Same-Machine Benchmark Report`);
	console.log(`- Timestamp: ${report.generatedAt}`);
	console.log(`- Runtime: Node ${report.nodeVersion} (${report.platform})`);
	console.log("");
	console.log("## 1. Streaming Tool-Call JSON Parsing (Paced 2ms/delta vs Tight-Loop)");
	console.log("| Workload | Mode | Interval=0 (parses / ms) | Default=24ms (parses / ms) | CPU Reduction / Speedup | Parity |");
	console.log("| --- | --- | ---: | ---: | ---: | :---: |");
	for (const row of streaming) {
		console.log(
			`| ${row.label} (${row.deltas} deltas) | Paced | ${row.paced.upstreamInterval0.parses} / ${row.paced.upstreamInterval0.cpuMs} ms | ${row.paced.customDefault.parses} / ${row.paced.customDefault.cpuMs} ms | -${row.paced.cpuReductionPct}% (${row.paced.speedup}x) | ${row.parityVerified ? "PASS" : "FAIL"} |`,
		);
		console.log(
			`| ${row.label} (${row.deltas} deltas) | Burst | ${row.burst.upstreamInterval0.parses} / ${row.burst.upstreamInterval0.cpuMs} ms | ${row.burst.customDefault.parses} / ${row.burst.customDefault.cpuMs} ms | ${row.burst.speedup}x | ${row.parityVerified ? "PASS" : "FAIL"} |`,
		);
	}
	console.log("");
	console.log("## 2. Step Model Catalog Warm Startup (Simulated 800ms /v1/models, 5-run median)");
	console.log(`- Cold start (no cache): ${catalog.coldStartMs} ms`);
	console.log(`- Upstream (TTL=0): ${catalog.upstreamTtl0.medianMs} ms (min ${catalog.upstreamTtl0.minMs}, max ${catalog.upstreamTtl0.maxMs})`);
	console.log(`- Custom (TTL=${catalog.customDefault.ttlMs}ms): ${catalog.customDefault.medianMs} ms (${catalog.customDefault.fastHits} fast hits, ${catalog.speedup}x faster, -${catalog.savedMs} ms saved)`);
	console.log(`- Visible model order verified: ${catalog.visibleModels.join(", ")}`);
	console.log("");
	console.log("## 3. Bounded File Metadata Scan (3,000 files across 30 dirs, 5-run median)");
	console.log(`- Upstream (findStatConcurrency=0): peak=${fileScan.upstreamLimit0.peakConcurrency}, median=${fileScan.upstreamLimit0.medianMs} ms`);
	console.log(`- Custom (findStatConcurrency=${fileScan.customBounded.limit}): peak=${fileScan.customBounded.peakConcurrency} (-${fileScan.peakReductionPct}% peak), median=${fileScan.customBounded.medianMs} ms`);
	console.log("");
	console.log("## 4. createStepSessionListCache Multi-Directory Scan (120 dirs / 480 sessions, 5-run median)");
	console.log(`- Cold scan (sessionScanConcurrency=0): median=${sessionCache.unboundedLimit0Cold.medianMs} ms`);
	console.log(`- Cold scan (sessionScanConcurrency=${sessionCache.customBoundedCold.limit}): median=${sessionCache.customBoundedCold.medianMs} ms`);
	console.log(`- Warm cache hit: median=${sessionCache.customWarmCacheHit.medianMs} ms`);
	console.log("");
	console.log("## Raw JSON Summary");
	console.log(JSON.stringify(report, null, 2));
}
