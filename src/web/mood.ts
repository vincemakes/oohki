// How a Bot is just now: how it stands then, and the one line that says it.
import { useEffect, useRef, useState } from "react";
import type { AvatarState } from "./avatar.ts";
import type { PageBot, PageGoal } from "../app/api.ts";
import type { Known } from "./live.ts";
import { plain } from "./plain.ts";
import { bare, called, doing, over, wants } from "./said.ts";
import { t } from "./texts.ts";

export type Mood = "ready" | "working" | "needsYou" | "noModel" | "away";
/** A goal that rests is the turn of the person, and who leads it says so, until they have turned to something else. */
export const moodOf = ({ link, model, goals }: Pick<Known, "link" | "model" | "goals">, { id, turns, works, model: own }: PageBot): Mood => {
	const states = new Set(turns.slice(-40).map((x) => x.state));
	return link !== "open" ? "away" : states.has("waiting") || works.some((w) => w.asks.length) || goals.some((g) => g.chief === id && g.rests && !g.aside) ? "needsYou" : states.has("working") || works.length ? "working" : !(own ?? model) ? "noModel" : "ready";
};
export const FACE: Readonly<Record<Mood, AvatarState>> = { ready: "idle", working: "working", needsYou: "ask", noModel: "idle", away: "sleep" };

/** Pleased for a moment whenever something was finished. */
export function useFace(mood: Mood): AvatarState {
	const [pleased, setPleased] = useState(false), last = useRef(mood);
	useEffect(() => {
		const finished = last.current === "working" && mood === "ready";
		last.current = mood;
		setPleased(finished);
		if (!finished) return;
		const end = setTimeout(() => setPleased(false), 2000);
		return () => clearTimeout(end);
	}, [mood]);
	return pleased ? "done" : FACE[mood];
}

const DAY = 86_400_000;
const clock = (d: Date): string => d.toLocaleTimeString(t.lang, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const daysAgo = (d: Date): number => { const day = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); return Math.round((day(new Date()) - day(d)) / DAY); };

/** For a heading in the conversation. */
export function when(at: number): string {
	const d = new Date(at), ago = daysAgo(d);
	return `${ago === 0 ? t.today : ago === 1 ? t.yesterday : ago === -1 ? t.tomorrow : d.toLocaleDateString(t.lang, { day: "numeric", month: "long", ...(ago > 300 ? { year: "numeric" } : {}) })} ${clock(d)}`;
}
/** "today", or the date, for a day as it is written down: "2026-12-24". */
export function dayOf(written: string): string {
	const [y, m, d] = written.split("-").map(Number) as [number, number, number], day = new Date(y, m - 1, d), ago = daysAgo(day);
	return ago === 0 ? t.today.toLowerCase() : ago === 1 ? t.yesterday.toLowerCase() : t.onDay(day.toLocaleDateString(t.lang, { day: "numeric", month: "long", ...(ago > 300 ? { year: "numeric" } : {}) }));
}
/** How long something took. */
export const lasted = (ms: number): string => { const m = Math.round(ms / 60_000); return m < 1 ? t.seconds(Math.max(1, Math.round(ms / 1000))) : m < 60 ? t.minutes(m) : t.hours(Math.floor(m / 60), m % 60); };
/** For the end of a row: as short as can be. */
export function brief(at: number): string {
	const d = new Date(at), ago = daysAgo(d);
	return ago === 0 ? clock(d) : ago < 7 ? d.toLocaleDateString(t.lang, { weekday: "short" }) : d.toLocaleDateString(t.lang, { day: "numeric", month: "short" });
}

/** How it is just now, with what it is at while it is at something. */
export function justNow(mood: Mood, { turns, works }: PageBot): string {
	const asking = turns.find((x) => x.state === "waiting"), busy = turns.find((x) => x.state === "working"), stuck = works.find((w) => w.asks.length), under = works.at(-1);
	if (mood === "needsYou") return asking ? wants(asking) : stuck ? t.work.wants(stuck.by) : t[mood];
	if (mood === "working") return busy ? doing(busy) : under ? `${under.by}: ${t.work.doing[under.doing.kind](under.doing.kind === "run" ? called(plain(under.doing.what)) : plain(under.doing.what))}` : t[mood];
	return t[mood];
}

/** So many things the person is asked by this Bot, and nobody waits for the answer. */
export const asked = (goals: readonly PageGoal[], bot: PageBot): number => goals.reduce((n, g) => n + (g.chief === bot.id && !g.aside ? g.questions.length : 0), 0);

/** What there is to say of it in one line. `questions`: so many are open. */
export function news({ turns, does, works }: PageBot, questions = 0): string {
	const asking = turns.find((x) => x.state === "waiting"), busy = turns.find((x) => x.state === "working"), last = turns.findLast((x) => x.state !== "queued");
	const stuck = works.find((w) => w.asks.length), under = works.at(-1);
	if (asking) return wants(asking);
	if (stuck) return t.work.wants(stuck.by);
	if (questions) return t.goal.questions(questions);
	if (busy) return `${t.on} ${bare(busy.said)}`;
	if (under) return `${t.on} ${plain(under.title)}`;
	return last ? last.receipt ? over(last) : last.reply ? bare(last.reply) : last.work || last.news !== undefined ? bare(last.said) : `${t.you}: ${bare(last.said)}` : does || t.sayHi;
}
