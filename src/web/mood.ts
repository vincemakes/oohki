// How a Bot is just now: how it stands then, and the one line that says it.
import { useEffect, useRef, useState } from "react";
import type { AvatarState } from "./avatar.ts";
import type { PageBot, PageTurn } from "../app/api.ts";
import type { Known } from "./live.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

export type Mood = "ready" | "working" | "needsYou" | "noModel" | "away";
export const moodOf = ({ link, model }: Known, { turns, works, model: own }: PageBot): Mood => {
	const states = new Set(turns.slice(-40).map((x) => x.state));
	return link !== "open" ? "away" : states.has("waiting") || works.some((w) => w.asks.length) ? "needsYou" : states.has("working") || works.length ? "working" : !(own ?? model) ? "noModel" : "ready";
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
	return `${ago === 0 ? t.today : ago === 1 ? t.yesterday : d.toLocaleDateString(t.lang, { day: "numeric", month: "long", ...(ago > 300 ? { year: "numeric" } : {}) })} ${clock(d)}`;
}
/** How long something took. */
export const lasted = (ms: number): string => { const m = Math.round(ms / 60_000); return m < 1 ? t.seconds(Math.max(1, Math.round(ms / 1000))) : m < 60 ? t.minutes(m) : t.hours(Math.floor(m / 60), m % 60); };
/** For the end of a row: as short as can be. */
export function brief(at: number): string {
	const d = new Date(at), ago = daysAgo(d);
	return ago === 0 ? clock(d) : ago < 7 ? d.toLocaleDateString(t.lang, { weekday: "short" }) : d.toLocaleDateString(t.lang, { day: "numeric", month: "short" });
}

/** The words of a text with marks, without the marks. */
const bare = (text: string): string => plain(text.slice(0, 400).replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*(#+|[-*>]|\d+\.)\s+/gm, "").replace(/[*_`]{1,3}/g, "").replace(/\s+/g, " ").trim());

export const wants = (turn: PageTurn): string => {
	const card = turn.steps.find((s) => s.card), place = plain(card?.site ?? card?.place ?? "");
	return card ? (t.wants[card.tool] ?? t.wantsElse)(place) : "";
};
/** What there is to say of it in one line. */
export function news({ turns, does, works }: PageBot): string {
	const asking = turns.find((x) => x.state === "waiting"), busy = turns.find((x) => x.state === "working"), last = turns.findLast((x) => x.state !== "queued");
	const stuck = works.find((w) => w.asks.length), under = works.at(-1);
	if (asking) return wants(asking);
	if (stuck) return t.work.wants(stuck.by);
	if (busy) return `${t.on} ${bare(busy.said)}`;
	if (under) return `${t.on} ${plain(under.title)}`;
	return last ? last.reply ? bare(last.reply) : last.work ? bare(last.said) : `${t.you}: ${bare(last.said)}` : does || t.sayHi;
}
