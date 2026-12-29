// What the tests of another program in the middle of a goal have in common: both stand-ins, a goal, and a Bot at its task.
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "../bot/scripted.ts";
import { talker } from "../harness/stand.ts";
import { app, connected, lastSaid, type App, type Page } from "./page.ts";

export const CLAUDE = { source: "claude", model: "default" }, CODEX = { source: "codex", model: "default" };
export const GOAL = { title: "Games", what: "A site with small games.", done_when: ["There is a page"], team: [{ name: "Builder", does: "builds" }, { name: "Writer", does: "writes" }] };
export const begin = { ours: "begin_goal", input: GOAL }, give = (to: string, title: string, task: string) => ({ ours: "give_task", input: { to, title, task } });
export const programs = () => { const c = talker(), x = talker(undefined, "codex"); return { c, x, runners: [c.runner, x.runner] }; };
export const go = (f: string): void => fs.writeFileSync(f, ""), files = (...names: string[]): string[] => { const dir = fs.realpathSync(newHome()); return names.map((n) => path.join(dir, n)); };
export const cardOf = (p: Page, id: number) => until(() => p.turns.get(id)?.steps.find((s) => s.card && s.state === "waiting"));
export const say = async (a: App, text: string, bot?: string) => (await a.ask("say", { text, ...(bot ? { bot } : {}) })).id;
export const tasks = (a: App) => a.oohki.bots.team!.goal(1) && [1, 2, 3].flatMap((id) => { const t = a.oohki.bots.team!.task(id); return t ? [[t.title, t.state, t.says]] : []; });
export const lineOf = (a: App, bot: string) => a.oohki.bots.turns(bot).at(-1)!;

/** The chief on the model of all, Builder where the test puts it. What the model says for Builder is what it was told. */
export async function builder(task: string) {
	const all = programs(), heard: { role: string; content: unknown }[][] = [], reports: string[] = [];
	const a = await connected((m) => {
		const said = lastSaid(m), n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length;
		if (/You are Builder\./.test(String(m[0]!.content))) { heard.push(m); return "Done on the model."; }
		if (/What the others say below/.test(said)) { reports.push(said); return "Seen."; }
		return said === "Go." ? [{ tool: "begin_goal", input: { ...GOAL, team: GOAL.team.slice(0, 1) } }, { tool: "give_task", input: { to: "Builder", title: "Page", task } }][n] ?? "Given." : "ok";
	}, { runners: all.runners }), p = await a.page();
	await a.ask("models", {}); await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" });
	return { ...all, ...a, p, heard, reports, on: (runs: object) => a.ask("connect", { bot: "builder", ...runs } as never), begin: async () => { const id = await say(a, "Go."); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); return until(() => a.oohki.bots.turns("builder").at(-1)); } };
}

/** Oohki goes down, and comes up again. */
export const again = async (b: Awaited<ReturnType<typeof builder>>) => { await b.oohki.close(); await b.served.close(); const a = await app({ home: b.home, keys: b.keys, runners: b.runners }); return { a, p: await a.page(), end: async () => { await a.close(); b.service.close(); } }; };
