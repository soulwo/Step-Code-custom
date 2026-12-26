import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { atomicWriteFileSync } from "../src/atomic-file.ts";
import { mapWithConcurrency } from "../src/concurrency.ts";
import { configureCustom, DEFAULT_CUSTOM_CONFIG, getCustomConfig, resetCustomConfigForTests } from "../src/config.ts";
import { isModelCatalogStale } from "../src/model-catalog.ts";
import {
	createStreamingParseState,
	parseStreamingWithSchedule,
	shouldParseStreamingJson,
} from "../src/streaming-parse.ts";

const roots: string[] = [];
afterEach(() => {
	resetCustomConfigForTests();
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("custom primitives", () => {
	it("writes a readable replacement through the atomic helper", () => {
		const root = mkdtempSync(join(tmpdir(), "step-custom-"));
		roots.push(root);
		const path = join(root, "value.json");
		atomicWriteFileSync(path, JSON.stringify({ ok: true }));
		expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ ok: true });
	});

	it.skipIf(process.platform === "win32")("preserves the mode of an existing destination", () => {
		const root = mkdtempSync(join(tmpdir(), "step-custom-"));
		roots.push(root);
		const path = join(root, "value.json");
		writeFileSync(path, "old");
		chmodSync(path, 0o660);

		atomicWriteFileSync(path, "new");

		expect(readFileSync(path, "utf8")).toBe("new");
		expect(statSync(path).mode & 0o777).toBe(0o660);
	});

	it("preserves order and bounds concurrent operations", async () => {
		let active = 0;
		let peak = 0;
		const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (value) => {
			active++;
			peak = Math.max(peak, active);
			await new Promise((resolve) => setTimeout(resolve, 1));
			active--;
			return value * 2;
		});
		expect(result).toEqual([2, 4, 6, 8, 10]);
		expect(peak).toBeLessThanOrEqual(2);
	});

	it("throttles intermediate parses but always parses the final block", () => {
		configureCustom({ streamingParseIntervalMs: 100, streamingParseMinChars: 3 });
		const state = createStreamingParseState();
		expect(shouldParseStreamingJson(state, 3, false, 1000)).toBe(true);
		state.lastParsedAt = 1000;
		state.lastParsedLength = 3;
		expect(shouldParseStreamingJson(state, 6, false, 1001)).toBe(false);
		expect(shouldParseStreamingJson(state, 6, false, 1100)).toBe(true);
		expect(parseStreamingWithSchedule(state, "{}", (value) => JSON.parse(value ?? ""), true)).toEqual({});
	});

	it("uses TTL semantics for catalog freshness", () => {
		configureCustom({ modelCatalogTtlMs: 100 });
		expect(isModelCatalogStale(undefined, 1000)).toBe(true);
		expect(isModelCatalogStale(950, 1000)).toBe(false);
		expect(isModelCatalogStale(900, 1000)).toBe(true);
	});

	it("exposes stable defaults", () => {
		expect(DEFAULT_CUSTOM_CONFIG.findStatConcurrency).toBeGreaterThan(0);
		expect(DEFAULT_CUSTOM_CONFIG.sessionScanConcurrency).toBeGreaterThan(0);
	});

	it("accepts 0 for concurrency settings and rejects negative or fractional values", () => {
		const configured = configureCustom({ findStatConcurrency: 0, sessionScanConcurrency: 0 });
		expect(configured.findStatConcurrency).toBe(0);
		expect(configured.sessionScanConcurrency).toBe(0);
		expect(getCustomConfig().findStatConcurrency).toBe(0);
		expect(getCustomConfig().sessionScanConcurrency).toBe(0);

		for (const field of ["findStatConcurrency", "sessionScanConcurrency"] as const) {
			for (const invalid of [-1, 1.5]) {
				expect(() => configureCustom({ [field]: invalid })).toThrow(
					`Invalid custom config ${field}: expected a non-negative integer`,
				);
			}
		}
	});

	it("handles empty, single-item, unbounded (0), bounded, and invalid concurrency limits", async () => {
		const emptyOp = vi.fn(async () => "never");
		await expect(mapWithConcurrency([], 4, emptyOp)).resolves.toEqual([]);
		await expect(mapWithConcurrency([], 0, emptyOp)).resolves.toEqual([]);
		expect(emptyOp).not.toHaveBeenCalled();

		const singleOp = vi.fn(async (item: string, index: number) => `${item}:${index}`);
		await expect(mapWithConcurrency(["only"], 4, singleOp)).resolves.toEqual(["only:0"]);
		expect(singleOp).toHaveBeenCalledTimes(1);
		expect(singleOp).toHaveBeenCalledWith("only", 0);

		for (const invalidLimit of [-1, 1.5]) {
			await expect(mapWithConcurrency([], invalidLimit, emptyOp)).rejects.toThrow(
				"Concurrency limit must be a non-negative integer",
			);
			await expect(mapWithConcurrency([1, 2], invalidLimit, async (n) => n)).rejects.toThrow(
				"Concurrency limit must be a non-negative integer",
			);
		}

		// limit === 0 runs unbounded: all items start before any barrier resolves.
		const inputs = ["a", "b", "c", "d", "e"];
		let activeUnbounded = 0;
		let peakUnbounded = 0;
		let releaseAll!: () => void;
		const barrier = new Promise<void>((resolve) => {
			releaseAll = resolve;
		});
		const unboundedPromise = mapWithConcurrency(inputs, 0, async (item, index) => {
			activeUnbounded++;
			peakUnbounded = Math.max(peakUnbounded, activeUnbounded);
			if (activeUnbounded === inputs.length) releaseAll();
			await barrier;
			activeUnbounded--;
			return `${index}:${item}`;
		});
		await expect(unboundedPromise).resolves.toEqual(["0:a", "1:b", "2:c", "3:d", "4:e"]);
		expect(peakUnbounded).toBe(inputs.length);

		// Positive limit bounds concurrent active operations while preserving order.
		let activeBounded = 0;
		let peakBounded = 0;
		const bounded = await mapWithConcurrency([10, 20, 30, 40, 50], 2, async (item, index) => {
			activeBounded++;
			peakBounded = Math.max(peakBounded, activeBounded);
			await new Promise((resolve) => setTimeout(resolve, 2));
			activeBounded--;
			return item + index;
		});
		expect(bounded).toEqual([10, 21, 32, 43, 54]);
		expect(peakBounded).toBeLessThanOrEqual(2);
	});

	it("handles initial, repeated empty, eager (interval=0), resumed, and final streaming parses", () => {
		configureCustom({ streamingParseIntervalMs: 100, streamingParseMinChars: 2 });

		// First empty/whitespace call (lastParsedAt === 0) must still invoke parse.
		const initialState = createStreamingParseState();
		const initialParse = vi.fn((raw: string | undefined) => ({ raw: raw ?? "" }));
		expect(parseStreamingWithSchedule(initialState, "   ", initialParse, false)).toEqual({ raw: "   " });
		expect(initialParse).toHaveBeenCalledTimes(1);
		expect(initialState.lastParsedAt).toBeGreaterThan(0);
		expect(initialState.lastParsedLength).toBe(3);

		// Repeated empty/whitespace deltas after an initialized zero-length parse are skipped when interval > 0.
		const emptySkipState = createStreamingParseState();
		const skipParse = vi.fn((raw: string | undefined) => {
			if (!raw || raw.trim() === "") return {};
			return JSON.parse(raw);
		});
		expect(parseStreamingWithSchedule(emptySkipState, "", skipParse, false)).toEqual({});
		expect(skipParse).toHaveBeenCalledTimes(1);
		expect(emptySkipState.lastParsedAt).toBeGreaterThan(0);
		expect(emptySkipState.lastParsedLength).toBe(0);

		expect(parseStreamingWithSchedule(emptySkipState, "", skipParse, false)).toBeUndefined();
		expect(parseStreamingWithSchedule(emptySkipState, "   ", skipParse, false)).toBeUndefined();
		expect(parseStreamingWithSchedule(emptySkipState, undefined, skipParse, false)).toBeUndefined();
		expect(skipParse).toHaveBeenCalledTimes(1);

		// final = true with empty string must always invoke parse even after lastParsedAt > 0 && lastParsedLength === 0.
		expect(parseStreamingWithSchedule(emptySkipState, "", skipParse, true)).toEqual({});
		expect(skipParse).toHaveBeenCalledTimes(2);

		// Real non-empty delta resumes parsing immediately when lastParsedLength === 0, and final output matches interval=0.
		const resumedState = createStreamingParseState();
		const resumedParse = vi.fn((raw: string | undefined) => {
			if (!raw || !raw.trim()) return {};
			try {
				return JSON.parse(raw);
			} catch {
				return { partial: raw };
			}
		});
		const eagerState = createStreamingParseState();
		const eagerParse = vi.fn((raw: string | undefined) => {
			if (!raw || !raw.trim()) return {};
			try {
				return JSON.parse(raw);
			} catch {
				return { partial: raw };
			}
		});

		const deltas = ["", "  ", '{"x":', '{"x":42}'];
		for (const delta of deltas.slice(0, -1)) {
			parseStreamingWithSchedule(resumedState, delta, resumedParse, false);
		}
		// Only the initial "" and the first real non-empty '{"x":' should have parsed (2 calls, middle "  " skipped).
		expect(resumedParse).toHaveBeenCalledTimes(2);

		const finalResumed = parseStreamingWithSchedule(resumedState, deltas[deltas.length - 1], resumedParse, true);

		configureCustom({ streamingParseIntervalMs: 0, streamingParseMinChars: 2 });
		for (const delta of deltas.slice(0, -1)) {
			parseStreamingWithSchedule(eagerState, delta, eagerParse, false);
		}
		// With streamingParseIntervalMs = 0, every repeated empty delta also invokes parse.
		expect(eagerParse).toHaveBeenCalledTimes(3);
		const finalEager = parseStreamingWithSchedule(eagerState, deltas[deltas.length - 1], eagerParse, true);
		expect(finalResumed).toEqual({ x: 42 });
		expect(finalResumed).toEqual(finalEager);
	});
});
