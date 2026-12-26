import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

// Prevent top-level CLI execution when importing analyzeMarkdownFile / analyzeSvgText
// in isolation from the full repo docs/assets scan.
const addedNoRun = !process.argv.includes("--no-run");
if (addedNoRun) process.argv.push("--no-run");
const { analyzeMarkdownFile, analyzeSvgText } = await import("./check-docs-and-svgs.mjs");
if (addedNoRun) process.argv.pop();

function normalize(value) {
	return value.replaceAll("\\", "/");
}

test("analyzeMarkdownFile accepts valid relative links, anchors, HTML tags, and fenced-code examples", () => {
	const files = new Map([
		[
			"docs/guide.md",
			[
				"# Guide Overview",
				"",
				"See [中文章节](#中文章节) and [Repeated](#section) / [Repeated 2](#section-1).",
				"Jump to [Performance](performance.md#latency-metrics) or [Line Range](performance.md#L12-L20).",
				"Check [Custom Anchor](#custom-id) and [Root README](../README.md).",
				'<img src="assets/diagram.svg" alt="diagram">',
				'<a href="performance.md#section">Performance</a>',
				"",
				"## 中文章节",
				"## Section",
				"## Section",
				'<a id="custom-id"></a>',
				"",
				"```md",
				"[Broken inside fence](missing.md#nope)",
				"```",
				"Inline `[Broken inline](missing.md)` is also ignored.",
			].join("\n"),
		],
		["docs/performance.md", "# Performance\n\n## Latency Metrics\n\n## Section\n"],
		["README.md", "# StepCode\n"],
		["docs/assets/diagram.svg", "<svg viewBox=\"0 0 10 10\"></svg>"],
	]);

	const rootDir = path.resolve("/virtual-repo");
	const resolveRel = (absPath) => normalize(path.relative(rootDir, absPath));
	const errors = analyzeMarkdownFile("docs/guide.md", files.get("docs/guide.md"), {
		rootDir,
		fileExists: (absPath) => files.has(resolveRel(absPath)),
		readText: (absPath) => files.get(resolveRel(absPath)) ?? "",
	});

	assert.deepEqual(errors, []);
});

test("analyzeMarkdownFile reports missing relative links and missing heading anchors", () => {
	const files = new Map([
		["docs/performance.md", "# Performance\n\n## Existing\n"],
	]);
	const rootDir = path.resolve("/virtual-repo");
	const resolveRel = (absPath) => normalize(path.relative(rootDir, absPath));

	const markdown = [
		"# Broken",
		"",
		"1. [Missing file](does-not-exist.md)",
		'2. <img src="assets/missing.svg" alt="missing">',
		"3. [Missing local anchor](#nope)",
		"4. [Missing cross-file anchor](performance.md#missing-heading)",
	].join("\n");

	const errors = analyzeMarkdownFile("docs/test.md", markdown, {
		rootDir,
		fileExists: (absPath) => files.has(resolveRel(absPath)),
		readText: (absPath) => files.get(resolveRel(absPath)) ?? "",
	});

	assert.equal(errors.length, 4);
	assert.match(errors[0], /docs\/test\.md:3: missing link target "does-not-exist\.md"/);
	assert.match(errors[1], /docs\/test\.md:4: missing link target "assets\/missing\.svg"/);
	assert.match(errors[2], /docs\/test\.md:5: missing heading anchor "#nope"/);
	assert.match(errors[3], /docs\/test\.md:6: missing heading anchor "#missing-heading"/);
});

test("analyzeSvgText accepts well-formed SVG with valid entities and viewBox-bounded geometry", () => {
	const svg = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		"<!-- valid benchmark chart -->",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 400">',
		'  <rect x="0" y="0" width="100%" height="400" fill="#111" />',
		'  <g id="labels">',
		'    <text x="24" y="48">Step &amp; Custom &#38; &#x26; OK</text>',
		'    <text x="50%" y="390"><tspan x="120" y="360">Bounded</tspan></text>',
		"  </g>",
		"</svg>",
	].join("\n");

	assert.deepEqual(analyzeSvgText("docs/assets/valid.svg", svg), []);
});

test("analyzeSvgText rejects unescaped ampersands, mismatched tags, NaN literals, and out-of-viewBox text", () => {
	const unescapedAmp = analyzeSvgText(
		"docs/assets/amp.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="10" y="20">A & B</text></svg>',
	);
	assert.ok(unescapedAmp.some((err) => err.includes('unescaped "&"')));

	const mismatched = analyzeSvgText(
		"docs/assets/mismatch.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g><text x="10" y="20">Hi</g></text></svg>',
	);
	assert.ok(mismatched.some((err) => err.includes("mismatched closing tag </g> (expected </text>)")));

	const nanLiteral = analyzeSvgText(
		"docs/assets/nan.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="NaN" y="20">Bad</text></svg>',
	);
	assert.ok(nanLiteral.some((err) => err.includes("NaN, undefined, or Infinity")));

	const negativeCoord = analyzeSvgText(
		"docs/assets/neg.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="-1" y="20">Neg</text></svg>',
	);
	assert.ok(negativeCoord.some((err) => err.includes("coordinate x=-1 is outside viewBox [0, 100]")));

	const overflowCoord = analyzeSvgText(
		"docs/assets/overflow.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="20" y="105">Out</text></svg>',
	);
	assert.ok(overflowCoord.some((err) => err.includes("coordinate y=105 is outside viewBox [0, 100]")));

	const negativeRect = analyzeSvgText(
		"docs/assets/rect.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="-10" height="10"/></svg>',
	);
	assert.ok(negativeRect.some((err) => err.includes('<rect> has invalid width="-10"')));
});
