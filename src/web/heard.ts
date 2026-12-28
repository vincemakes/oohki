// What is heard from Oohki, and what is known of its Bots then. For the page, and for the window around it.
import type { LiveEvent, PageBot, PageChat, PageHand, PageStep, PageTeam, PageTurn, PageTurnNow } from "../app/api.ts";
import { isOver } from "../app/told.ts";

/** Everything that comes, until the line breaks. */
export async function* eventsOf(res: Response): AsyncGenerator<LiveEvent> {
	let rest = "";
	const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
	for (let part = await reader.read(); !part.done; part = await reader.read()) {
		const events = (rest + part.value).split("\n\n");
		rest = events.pop()!;
		for (const e of events) if (e.startsWith("data: ")) yield JSON.parse(e.slice(6)) as LiveEvent;
	}
}

/** The whole line. What did not change is the very same as before, so it need not be drawn again. */
export function whole(now: PageTurnNow, had: PageTurn | undefined): PageTurn {
	const known = new Map(now.steps.some((s) => typeof s === "number") ? had?.steps.map((s) => [s.id, s]) : []);
	return { ...now, steps: now.steps.flatMap((s): PageStep[] => { const step = typeof s === "number" ? known.get(s) : s; return step ? [step] : []; }) };
}

/** The same list when nothing in it is another now. */
export function heard(bots: readonly PageBot[], e: LiveEvent): readonly PageBot[] {
	const change = (id: string, to: (bot: PageBot) => Partial<PageBot>): readonly PageBot[] => bots.map((b) => b.id === id ? { ...b, ...to(b) } : b);
	switch (e.type) {
		case "state": return e.bots.map((b) => {
			const had = bots.find((x) => x.id === b.id), from = b.turns[0]?.id;
			// After a break, what had been looked up from before is kept, as long as nothing is missing in between. One that was under way then may be over now.
			const before = had && from !== undefined && had.turns.some((x) => x.id === from) ? had.turns.filter((x) => x.id < from) : [];
			return before.length && before.every(isOver) ? { ...b, turns: [...before, ...b.turns], more: had!.more } : b;
		});
		case "turn": return change(e.bot, ({ turns }) => {
			const at = turns.findIndex((x) => x.id === e.turn.id), turn = whole(e.turn, turns[at]);
			return at >= 0 ? { turns: turns.with(at, turn) } : turn.id > (turns.at(-1)?.id ?? -1) ? { turns: [...turns, turn] } : {};
		});
		case "gone": return bots.map((b) => b.turns.some((x) => x.id === e.id) ? { ...b, turns: b.turns.filter((x) => x.id !== e.id) } : b);
		case "holds": return change(e.bot, () => ({ holds: e.holds }));
		case "works": return change(e.bot, () => ({ works: e.works }));
		case "bot": {
			const [chief, ...others] = bots.some((b) => b.id === e.bot.id) ? change(e.bot.id, () => e.bot) : [...bots, { ...e.bot, holds: { kept: [], open: [], sites: [], times: [] }, turns: [], more: false, works: [] }];
			return [chief!, ...others.sort((a, b) => a.name.localeCompare(b.name))];
		}
		case "left": return bots.filter((b) => b.id !== e.bot);
		case "model": case "sources": case "money": case "room": case "web": case "services": case "skills": case "goals": case "post": case "unpost": case "team": return bots;
	}
}

/** The same of the teams, */
export function gathered(teams: readonly PageTeam[], e: LiveEvent): readonly PageTeam[] {
	if (e.type === "team") return teams.some((x) => x.id === e.team.id) ? teams.map((x) => x.id === e.team.id ? { ...x, ...e.team } : x) : [...teams, { ...e.team, chat: { posts: [], more: false } }];
	// With its chief a team is gone.
	const now = (e.type === "state" ? e.teams : teams).filter((x) => e.type !== "left" || x.id !== e.bot).map((x) => { const chat = posted(x, teams.find((y) => y.id === x.id)?.chat, e); return chat === x.chat ? x : { ...x, chat }; });
	return e.type !== "state" && now.length === teams.length && now.every((x, i) => x === teams[i]) ? teams : now;
}
/** and of what is said in one. */
function posted({ id: team, chat }: PageTeam, had: PageChat | undefined, e: LiveEvent): PageChat {
	const { posts } = chat;
	if ("team" in e && e.team !== team) return chat;
	switch (e.type) {
		case "state": {
			const from = posts[0]?.id, before = had && from !== undefined && had.posts.some((p) => p.id === from) ? had.posts.filter((p) => p.id < from) : [];
			return before.length ? { posts: [...before, ...posts], more: had!.more } : chat;
		}
		case "post": { const at = posts.findIndex((p) => p.id === e.post.id); return at >= 0 ? { ...chat, posts: posts.with(at, e.post) } : e.post.id > (posts.at(-1)?.id ?? 0) ? { ...chat, posts: [...posts, e.post] } : chat; }
		case "unpost": return { ...chat, posts: posts.filter((p) => p.id !== e.id) };
		case "bot": {
			if (e.bot.team !== team) return chat;
			const { id, name, colour } = e.bot, as = <H extends PageHand>(h: H): H => h.bot === id ? { ...h, name, colour } : h;
			return { ...chat, posts: posts.map((p) => p.kind === "said" ? { ...p, to: p.to.map(as) } : p.kind === "ended" ? p : "task" in p ? { ...p, by: as(p.by), task: as(p.task) } : { ...p, by: as(p.by) }) };
		}
		default: return chat;
	}
}
