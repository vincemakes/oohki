// The page's side of the server: what it knows, and what it asks for.
import type { Answers, LiveEvent, PageBot, PageChat, PageGoal, PageModel, PageMoney, PagePhones, PageRoom, PageService, PageSkills, PageProvider, PageSource, PageTeam, Refusal, Requests } from "../app/api.ts";
import { eventsOf, gathered, heard } from "./heard.ts";

export interface Known {
	/** `closed`: this page has no token, or not the right one. */
	readonly link: "opening" | "open" | "lost" | "closed";
	/** The oldest first. */
	readonly teams: readonly PageTeam[];
	/** Of all teams, and the chief of the oldest first. */
	readonly bots: readonly PageBot[];
	readonly goals: readonly PageGoal[];
	readonly model: PageModel | null;
	readonly money: PageMoney;
	readonly room: PageRoom;
	/** The whole web is open to all Bots. */
	readonly web: boolean;
	readonly services: readonly PageService[];
	readonly skills: PageSkills;
	readonly sources: readonly PageSource[];
	readonly providers: readonly PageProvider[];
	readonly phones: PagePhones;
	readonly keysLast: boolean;
	readonly canReveal: boolean;
}

/** One team, and nothing of the others. Its chief is the first of its Bots. */
export interface OfTeam extends Known { readonly team: PageTeam; readonly chat: PageChat; /** Where its chat is. */ readonly place: string }
const views = new Map<string, OfTeam>();
/** The lists are the very same as the last time when nothing in them is another now. */
export function inTeam(known: Known, id: string): OfTeam {
	const had = views.get(id), same = <T,>(now: readonly T[], was: readonly T[] = []): readonly T[] => now.length === was.length && now.every((x, i) => x === was[i]) ? was : now;
	const team = known.teams.find((x) => x.id === id)!, its = known.bots.filter((b) => b.team === id);
	const view = { ...known, team, chat: team.chat, place: team === known.teams[0] ? CHAT : `${CHAT}-${id}`, bots: same([...its.filter((b) => b.id === id), ...its.filter((b) => b.id !== id)], had?.bots), goals: same(known.goals.filter((g) => g.chief === id), had?.goals) };
	views.set(id, view);
	return view;
}

const KEPT = "oohki-token";
/** What stood behind the # and is not tried yet. Any page can link here with anything there, so it replaces nothing untried. */
let offered = "";
/** The place of the first team's chat, and of all teams at once. No Bot can have such an id. */
const CHAT = "_chat";
export const ALL = "_teams";
/** Whose conversation is on the screen, and which of its lines was looked for. */
export interface Place { readonly bot: string; readonly line?: number }
let asked: Place = { bot: "" };
const movers = new Set<(to: Place) => void>();
/** The address may say where to go, behind the token or without one: #/bot or #/bot/line. */
const takeOffer = (): void => {
	if (!location.hash) return;
	const [, given, bot, line] = /^#([\w-]{43})?(?:\/([\w-]+)(?:\/(\d+))?)?$/.exec(location.hash) ?? [];
	if (given) offered = given;
	if (bot) { asked = line === undefined ? { bot } : { bot, line: Number(line) }; for (const m of movers) m(asked); }
	// Taken out of the address at once: addresses get copied and shown.
	history.replaceState(null, "", bot ? `#/${bot}` : location.pathname);
};
/** Where the address led when the page was opened. */
export const start = (): Place => asked;
export const moved = (m: (to: Place) => void): (() => void) => { movers.add(m); return () => { movers.delete(m); }; };
/** `bot`: undefined for the chief, whose address is the plain one. */
export const stand = (bot: string | undefined): void => history.replaceState(null, "", bot === undefined ? location.pathname : `#/${bot}`);
takeOffer();
// Pasting the address into a page that is already open does not load it again.
addEventListener("hashchange", takeOffer);

/** The token the server has shown to know too. Only such a server is sent it: while Oohki is not running, anyone may answer here. */
let token = "";
const headers = (): Record<string, string> => ({ authorization: `Bearer ${token}` });

async function isKnown(candidate: string): Promise<boolean> {
	const nonce = crypto.randomUUID(), bytes = (s: string) => new TextEncoder().encode(s);
	const res = await fetch(`/api/prove?nonce=${nonce}`), { proof } = await res.json().catch(() => ({})) as { proof?: string };
	const key = await crypto.subtle.importKey("raw", bytes(candidate), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
	return crypto.subtle.verify("HMAC", key, new Uint8Array((String(proof).match(/../g) ?? []).map((b) => Number.parseInt(b, 16))), bytes(nonce));
}

async function findToken(): Promise<string> {
	const kept = localStorage.getItem(KEPT) ?? "", asked = offered;
	if (asked && await isKnown(asked)) { localStorage.setItem(KEPT, asked); offered = ""; return asked; }
	if (offered === asked) offered = "";
	return kept && await isKnown(kept) ? kept : "";
}

let known: Known = { link: "opening", teams: [], bots: [], goals: [], model: null, money: { today: 0, month: 0, limits: { day: null, month: null }, guessed: [] }, room: { memory: 0, disk: 0, cores: 0, limits: { memory: null, disk: null, cores: null } }, web: false, services: [], skills: { there: [], broken: [] }, sources: [], providers: [], phones: { on: false, phones: [] }, keysLast: true, canReveal: false };
const watchers = new Set<() => void>();
const tell = (): void => { for (const w of watchers) w(); };
const now = (change: Partial<Known>): void => { known = { ...known, ...change }; tell(); };
let due = false;
/** What comes by itself is drawn once for a picture of the screen, however many Bots are at work. A page nobody sees has no pictures. */
function soon(change: Partial<Known>): void {
	known = { ...known, ...change };
	if (due) return;
	due = true;
	const go = (): void => { if (!due) return; due = false; cancelAnimationFrame(frame); clearTimeout(late); tell(); }, frame = requestAnimationFrame(go), late = setTimeout(go, 250);
}
export const look = (): Known => known;
export const watch = (w: () => void): (() => void) => { watchers.add(w); return () => { watchers.delete(w); }; };

export class RefusedError extends Error {
	readonly code: string;
	constructor({ code, message }: Refusal["error"]) { super(message); this.code = code; }
}

/** A picture or a video, by the name it is kept under: where this page has it now. */
export async function fetched(name: string): Promise<string> {
	const res = await fetch(`/api/picture/${name}`, { headers: headers() });
	if (!res.ok) throw new Error(res.statusText);
	return URL.createObjectURL(await res.blob());
}
export async function ask<K extends keyof Requests>(what: K, body: Requests[K]): Promise<Answers[K]> {
	if (known.link !== "open") throw new Error("not connected");
	const res = await fetch(`/api/${what}`, { method: "POST", headers: { ...headers(), "content-type": "application/json" }, body: JSON.stringify(body) });
	const answer = await res.json() as Answers[K] | Refusal;
	if (!res.ok) throw new RefusedError((answer as Refusal).error);
	return answer as Answers[K];
}

const botOf = (id: string): PageBot | undefined => known.bots.find((b) => b.id === id);

/** `before`: called when the earlier lines are here and not yet shown. */
export async function older(bot: string, before: () => void = () => {}): Promise<void> {
	const first = botOf(bot)?.turns[0];
	if (!first) return;
	const { turns, more } = await ask("older", { bot, before: first.id });
	// Whatever came meanwhile stays: these are all from before the first line of now.
	if (botOf(bot)?.turns[0]?.id !== first.id) return;
	before();
	now({ bots: known.bots.map((b) => b.id === bot ? { ...b, turns: [...turns, ...b.turns], more } : b) });
}

/** The same of a team's chat. */
export async function olderPosts(team: string, before: () => void): Promise<void> {
	const chatNow = (): PageChat | undefined => known.teams.find((x) => x.id === team)?.chat, first = chatNow()?.posts[0];
	if (!first) return;
	const { posts, more } = await ask("posts", { team, before: first.id });
	if (chatNow()?.posts[0]?.id !== first.id) return;
	before();
	now({ teams: known.teams.map((x) => x.id === team ? { ...x, chat: { posts: [...posts, ...x.chat.posts], more } } : x) });
}

/** Load as far back as this line. */
export async function reach(bot: string, line: number): Promise<void> {
	for (let b = botOf(bot); b?.more && line < (b.turns[0]?.id ?? 0); b = botOf(bot)) await older(bot);
}

function hear(e: LiveEvent): void {
	const bots = heard(known.bots, e), teams = gathered(known.teams, e);
	if (e.type !== "state") { soon(teams !== known.teams ? { bots, teams } : e.type === "model" ? { model: e.model } : e.type === "providers" ? { providers: e.providers } : e.type === "money" ? { money: e.money } : e.type === "room" ? { room: e.room } : e.type === "web" ? { web: e.web } : e.type === "services" ? { services: e.services } : e.type === "skills" ? { skills: e.skills } : e.type === "phones" ? { phones: e.phones } : e.type === "goals" ? { goals: e.goals } : { bots }); return; }
	const { type: _, ...rest } = e;
	now({ ...rest, link: "open", bots, teams });
}

/** Listens for as long as the page is open, and comes back after every break. */
export async function listen(): Promise<never> {
	for (;;) {
		try {
			token = await findToken();
			if (!token) now({ link: "closed" });
			const res = token ? await fetch("/api/live", { headers: headers() }) : undefined;
			if (res?.ok) for await (const e of eventsOf(res)) hear(e);
		} catch { /* not running: asked again below */ }
		if (known.link !== "closed") now({ link: "lost" });
		await new Promise((r) => setTimeout(r, 1000));
	}
}
