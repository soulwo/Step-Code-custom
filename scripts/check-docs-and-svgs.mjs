#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");

const CORE_MARKDOWN_FILES = [
	"README.md",
	"README.zh-CN.md",
	"CHANGELOG.md",
	"SECURITY.md",
	"contribute.md",
	"packages/custom/README.md",
];

function normalizePath(value) {
	return value.replaceAll("\\", "/");
}

function collectMarkdownFiles(dir, result = []) {
	if (!existsSync(dir)) return result;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === "node_modules" || entry.name === "dist") continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) collectMarkdownFiles(full, result);
		else if (entry.name.endsWith(".md")) result.push(full);
	}
	return result;
}

function collectSvgFiles(dir) {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith(".svg"))
		.map((entry) => path.join(dir, entry.name))
		.sort((a, b) => a.localeCompare(b));
}

function stripCodeSections(markdown) {
	const lines = markdown.split(/\r?\n/u);
	const output = [];
	let fenceChar = null;
	let fenceLength = 0;

	for (const line of lines) {
		const fenceMatch = /^\s{0,3}(`{3,}|~{3,})/u.exec(line);
		if (fenceMatch) {
			const marker = fenceMatch[1];
			if (!fenceChar) {
				fenceChar = marker[0];
				fenceLength = marker.length;
				output.push("");
				continue;
			}
			if (marker[0] === fenceChar && marker.length >= fenceLength) {
				fenceChar = null;
				fenceLength = 0;
				output.push("");
				continue;
			}
		}
		if (fenceChar) {
			output.push("");
			continue;
		}
		// Replace inline code spans with empty placeholders so line numbers stay accurate.
		output.push(line.replace(/`+[^`]*`+/gu, (match) => " ".repeat(match.length)));
	}
	// Strip HTML comments outside code blocks while preserving line breaks so line numbers remain exact.
	return output.join("\n").replace(/<!--[\s\S]*?-->/gu, (comment) => comment.replace(/[^\n]/gu, " "));
}

function extractHeadingAnchors(markdown) {
	const stripped = stripCodeSections(markdown);
	const anchors = new Set();
	const counts = new Map();

	for (const line of stripped.split("\n")) {
		const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*$/u.exec(line);
		if (heading) {
			const raw = heading[1]
				.replace(/!\[([^\]]*)\]\([^)]*\)/gu, "$1")
				.replace(/\[([^\]]+)\]\([^)]*\)/gu, "$1")
				.replace(/<[^>]+>/gu, "")
				.replace(/[*_~`]/gu, "")
				.trim()
				.toLowerCase();
			// GitHub slugification keeps Unicode letters/numbers, spaces (converted 1:1 to hyphens), and hyphens.
			const base = raw
				.replace(/[^\p{L}\p{N}\s-]/gu, "")
				.replace(/\s/gu, "-")
				.replace(/^-+|-+$/gu, "");
			if (base) {
				const seen = counts.get(base) ?? 0;
				counts.set(base, seen + 1);
				anchors.add(seen === 0 ? base : `${base}-${seen}`);
			}
		}
		for (const attr of line.matchAll(/<(?:a|h[1-6]|div|span|section)\b[^>]*\b(?:id|name)=["']([^"']+)["']/giu)) {
			anchors.add(attr[1].trim().toLowerCase());
		}
	}
	return anchors;
}

const AUTOLINK_FILE_EXT_RE =
	/\.(?:md|markdown|svg|png|jpe?g|gif|webp|ico|json|jsonc|toml|ya?ml|ts|tsx|mts|cts|js|jsx|mjs|cjs|sh|ps1|cmd|bat|txt|html?|css|pdf)$/iu;

function isCandidateLocalAutolink(candidate) {
	if (!candidate || candidate.startsWith("/") || candidate.startsWith("!") || candidate.startsWith("?")) {
		return false;
	}
	if (isExternalTarget(candidate)) return false;
	// Standard email autolinks <user@example.com>
	if (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/u.test(candidate)) return false;
	if (
		candidate.startsWith("./") ||
		candidate.startsWith("../") ||
		candidate.startsWith(".\\") ||
		candidate.startsWith("..\\") ||
		candidate.startsWith("\\")
	) {
		return true;
	}
	if (candidate.startsWith("#") && candidate.length > 1) return true;
	if (candidate.includes("\\")) return true;
	const cleanPath = candidate.split("#")[0].split("?")[0];
	return AUTOLINK_FILE_EXT_RE.test(cleanPath);
}

function parseReferenceDestination(rawRest) {
	const trimmed = rawRest.trim();
	if (!trimmed) return null;
	if (trimmed.startsWith("<")) {
		const closeIdx = trimmed.indexOf(">");
		if (closeIdx > 1) {
			return { target: trimmed.slice(1, closeIdx).trim(), angleSpan: trimmed.slice(0, closeIdx + 1) };
		}
		return null;
	}
	const token = trimmed.split(/\s+/u)[0] ?? "";
	return token ? { target: token, angleSpan: null } : null;
}

function extractMarkdownLinks(markdown) {
	const stripped = stripCodeSections(markdown);
	const links = [];
	const lines = stripped.split("\n");
	const definedRefs = new Set();
	const pendingCollapsedRefs = [];

	for (let index = 0; index < lines.length; index++) {
		const line = lines[index];
		const lineNumber = index + 1;
		const consumedAngleRanges = [];

		const pushLink = (target, lineNo) => {
			if (target) links.push({ target, line: lineNo });
		};

		// 1. Reference-style link definitions: [label]: destination "optional title"
		// Exclude footnote definitions `[^id]: ...` whose body is prose, not a URL.
		const refDefMatch = /^\s{0,3}\[([^\^\]\r\n][^\]]*)\]:\s*(.*)$/u.exec(line);
		if (refDefMatch && refDefMatch[1].trim().length > 0) {
			const normalizedLabel = refDefMatch[1].trim().replace(/\s+/gu, " ").toLowerCase();
			let destInfo = parseReferenceDestination(refDefMatch[2]);
			let destLine = lineNumber;
			if (!destInfo && index + 1 < lines.length) {
				const nextLine = lines[index + 1];
				if (
					nextLine.trim().length > 0 &&
					!/^\s{0,3}(?:#{1,6}\s|\[[^\]]+\]:)/u.test(nextLine)
				) {
					destInfo = parseReferenceDestination(nextLine);
					destLine = lineNumber + 1;
				}
			}
			if (destInfo?.target) {
				definedRefs.add(normalizedLabel);
				pushLink(destInfo.target, destLine);
				if (destInfo.angleSpan && destLine === lineNumber) {
					const anglePos = line.indexOf(destInfo.angleSpan, line.indexOf("]:") + 2);
					if (anglePos !== -1) {
						consumedAngleRanges.push([anglePos, anglePos + destInfo.angleSpan.length]);
					}
				}
				continue;
			}
		}

		// 2. Standard Markdown links and images: [text](target) and ![alt](target)
		let cursor = 0;
		while (cursor < line.length) {
			const bracketClose = line.indexOf("](", cursor);
			if (bracketClose === -1) break;
			// Ignore escaped brackets `\](`
			if (bracketClose > 0 && line[bracketClose - 1] === "\\") {
				cursor = bracketClose + 2;
				continue;
			}
			const start = bracketClose + 2;
			if (line[start] === "<") {
				const angleEnd = line.indexOf(">", start + 1);
				if (angleEnd !== -1) {
					consumedAngleRanges.push([start, angleEnd + 1]);
					pushLink(line.slice(start + 1, angleEnd).trim(), lineNumber);
					cursor = angleEnd + 1;
					continue;
				}
			}
			let depth = 0;
			let end = start;
			let inQuote = null;
			while (end < line.length) {
				const ch = line[end];
				if (inQuote) {
					if (ch === inQuote && line[end - 1] !== "\\") inQuote = null;
				} else if (ch === '"' || ch === "'") {
					inQuote = ch;
				} else if (ch === "(") {
					depth++;
				} else if (ch === ")") {
					if (depth === 0) break;
					depth--;
				}
				end++;
			}
			if (end < line.length && line[end] === ")") {
				const rawInside = line.slice(start, end).trim();
				const target = rawInside.split(/\s+/u)[0] ?? "";
				pushLink(target, lineNumber);
				cursor = end + 1;
			} else {
				cursor = start;
			}
		}

		// 3. Collapsed reference links `[label][]` / `![label][]` to catch undefined reference usages
		for (const match of line.matchAll(/!?\[([^\^\]\r\n][^\]]*)\]\[\]/gu)) {
			const idx = match.index ?? 0;
			if (idx > 0 && line[idx - 1] === "\\") continue;
			const label = match[1].trim().replace(/\s+/gu, " ").toLowerCase();
			if (label) pendingCollapsedRefs.push({ label, raw: match[1], line: lineNumber });
		}

		// 4. HTML <img src="..."> and <a href="...">
		for (const match of line.matchAll(/<(?:img\b[^>]*\bsrc|a\b[^>]*\bhref)=["']([^"']+)["']/giu)) {
			pushLink(match[1].trim(), lineNumber);
		}

		// 5. Angle-bracket local autolinks: <./path.md>, <../guide.md#sec>, <docs/foo.md>, <#anchor>, <sub\bad.md>
		for (const match of line.matchAll(/<([^<>\s]+)>/gu)) {
			const startIdx = match.index ?? 0;
			const endIdx = startIdx + match[0].length;
			if (consumedAngleRanges.some(([s, e]) => startIdx >= s && endIdx <= e)) continue;
			const candidate = match[1].trim();
			if (isCandidateLocalAutolink(candidate)) {
				pushLink(candidate, lineNumber);
			}
		}
	}

	for (const ref of pendingCollapsedRefs) {
		if (!definedRefs.has(ref.label)) {
			links.push({ target: "", undefinedRef: ref.raw, line: ref.line });
		}
	}

	return links;
}

function isExternalTarget(target) {
	return /^(?:https?:|mailto:|tel:|data:|javascript:|vscode:|file:)/iu.test(target);
}

function safeDecode(value) {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

export function analyzeMarkdownFile(
	repoRelPath,
	text,
	{ rootDir = repoRoot, fileExists = existsSync, readText = (file) => readFileSync(file, "utf8") } = {},
) {
	const normalizedRel = normalizePath(repoRelPath);
	const errors = [];
	const currentAbsPath = path.resolve(rootDir, normalizedRel);
	const currentDir = path.dirname(currentAbsPath);
	const anchorCache = new Map();

	const getAnchors = (filePath) => {
		const key = normalizePath(filePath);
		if (!anchorCache.has(key)) {
			const content = key === normalizePath(currentAbsPath) ? text : readText(filePath);
			anchorCache.set(key, extractHeadingAnchors(content));
		}
		return anchorCache.get(key);
	};

	for (const entry of extractMarkdownLinks(text)) {
		const { target, line, undefinedRef } = entry;
		if (undefinedRef !== undefined) {
			errors.push(`${normalizedRel}:${line}: undefined reference link "[${undefinedRef}][]"`);
			continue;
		}
		if (!target || isExternalTarget(target)) continue;
		const hashIndex = target.indexOf("#");
		const rawFilePart = hashIndex >= 0 ? target.slice(0, hashIndex) : target;
		const rawFragment = hashIndex >= 0 ? target.slice(hashIndex + 1) : undefined;
		const rawPathWithoutQuery = rawFilePart.split("?")[0];
		const filePart = safeDecode(rawPathWithoutQuery);

		if (rawPathWithoutQuery.includes("\\") || filePart.includes("\\")) {
			errors.push(
				`${normalizedRel}:${line}: link target "${target}" uses Windows backslash "\\"; use forward slash "/"`,
			);
			continue;
		}

		let targetAbsPath = currentAbsPath;
		if (filePart.length > 0) {
			targetAbsPath = filePart.startsWith("/")
				? path.resolve(rootDir, filePart.slice(1))
				: path.resolve(currentDir, filePart);
			if (!fileExists(targetAbsPath)) {
				errors.push(`${normalizedRel}:${line}: missing link target "${target}"`);
				continue;
			}
		}

		if (rawFragment && targetAbsPath.toLowerCase().endsWith(".md")) {
			const decodedFragment = safeDecode(rawFragment).trim().toLowerCase();
			if (decodedFragment) {
				const anchors = getAnchors(targetAbsPath);
				// Allow GitHub line/range references or exact anchor matches.
				if (!/^L\d+(?:-L?\d+)?$/iu.test(decodedFragment) && !anchors.has(decodedFragment)) {
					errors.push(`${normalizedRel}:${line}: missing heading anchor "#${rawFragment}" in "${filePart || normalizedRel}"`);
				}
			}
		}
	}

	return errors;
}

function parseAttributes(rawAttrs) {
	const attrs = new Map();
	for (const match of rawAttrs.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu)) {
		attrs.set(match[1], match[2] ?? match[3] ?? "");
	}
	return attrs;
}

function parseNumericList(value) {
	return value
		.trim()
		.split(/[\s,]+/u)
		.filter(Boolean);
}

function stripAndValidateXmlComments(normalizedRel, source, errors) {
	let result = "";
	let cursor = 0;
	while (cursor < source.length) {
		const openIdx = source.indexOf("<!--", cursor);
		if (openIdx === -1) {
			result += source.slice(cursor);
			break;
		}
		result += source.slice(cursor, openIdx);
		const closeIdx = source.indexOf("-->", openIdx + 4);
		if (closeIdx === -1) {
			errors.push(`${normalizedRel}: unclosed XML comment`);
			break;
		}
		const body = source.slice(openIdx + 4, closeIdx);
		// XML 1.0 §2.5 forbids "--" inside comments and trailing "-" right before "-->".
		if (body.includes("--") || body.endsWith("-")) {
			errors.push(`${normalizedRel}: XML comment contains forbidden "--" sequence`);
		}
		cursor = closeIdx + 3;
	}
	return result;
}

function stripAndValidateCdata(normalizedRel, source, errors) {
	let result = "";
	let cursor = 0;
	while (cursor < source.length) {
		const openIdx = source.indexOf("<![CDATA[", cursor);
		if (openIdx === -1) {
			result += source.slice(cursor);
			break;
		}
		result += source.slice(cursor, openIdx);
		const closeIdx = source.indexOf("]]>", openIdx + 9);
		if (closeIdx === -1) {
			errors.push(`${normalizedRel}: unclosed CDATA section`);
			break;
		}
		cursor = closeIdx + 3;
	}
	return result;
}

export function analyzeSvgText(repoRelPath, text) {
	const normalizedRel = normalizePath(repoRelPath);
	const errors = [];

	// Strip UTF-8 BOM and validate/strip XML comments FIRST so `&` or `NaN` inside
	// legitimate comments never trigger false positives, while illegal `--` in comments is caught.
	const withoutBom = text.replace(/^\uFEFF/u, "");
	const withoutComments = stripAndValidateXmlComments(normalizedRel, withoutBom, errors);
	const withoutProlog = withoutComments
		.replace(/<\?[\s\S]*?\?>/gu, "")
		.replace(/<!DOCTYPE[\s\S]*?>/giu, "");
	const cleaned = stripAndValidateCdata(normalizedRel, withoutProlog, errors);

	// Check unescaped ampersands across active SVG markup/text (outside comments and CDATA).
	const withoutValidEntities = cleaned.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/gu, "");
	if (withoutValidEntities.includes("&")) {
		errors.push(`${normalizedRel}: contains unescaped "&" character`);
	}

	// Check forbidden NaN / undefined / Infinity literals in active SVG content/attributes.
	if (/\b(?:NaN|undefined|Infinity)\b/u.test(withoutProlog)) {
		errors.push(`${normalizedRel}: contains NaN, undefined, or Infinity`);
	}

	const stack = [];
	let rootCount = 0;
	let rootTagName = null;
	let viewBox = null;

	const tagRegex = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^>"']*(?:"[^"]*"|'[^']*'))*\s*)(\/?)>/gu;
	let lastIndex = 0;
	for (const match of cleaned.matchAll(tagRegex)) {
		const between = cleaned.slice(lastIndex, match.index);
		if (between.includes("<")) {
			errors.push(`${normalizedRel}: malformed "<" inside markup or text`);
		}
		lastIndex = (match.index ?? 0) + match[0].length;

		const isClosing = match[1] === "/";
		const tagName = match[2];
		const rawAttrs = match[3] ?? "";
		const isSelfClosing = match[4] === "/";

		if (isClosing && isSelfClosing) {
			errors.push(`${normalizedRel}: malformed self-closing end tag </${tagName}/>`);
			continue;
		}

		if (isClosing) {
			if (stack.length === 0) {
				errors.push(`${normalizedRel}: unexpected closing tag </${tagName}>`);
				continue;
			}
			const expected = stack.pop();
			if (expected !== tagName) {
				errors.push(`${normalizedRel}: mismatched closing tag </${tagName}> (expected </${expected}>)`);
			}
			continue;
		}

		if (stack.length === 0) {
			rootCount++;
			rootTagName = tagName;
		}

		const attrs = parseAttributes(rawAttrs);
		if (tagName === "svg" && stack.length === 0) {
			const rawViewBox = attrs.get("viewBox");
			if (!rawViewBox) {
				errors.push(`${normalizedRel}: <svg> is missing viewBox attribute`);
			} else {
				const parts = parseNumericList(rawViewBox).map(Number);
				if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n)) || parts[2] <= 0 || parts[3] <= 0) {
					errors.push(`${normalizedRel}: invalid viewBox "${rawViewBox}"`);
				} else {
					viewBox = { minX: parts[0], minY: parts[1], width: parts[2], height: parts[3] };
				}
			}
		}

		if (viewBox && (tagName === "text" || tagName === "tspan")) {
			for (const axis of ["x", "y"]) {
				const rawCoord = attrs.get(axis);
				if (!rawCoord) continue;
				for (const token of parseNumericList(rawCoord)) {
					if (token.endsWith("%")) continue;
					const value = Number(token);
					if (!Number.isFinite(value)) {
						errors.push(`${normalizedRel}: <${tagName}> has non-numeric ${axis}="${rawCoord}"`);
						continue;
					}
					const min = axis === "x" ? viewBox.minX : viewBox.minY;
					const max = axis === "x" ? viewBox.minX + viewBox.width : viewBox.minY + viewBox.height;
					if (value < min || value > max) {
						errors.push(
							`${normalizedRel}: <${tagName}> coordinate ${axis}=${value} is outside viewBox [${min}, ${max}]`,
						);
					}
				}
			}
		}

		if (tagName === "rect") {
			for (const dim of ["width", "height"]) {
				const rawDim = attrs.get(dim);
				if (!rawDim || rawDim.endsWith("%")) continue;
				const value = Number(rawDim);
				if (!Number.isFinite(value) || value < 0) {
					errors.push(`${normalizedRel}: <rect> has invalid ${dim}="${rawDim}"`);
				}
			}
		}

		if (!isSelfClosing) {
			stack.push(tagName);
		}
	}

	if (cleaned.slice(lastIndex).includes("<")) {
		errors.push(`${normalizedRel}: trailing unclosed "<"`);
	}
	if (rootCount !== 1 || rootTagName !== "svg") {
		errors.push(`${normalizedRel}: expected exactly one <svg> root element (found ${rootCount}, root=${rootTagName})`);
	}
	if (stack.length > 0) {
		errors.push(`${normalizedRel}: unclosed XML tags: ${stack.join(", ")}`);
	}

	return errors;
}

function runReal() {
	const markdownPaths = new Set();
	for (const rel of CORE_MARKDOWN_FILES) {
		const full = path.join(repoRoot, rel);
		if (existsSync(full)) markdownPaths.add(full);
	}
	for (const docFile of collectMarkdownFiles(path.join(repoRoot, "docs"))) {
		markdownPaths.add(docFile);
	}

	const svgPaths = collectSvgFiles(path.join(repoRoot, "docs", "assets"));
	const sortedMd = [...markdownPaths].sort((a, b) => a.localeCompare(b));
	const errors = [];

	for (const mdPath of sortedMd) {
		const rel = path.relative(repoRoot, mdPath);
		errors.push(...analyzeMarkdownFile(rel, readFileSync(mdPath, "utf8")));
	}
	for (const svgPath of svgPaths) {
		const rel = path.relative(repoRoot, svgPath);
		errors.push(...analyzeSvgText(rel, readFileSync(svgPath, "utf8")));
	}

	if (errors.length > 0) {
		console.error(`docs-and-svgs check failed (${errors.length} issue(s)):`);
		for (const err of errors) console.error(`  ${err}`);
		process.exit(1);
	}

	console.log(
		`docs-and-svgs check passed (${sortedMd.length} markdown files, ${svgPaths.length} SVG assets verified).`,
	);
}

function runSelfTest() {
	const failures = [];
	const expectClean = (label, result) => {
		if (result.length > 0) failures.push(`${label}: expected clean, got ${result.join(" | ")}`);
	};
	const expectError = (label, result) => {
		if (result.length === 0) failures.push(`${label}: expected error, got clean`);
	};

	expectClean(
		"valid markdown link",
		analyzeMarkdownFile("docs/test.md", "# Title\n\nSee [Guide](performance.md) and [Local](#title).", {
			fileExists: (target) => normalizePath(target).endsWith("/docs/performance.md"),
			readText: () => "# Performance\n",
		}),
	);
	expectClean(
		"ignores links inside fenced code",
		analyzeMarkdownFile("docs/test.md", "```md\n[Missing](nonexistent-file.md)\n```\n", {
			fileExists: () => false,
		}),
	);
	expectError(
		"broken relative link",
		analyzeMarkdownFile("docs/test.md", "See [Broken](does-not-exist.md).", {
			fileExists: () => false,
		}),
	);
	expectError(
		"missing anchor",
		analyzeMarkdownFile("docs/test.md", "# Intro\n\nJump to [Missing](#unknown-section).", {
			fileExists: () => true,
			readText: () => "# Intro\n",
		}),
	);
	expectError(
		"windows backslash relative link",
		analyzeMarkdownFile("docs/test.md", "See [Win](sub\\target.md).", {
			fileExists: () => true,
		}),
	);
	expectError(
		"broken reference-style link definition",
		analyzeMarkdownFile("docs/test.md", "See [Ref][doc].\n\n[doc]: ./missing-ref.md\n", {
			fileExists: () => false,
		}),
	);
	expectError(
		"broken local autolink",
		analyzeMarkdownFile("docs/test.md", "Open <./missing-auto.md>.", {
			fileExists: () => false,
		}),
	);

	expectClean(
		"valid svg with ampersand and NaN inside XML comment",
		analyzeSvgText(
			"docs/assets/ok.svg",
			'<!-- R&D & QA note: check NaN / undefined / Infinity --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="100" height="100"/><text x="10" y="20">A &amp; B</text></svg>',
		),
	);
	expectError(
		"forbidden double hyphen inside XML comment",
		analyzeSvgText(
			"docs/assets/bad-comment.svg",
			'<!-- step --help --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="100" height="100"/></svg>',
		),
	);
	expectError(
		"unescaped ampersand",
		analyzeSvgText(
			"docs/assets/bad-amp.svg",
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="10" y="20">A & B</text></svg>',
		),
	);
	expectError(
		"unclosed svg tag",
		analyzeSvgText("docs/assets/bad-tag.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g></svg>'),
	);
	expectError(
		"negative text coordinate",
		analyzeSvgText(
			"docs/assets/bad-coord.svg",
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="-5" y="20">Out</text></svg>',
		),
	);
	expectError(
		"NaN literal",
		analyzeSvgText(
			"docs/assets/bad-nan.svg",
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="NaN" y="20">Bad</text></svg>',
		),
	);

	if (failures.length > 0) {
		console.error("docs-and-svgs self-test FAILED:");
		for (const failure of failures) console.error(`  ${failure}`);
		process.exit(1);
	}
	console.log("docs-and-svgs self-test passed.");
}

if (process.argv.includes("--self-test")) runSelfTest();
else if (!process.argv.includes("--no-run")) runReal();
