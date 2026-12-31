// A chief, some Bots and a model that does what a line tells it to: what the tests of working together begin with.
import type { Bot, BotsOptions, BotTool, Goal, Problem, Turn } from "../../src/bot/index.ts";
import { newHome, set, until, type Asked, type Call, type Script, type Set } from "./scripted.ts";

export const CHIEF: Bot = { id: "chief", name: "Oohki", role: "You help." }, BUILDER: Bot = { id: "builder", name: "Builder", role: "You build." }, WRITER: Bot = { id: "writer", name: "Writer", role: "You write." };
export type Crew = Set & { readonly say: (bot: string, text: string) => Promise<Turn>; readonly turns: (bot: string) => string[]; readonly goal: (id?: number) => Goal; readonly yes: (bot?: string, yes?: boolean) => Promise<void> };
/** `do: [...]` in a line is done call by call, then `say: ...` is the answer. A report is answered by what `next` says to it. */
export const plan = (calls: readonly Call[], says = "ok"): string => `do: ${JSON.stringify(calls)}\nsay: ${says}`;
export const give = (to: string, task: string, more: object = {}): Call => ({ tool: "give_task", input: { to, title: task.slice(0, 20), task, ...more } });
/** A step that lasts until it is stopped. */
export const WAIT: Call = { tool: "wait", input: {} };
const wait: BotTool = { tool: { name: "wait", description: "", parameters: { type: "object", properties: {} }, execute: (_, { signal }) => new Promise((r) => { signal?.addEventListener("abort", () => r({ content: "stopped", isError: true }), { once: true }); }) }, asks: () => false };
export const GOAL = { title: "Games", what: "A site with small games.", done_when: ["There is a page", "Somebody played it"], team: [{ name: "Builder" }, { name: "Writer" }] };
export const begin = (more: object = {}): Call => ({ tool: "begin_goal", input: { ...GOAL, ...more } });

/** `how`: as another service says it. */
const REFUSED = (how: object = {}): Error => Object.assign(new Error("not with sk-secret"), { code: "quota", retryable: false }, how);

export function crew({ slow, next = () => "seen", bots: with_ = [CHIEF, BUILDER, WRITER], alone = false, down = false, awaits, asks, halt, works, note, named, found, tools = () => [], ...options }: { /** What the model waits for before it says anything. */ readonly slow?: (asked: Asked) => Promise<unknown> | undefined; readonly alone?: boolean; /** What the service has refused once it refuses again, and how. */ readonly down?: boolean | object; readonly next?: (line: string, step: number) => string | Call | Promise<string | Call>; readonly bots?: readonly Bot[]; readonly awaits?: (line: number) => boolean; readonly asks?: (line: number) => boolean; readonly halt?: (line: number) => void; readonly works?: NonNullable<NonNullable<BotsOptions["team"]>["works"]>; readonly note?: () => string | undefined; readonly named?: (chief: string) => string; readonly found?: (who: { readonly team: string; readonly name: string }) => Bot; readonly clock?: { now: number }; readonly trouble?: (bot: string) => Problem | undefined } & Partial<BotsOptions> = {}): Crew {
	const script: Script = ({ line, step }) => {
		if (/^\(From Oohki, not from the person\.\) (What the others|\n(The person lets|Nothing goes on|Goal \d+,))/.test(line.replace("person.)\n", "person.) \n"))) return next(line, step);
		if (down && line.includes("the connection broke")) throw REFUSED(down === true ? {} : down);
		const calls = JSON.parse(/^do: (\[.*\])$/m.exec(line)?.[1] ?? "[]") as Call[];
		// The service says no, for good.
		if (calls[step]?.tool === "refuse") throw REFUSED(calls[step].input);
		return calls[step] ?? /^say: (.*)$/m.exec(line)?.[1] ?? `did: ${line.split("\n\n")[1] ?? line}`;
	};
	const home = options.home ?? newHome(), s = set(slow ? async (asked) => { await slow(asked); return script(asked); } : script, {
		...options, home, tools: (b) => [wait, ...tools(b)],
		...(alone ? {} : { team: { chief: "chief", does: (id) => ({ builder: "builds", writer: "writes" })[id] ?? "", hire: ({ name, does }, chief) => { const id = name.toLowerCase(); return s.bots.create({ id: s.bots.isFree(id) ? id : `${id}-of-${chief}`, name, role: does, team: chief }); }, ...(awaits ? { awaits } : {}), ...(asks ? { asks } : {}), ...(halt ? { halt } : {}), ...(works ? { works } : {}), ...(note ? { note } : {}), ...(named ? { named } : {}), ...(found ? { found } : {}) } }),
	});
	// The one that every other test begins with.
	if (s.bots.list().some((b) => b.id === "nest")) s.bots.dismiss("nest");
	for (const b of with_) if (!s.bots.list().some((x) => x.id === b.id)) s.bots.create(b);
	return {
		...s, say: async (bot, text) => { const id = s.bots.say(bot, text); await s.bots.quiet(); return s.bots.turn(id)!; }, turns: (bot) => s.bots.turns(bot).map((t) => `${t.news ?? "person"}: ${t.reply || t.state}`), goal: (id = 1) => s.bots.team!.goal(id)!,
		yes: async (bot = "chief", yes = true) => { const card = await until(() => s.bots.turns(bot).flatMap((t) => t.steps).find((x) => x.card)?.card); await s.bots.answer(bot, card, yes); },
	};
}
