// A Bot, a person with a home folder, and Claude Code or Codex: what the tests of handing work over begin with.
import fs from "node:fs";
import path from "node:path";
import type { Bots, Turn } from "../../src/bot/index.ts";
import type { Harness } from "../../src/harness/harness.ts";
import { Works } from "../../src/harness/works.ts";
import { newHome, set, until } from "../bot/scripted.ts";
import { stand, todo, type By, type Stand } from "./stand.ts";

export interface Desk { readonly root: string; readonly home: string; readonly person: string; readonly bots: Bots; readonly works: Works; readonly stand: Stand; readonly open: (folder: string) => void; readonly say: (text: string) => Promise<Turn>; readonly cards: () => number; readonly start: () => void; readonly close: () => Promise<void> }
/** What a Bot is told to do so that it hands this over. */
export const give = (more: object, ...steps: object[]): string => `give ${JSON.stringify({ to: "claude", title: "job", task: todo(...steps), ...more })}`;
/** `yes`: what the person says to every card of the Bot's. */
export function desk({ home: root = newHome(), yes, env = {}, by = "claude", harness = (h) => h, web = () => false, wanted = () => true }: { web?: () => boolean; wanted?: (line: number, folder: string) => boolean; home?: string; yes?: boolean; by?: By; env?: Record<string, string>; harness?: (h: Harness) => Harness } = {}): Desk {
	const at = (name: string): string => { fs.mkdirSync(path.join(root, name), { recursive: true }); return fs.realpathSync(path.join(root, name)); }, person = at("person"), home = at("oohki"), s = stand({ home: at(by), env, by }); let works: Works, seen = new Set<string>();
	const { bots } = set(({ line, step }) => line.startsWith("give ") && !step ? { tool: "hand_over", input: JSON.parse(line.slice(5)) as Record<string, unknown> } : `I heard: ${line.slice(0, 200)}`, { home, person, now: Date.now, tools: (b) => [works.tool(b.id)] });
	works = new Works({ home, harnesses: [harness(s.harness)], reach: (bot, folder) => bots.reaches(bot, folder), agreed: (session, call) => bots.agreed(session, call), tell: (bot, news, text, of) => bots.tell(bot, news, text, of), lineOf: (bot) => bots.lineOf(bot), web, wanted });
	if (yes !== undefined) bots.watch((line) => { const card = bots.turn(line)?.steps.find((x) => x.card && !seen.has(x.card))?.card; if (card) { seen.add(card); void bots.answer("nest", card, yes); } });
	return { root, home, person, bots, works, stand: s, open: (folder) => { const file = path.join(home, "bots/nest/opened.json"); fs.writeFileSync(file, JSON.stringify([...fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as string[] : [], folder])); }, say: async (text) => { const id = bots.say("nest", text); return until(() => { const t = bots.turn(id)!; return t.state === "done" ? t : undefined; }); }, cards: () => seen.size, start: () => { bots.start(); works.start(); }, close: async () => { await works.close(); await bots.close(); } };
}
/** The work, when it has ended and the Bot has been told and has answered. After a restart the guard of the program before comes first: more than
 *  three seconds, and more on a slow machine. */
export const ended = (d: Desk, id = 1) => until(() => { const w = d.works.get(id); return w && w.state !== "running" && d.bots.turns("nest").some((t) => t.news === `work ${id}` && t.state === "done") ? w : undefined; }, 12_000);
/** The stand-in has done a step and has noted it. Cut off between the two, it would do the step again. */
export const noted = (d: Desk) => until(() => fs.readdirSync(d.stand.home).some((f) => /^session-.*\.json$/.test(f) && /"done":[1-9]/.test(d.stand.text(f))), 20_000);

/** The first of what is under way. */
export const running = (d: Desk) => until(() => d.works.of("nest")[0]);
