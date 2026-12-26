import { type CustomConfig, getCustomConfig } from "./config.ts";

export interface StreamingParseState {
	lastParsedAt: number;
	lastParsedLength: number;
}

export function createStreamingParseState(): StreamingParseState {
	return { lastParsedAt: 0, lastParsedLength: 0 };
}

export function shouldParseStreamingJson(
	state: StreamingParseState,
	nextLength: number,
	final = false,
	now = Date.now(),
	config: CustomConfig = getCustomConfig(),
): boolean {
	if (final || state.lastParsedLength === 0 || nextLength < state.lastParsedLength) return true;
	if (nextLength === state.lastParsedLength) return false;
	if (config.streamingParseIntervalMs === 0) return true;
	return (
		now - state.lastParsedAt >= config.streamingParseIntervalMs &&
		nextLength - state.lastParsedLength >= config.streamingParseMinChars
	);
}

/** Parse only when the scheduler allows it; undefined means the previous parsed value remains usable. */
export function parseStreamingWithSchedule<T>(
	state: StreamingParseState,
	partial: string | undefined,
	parse: (value: string | undefined) => T,
	final = false,
): T | undefined {
	const config = getCustomConfig();
	const now = Date.now();
	if (
		config.streamingParseIntervalMs > 0 &&
		final === false &&
		state.lastParsedAt > 0 &&
		state.lastParsedLength === 0 &&
		(!partial || partial.trim() === "")
	) {
		return undefined;
	}
	const length = partial?.length ?? 0;
	if (!shouldParseStreamingJson(state, length, final, now, config)) return undefined;
	const result = parse(partial);
	state.lastParsedAt = now;
	state.lastParsedLength = length;
	return result;
}
