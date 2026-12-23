// What the tests of handing work over have in common: a stand-in for Claude Code, and a person with a repository.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { claudeCode } from "../../src/harness/claude.ts";
import type { Harness } from "../../src/harness/harness.ts";
import { cleanEnv } from "../../scripts/check-names.ts";
import { newHome } from "../bot/scripted.ts";

export interface Call { readonly args: string[]; readonly cwd: string; readonly env: Record<string, string>; readonly pid: number }
export interface Stand { readonly home: string; readonly harness: Harness; readonly calls: () => Call[]; readonly at: (name: string) => string; readonly text: (name: string) => string }
/** Its HOME says how it behaves and holds what it was given. */
export function stand({ home = fs.realpathSync(newHome()), env = {} as Record<string, string> } = {}): Stand {
	const bin = path.join(home, "bin"), program = path.join(bin, "claude"), at = (name: string) => path.join(home, name);
	fs.mkdirSync(bin, { recursive: true });
	fs.writeFileSync(program, `#!/bin/sh\nexec "${process.execPath}" "${path.join(import.meta.dirname, "claude.ts")}" "$@"\n`, { mode: 0o755 });
	const text = (name: string): string => fs.existsSync(at(name)) ? fs.readFileSync(at(name), "utf8") : "";
	return { home, at, text, harness: claudeCode({ env: { ...process.env, ...env, HOME: home, PATH: `${bin}:${process.env["PATH"]}` } }), calls: () => text("calls.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Call) };
}
/** A task the stand-in understands. */
export const todo = (...steps: object[]): string => `Please.\ndo: ${JSON.stringify(steps)}`;

export const git = (cwd: string, ...args: string[]): string => execFileSync("git", ["-c", "user.name=P", "-c", "user.email=p@example.com", ...args], { cwd, env: cleanEnv(), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
export function repository(dir: string, files: Record<string, string> = { "a.txt": "one\n" }): string {
	fs.mkdirSync(dir, { recursive: true }); git(dir, "init", "-qb", "main");
	for (const [f, content] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), content); }
	git(dir, "add", "-A"); git(dir, "commit", "-qm", "first");
	return fs.realpathSync(dir);
}
