// What the tests of handing work over have in common: a stand-in for Claude Code or Codex, and a person with a repository.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { claudeCode } from "../../src/harness/claude.ts";
import { claudeBot } from "../../src/harness/claude-bot.ts";
import { codex } from "../../src/harness/codex.ts";
import { codexBot } from "../../src/harness/codex-bot.ts";
import type { Ask, End, Ground, Harness, Heard, Job, Run } from "../../src/harness/harness.ts";
import type { Runner } from "../../src/harness/talk.ts";
import { cleanEnv } from "../../scripts/check-names.ts";
import { newHome } from "../bot/scripted.ts";

export interface Call { readonly args: string[]; readonly cwd: string; readonly env: Record<string, string>; readonly pid: number; readonly role?: string }
export interface Stand { readonly home: string; readonly harness: Harness; readonly calls: () => Call[]; readonly at: (name: string) => string; readonly text: (name: string) => string }
export type By = "claude" | "codex";
/** Its HOME says how it behaves and holds what it was given. */
export function stand({ home = fs.realpathSync(newHome()), env = {}, by = "claude" }: { home?: string; env?: Record<string, string>; by?: By } = {}): Stand {
	const bin = path.join(home, "bin"), program = path.join(bin, by), at = (name: string) => path.join(home, name);
	fs.mkdirSync(bin, { recursive: true });
	fs.writeFileSync(program, `#!/bin/sh\nexec "${process.execPath}" "${path.join(import.meta.dirname, `${by}.ts`)}" "$@"\n`, { mode: 0o755 });
	const text = (name: string): string => fs.existsSync(at(name)) ? fs.readFileSync(at(name), "utf8") : "";
	return { home, at, text, harness: { claude: claudeCode, codex }[by]({ env: { ...process.env, ...env, HOME: home, PATH: `${bin}:${process.env["PATH"]}` } }), calls: () => text("calls.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Call) };
}
/** The same for a Bot that runs on it: see talk.ts and codex-talk.ts. */
export function talker(home = fs.realpathSync(newHome()), by: By = "claude", firstWait?: number): Omit<Stand, "harness"> & { readonly runner: Runner; readonly all: (name: string) => any[] } {
	const bin = path.join(home, "bin"), program = path.join(bin, by), at = (name: string) => path.join(home, name), text = (name: string): string => fs.existsSync(at(name)) ? fs.readFileSync(at(name), "utf8") : "", all = (name: string) => text(name).split("\n").filter(Boolean).map((l) => JSON.parse(l) as never);
	fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(program, `#!/bin/sh\nexec "${process.execPath}" "${path.join(import.meta.dirname, { claude: "talk.ts", codex: "codex-talk.ts" }[by])}" "$@"\n`, { mode: 0o755 });
	return { home, at, text, all, calls: () => all("calls.jsonl"), runner: { claude: claudeBot, codex: codexBot }[by]({ ...(firstWait === undefined ? {} : { firstWait }), env: { ...process.env, HOME: home, PATH: `${bin}:${process.env["PATH"]}` } }) };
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

/** Gives it one piece of work and listens. `yes`: what the person says to what it asks. */
export function begin(s: Stand, task: string, { ground = "copy", yes, ...more }: { ground?: Ground; yes?: (ask: Ask) => boolean } & Partial<Job> = {}): { run: Run; heard: Heard[]; end: Promise<End>; folder: string; asks: () => Ask[] } {
	const folder = more.folder ?? fs.realpathSync(newHome()), heard: Heard[] = []; let done = (_: End): void => {}; const end = new Promise<End>((r) => { done = r; });
	const run: Run = s.harness.start({ task, folder, ground, shut: [], fixed: [], open: [], env: {}, ...more }, (h) => { heard.push(h); if (h.type === "asks" && yes) queueMicrotask(() => run.answer(h.ask.id, yes(h.ask))); if (h.type === "end") done(h.end); });
	return { run, heard, end, folder, asks: () => heard.flatMap((h) => h.type === "asks" ? [h.ask] : []) };
}
