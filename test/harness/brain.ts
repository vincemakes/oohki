// A Bot on the stand-in of Claude Code or Codex, and a person who answers its cards.
import fs from "node:fs";
import path from "node:path";
import type { Bots, BotsOptions, Step, TeamOptions, Turn } from "../../src/bot/index.ts";
import { newHome, set } from "../bot/scripted.ts";
import { talker, type By } from "./stand.ts";

export interface Brain { readonly bots: Bots; readonly home: string; readonly person: string; readonly stand: ReturnType<typeof talker>; /** The cards there were. */ readonly asked: Step[]; readonly say: (text: string) => Promise<Turn>; readonly close: () => Promise<void> }
export function brain({ root = newHome(), yes, model = "default", by = "claude", effort, skills, team, web, tools, heardMs, firstWait, now = Date.now }: { heardMs?: number; firstWait?: number; tools?: BotsOptions["tools"]; by?: By; effort?: string; skills?: () => { name: string; text: string }[]; web?: () => boolean; now?: () => number; team?: Omit<TeamOptions, "hire">; root?: string; yes?: (card: Step) => boolean; model?: string } = {}): Brain {
	const at = (name: string): string => { fs.mkdirSync(path.join(root, name), { recursive: true }); return fs.realpathSync(path.join(root, name)); }, person = at("person"), home = at("person/.oohki"), stand = talker(at(by), by, firstWait), asked: Step[] = [];
	const { bots }: { bots: Bots } = set(() => "never asked", { home, person, now, ...(heardMs === undefined ? {} : { heardMs }), ...(web ? { web } : {}), ...(tools ? { tools } : {}), ...(team ? { team: { ...team, hire: ({ name, does }) => bots.create({ id: name.toLowerCase(), name, role: does }) } } : {}), connect: (bot, stretch) => ({ model, windowTokens: 1, ...stand.runner.talk(stretch, bots.placeOf(bot.id), model, effort, skills) }) });
	if (yes) bots.watch((line) => { const s = bots.turn(line)?.steps.find((x) => x.card && !asked.some((a) => a.card === x.card)); if (s) { asked.push(s); void bots.answer(bots.botOf(line)!, s.card!, yes(s)); } });
	return { bots, home, person, stand, asked, say: async (text) => { const id = bots.say("nest", text); await bots.quiet(); return bots.turn(id)!; }, close: () => bots.close() };
}

/** A line that the stand-in understands, */
export const line = (...steps: object[]): string => `Please.\ndo: ${JSON.stringify(steps)}`;
/** and what came of it. */
export const short = (steps: readonly Step[]): string[] => steps.map((s) => `${s.tool} ${s.state}`);
