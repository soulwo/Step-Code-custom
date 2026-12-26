import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Prevent top-level CLI execution when importing analyzeMarkdownFile / analyzeSvgText
// in isolation from the full repo docs/assets scan.
const addedNoRun = !process.argv.includes("--no-run");
if (addedNoRun) process.argv.push("--no-run");
const { analyzeMarkdownFile, analyzeSvgText } = await import("./check-docs-and-svgs.mjs");
if (addedNoRun) process.argv.pop();

const guardScriptPath = fileURLToPath(new URL("./check-docs-and-svgs.mjs", import.meta.url));

function normalize(value) {
	return value.replaceAll("\\", "/");
}

test("analyzeMarkdownFile accepts valid relative links, reference defs, autolinks, anchors, HTML tags, and comments/code", () => {
	const files = new Map([
		[
			"docs/guide.md",
			[
				"# Guide Overview",
				"",
				"See [中文章节](#中文章节) and [Repeated](#section) / [Repeated 2](#section-1).",
				"Jump to [Performance](performance.md#latency-metrics) or [Line Range](performance.md#L12-L20).",
				"Check [Custom Anchor](#custom-id) and [Root README](../README.md).",
				"Reference links: [Perf Ref][perf-doc], [Angle Ref][angle-doc], and collapsed [perf-doc][].",
				"Autolinks: <./performance.md#section>, <../README.md>, <#custom-id>, <https://example.com>, <user@example.com>.",
				"Placeholders like <cwd>, <provider/modelId>, <tool=mode>, and matrix[0][1] are not treated as file links.",
				"Footnotes like [^note1] are ignored.",
				"<!-- [Commented dead link](missing-in-comment.md) and <./also-ignored.md> -->",
				'<img src="assets/diagram.svg" alt="diagram">',
				'<a href="performance.md#section">Performance</a>',
				"",
				"[perf-doc]: performance.md#latency-metrics \"Perf Title\"",
				"[angle-doc]: <./assets/diagram.svg>",
				"[^note1]: This footnote mentions ./not-a-link.md in plain prose.",
				"",
				"## 中文章节",
				"## Section",
				"## Section",
				'<a id="custom-id"></a>',
				"",
				"```md",
				"[Broken inside fence](missing.md#nope)",
				"[bad-ref]: ./missing-fence.md",
				"<./missing-fence-auto.md>",
				"```",
				"Inline `[Broken inline](missing.md)` and `<./inline-code.md>` are also ignored.",
			].join("\n"),
		],
		["docs/performance.md", "# Performance\n\n## Latency Metrics\n\n## Section\n"],
		["README.md", "# StepCode\n"],
		["docs/assets/diagram.svg", '<svg viewBox="0 0 10 10"></svg>'],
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
	const files = new Map([["docs/performance.md", "# Performance\n\n## Existing\n"]]);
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

test("analyzeMarkdownFile rejects Windows backslash relative paths even when fileExists would return true", () => {
	const markdown = [
		"# Backslash Links",
		"",
		"1. [Win rel](sub\\target.md)",
		"2. [Win leading](\\docs\\sub\\target.md)",
		'3. <img src="assets\\diagram.svg" alt="win-img">',
		"4. [Encoded backslash](sub%5Ctarget.md)",
		"6. <.\\sub\\auto.md>",
		"",
		"[win-ref]: .\\sub\\target.md",
	].join("\n");

	const errors = analyzeMarkdownFile("docs/test.md", markdown, {
		// Simulate Windows fs.existsSync returning true for backslash paths
		fileExists: () => true,
		readText: () => "# Target\n",
	});

	assert.equal(errors.length, 6);
	for (const err of errors) {
		assert.match(err, /uses Windows backslash "\\"; use forward slash "\/"/);
	}
});

test("analyzeMarkdownFile validates reference-style definitions, multiline defs, collapsed refs, and local autolinks", () => {
	const files = new Map([["docs/existing.md", "# Existing\n\n## Good Section\n"]]);
	const rootDir = path.resolve("/virtual-repo");
	const resolveRel = (absPath) => normalize(path.relative(rootDir, absPath));

	const markdown = [
		"# Ref & Autolink Failures",
		"",
		"Use [Broken Ref][r1], [Bad Anchor Ref][r2], [Multiline Ref][r3], and [undefined-collapsed][].",
		"Autolinks: <./missing-auto.md>, <existing.md#bad-anchor>, <#missing-local>.",
		"",
		"[r1]: ./missing-ref.md",
		"[r2]: <existing.md#nope> 'Title'",
		"[r3]:",
		"  ./missing-multiline.md",
	].join("\n");

	const errors = analyzeMarkdownFile("docs/test.md", markdown, {
		rootDir,
		fileExists: (absPath) => files.has(resolveRel(absPath)),
		readText: (absPath) => files.get(resolveRel(absPath)) ?? "",
	});

	assert.equal(errors.length, 7);
	assert.ok(errors.some((e) => e.includes('docs/test.md:4: missing link target "./missing-auto.md"')));
	assert.ok(errors.some((e) => e.includes('docs/test.md:4: missing heading anchor "#bad-anchor"')));
	assert.ok(errors.some((e) => e.includes('docs/test.md:4: missing heading anchor "#missing-local"')));
	assert.ok(errors.some((e) => e.includes('docs/test.md:6: missing link target "./missing-ref.md"')));
	assert.ok(errors.some((e) => e.includes('docs/test.md:7: missing heading anchor "#nope"')));
	assert.ok(errors.some((e) => e.includes('docs/test.md:9: missing link target "./missing-multiline.md"')));
	assert.ok(errors.some((e) => e.includes('docs/test.md:3: undefined reference link "[undefined-collapsed][]"')));
});

test("analyzeSvgText accepts well-formed SVG, including '&' and 'NaN'/'undefined' inside XML comments and CDATA", () => {
	const svg = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		"<!-- R&D & QA benchmark chart: verifies NaN, undefined, and Infinity are absent -->",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 400">',
		"  <style><![CDATA[ .label { content: 'a & b'; } ]]></style>",
		'  <rect x="0" y="0" width="100%" height="400" fill="#111" />',
		'  <g id="labels">',
		'    <text x="24" y="48">Step &amp; Custom &#38; &#x26; OK</text>',
		'    <text x="50%" y="390"><tspan x="120" y="360">Bounded</tspan></text>',
		"  </g>",
		"</svg>",
	].join("\n");

	assert.deepEqual(analyzeSvgText("docs/assets/valid.svg", svg), []);
});

test("analyzeSvgText rejects unescaped ampersands, illegal XML comments, mismatched tags, NaN literals, and out-of-viewBox text", () => {
	const unescapedAmp = analyzeSvgText(
		"docs/assets/amp.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="10" y="20">A & B</text></svg>',
	);
	assert.ok(unescapedAmp.some((err) => err.includes('unescaped "&"')));

	const doubleHyphenComment = analyzeSvgText(
		"docs/assets/comment-dash.svg",
		'<!-- Command 2: step --help --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="10" height="10"/></svg>',
	);
	assert.ok(doubleHyphenComment.some((err) => err.includes('XML comment contains forbidden "--" sequence')));

	const shortDegenerateComment = analyzeSvgText(
		"docs/assets/comment-short.svg",
		'<!---><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="10" height="10"/></svg>',
	);
	assert.ok(shortDegenerateComment.some((err) => err.includes("unclosed XML comment")));

	const trailingHyphenComment = analyzeSvgText(
		"docs/assets/comment-trail.svg",
		'<!-- trailing ---><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="10" height="10"/></svg>',
	);
	assert.ok(trailingHyphenComment.some((err) => err.includes('XML comment contains forbidden "--" sequence')));

	const unclosedComment = analyzeSvgText(
		"docs/assets/comment-unclosed.svg",
		'<!-- unclosed<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>',
	);
	assert.ok(unclosedComment.some((err) => err.includes("unclosed XML comment")));

	const mismatched = analyzeSvgText(
		"docs/assets/mismatch.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g><text x="10" y="20">Hi</g></text></svg>',
	);
	assert.ok(mismatched.some((err) => err.includes("mismatched closing tag </g> (expected </text>)")));

	const nanLiteral = analyzeSvgText(
		"docs/assets/nan.svg",
		'<!-- safe comment --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="NaN" y="20">Bad</text></svg>',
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

test("check-docs-and-svgs.mjs --self-test and live repository scan pass", () => {
	const selfTest = spawnSync(process.execPath, [guardScriptPath, "--self-test"], { encoding: "utf8" });
	assert.equal(selfTest.status, 0, `--self-test failed:\n${selfTest.stdout}\n${selfTest.stderr}`);

	const liveScan = spawnSync(process.execPath, [guardScriptPath], { encoding: "utf8" });
	assert.equal(liveScan.status, 0, `live repo scan failed:\n${liveScan.stdout}\n${liveScan.stderr}`);
	assert.match(liveScan.stdout, /docs-and-svgs check passed/);
});
