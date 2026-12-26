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
	return output.join("\n");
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

function extractMarkdownLinks(markdown) {
	const stripped = stripCodeSections(markdown);
	const links = [];
	const lines = stripped.split("\n");

	for (let index = 0; index < lines.length; index++) {
		const line = lines[index];
		const lineNumber = index + 1;

		// Standard Markdown links and images: [text](target) and ![alt](target)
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
					links.push({ target: line.slice(start + 1, angleEnd).trim(), line: lineNumber });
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
				if (target) links.push({ target, line: lineNumber });
				cursor = end + 1;
			} else {
				cursor = start;
			}
		}

		// HTML <img src="..."> and <a href="...">
		for (const match of line.matchAll(/<(?:img\b[^>]*\bsrc|a\b[^>]*\bhref)=["']([^"']+)["']/giu)) {
			links.push({ target: match[1].trim(), line: lineNumber });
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

	for (const { target, line } of extractMarkdownLinks(text)) {
		if (!target || isExternalTarget(target)) continue;
		const hashIndex = target.indexOf("#");
		const rawFilePart = hashIndex >= 0 ? target.slice(0, hashIndex) : target;
		const rawFragment = hashIndex >= 0 ? target.slice(hashIndex + 1) : undefined;
		const filePart = safeDecode(rawFilePart.split("?")[0]);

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

export function analyzeSvgText(repoRelPath, text) {
	const normalizedRel = normalizePath(repoRelPath);
	const errors = [];

	// Check unescaped ampersands across the SVG document.
	const withoutValidEntities = text.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/gu, "");
	if (withoutValidEntities.includes("&")) {
		errors.push(`${normalizedRel}: contains unescaped "&" character`);
	}

	// Check forbidden NaN / undefined / Infinity literals in SVG content/attributes.
	if (/\b(?:NaN|undefined|Infinity)\b/u.test(text)) {
		errors.push(`${normalizedRel}: contains NaN, undefined, or Infinity`);
	}

	// Strip UTF-8 BOM, XML declaration, DOCTYPE, and comments before tag-stack validation.
	const cleaned = text
		.replace(/^\uFEFF/u, "")
		.replace(/<\?[\s\S]*?\?>/gu, "")
		.replace(/<!DOCTYPE[\s\S]*?>/giu, "")
		.replace(/<!--[\s\S]*?-->/gu, "");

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

	expectClean(
		"valid svg",
		analyzeSvgText(
			"docs/assets/ok.svg",
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="100" height="100"/><text x="10" y="20">A &amp; B</text></svg>',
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
