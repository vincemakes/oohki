import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const read = (file: string): string => fs.readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");

test("the number is the same wherever it is written", () => {
	const { version } = JSON.parse(read("package.json")) as { version: string }, lock = JSON.parse(read("package-lock.json")) as { version: string; packages: Record<string, { version: string }> };
	assert.match(version, /^\d+\.\d+\.\d+$/); assert.deepEqual([lock.version, lock.packages[""]!.version, /^> Status: v(\S+),/m.exec(read("README.md"))?.[1]], [version, version, version]);
});

test("whoever is told the number is told this one", () => {
	const all = (fs.readdirSync(path.resolve(import.meta.dirname, "../src"), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)); assert.ok(all.length > 50);
	assert.deepEqual(all.filter((f) => /\bversion: "/.test(read(`src/${f}`))), []);
});
