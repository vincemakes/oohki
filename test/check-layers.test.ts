import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { layerProblems } from "../scripts/check-layers.ts";

function tree(files: Record<string, string>): string {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "oohki-layers-"));
	for (const [f, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
		fs.writeFileSync(path.join(root, f), text);
	}
	return root;
}

for (const [what, line] of [
	["an import", 'import { serve } from "../app/server.ts";'],
	["a type import", 'import type { Page } from "../app/server.ts";'],
	["a bare import", 'import "../app/server.ts";'],
	["a re-export", 'export * from "../app/server.ts";'],
	["a dynamic import", 'const a = await import("../app/server.ts");'],
	["a name worked out at run time", "const a = await import(where);"],
	["a folder that only starts like src/bot", 'import { x } from "../bot-extras/x.ts";'],
	["someone else's package", 'import React from "react";'],
] as const) {
	test(`the Bot layer may not reach up: ${what}`, () => {
		assert.equal(layerProblems(tree({ "src/bot/a.ts": line })).length, 1);
	});
}

test("nobody reaches into kiso's insides, the app neither", () => {
	const root = tree({
		"src/bot/a.ts": 'import { x } from "@vincemakes/kiso-runtime/internal";',
		"src/app/b.ts": 'import { y } from "@vincemakes/kiso-runtime/dist/session.js";',
	});
	assert.equal(layerProblems(root).length, 2);
});

test("Node, kiso and its own files are fine, and the app may use the Bot layer", () => {
	const root = tree({
		"src/bot/a.ts": 'import fs from "node:fs";\nimport { createAgent } from "@vincemakes/kiso-runtime";\nimport { b } from "./deep/b.ts";',
		"src/bot/deep/b.ts": 'import { a } from "../a.ts";',
		"src/app/c.ts": 'import { a } from "../bot/a.ts";\nimport React from "react";\nimport { h } from "@vincemakes/kiso-server/http";',
	});
	assert.deepEqual(layerProblems(root), []);
});

test("the Bot layer names no platform that apps are built for (ADR 0034)", () => {
	const dir = path.join(import.meta.dirname, "../src/bot"), named = fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts")).flatMap((f) => fs.readFileSync(path.join(dir, f), "utf8")
		// Where Apple's git and python are is asked of a program with this name.
		.replaceAll("/usr/bin/xcode-select", "").match(/xcode|xcrun|simctl|simulator|swift|iphone|ipad|\bios\b|android|gradle/gi) ?? []);
	assert.deepEqual(named, []);
});
