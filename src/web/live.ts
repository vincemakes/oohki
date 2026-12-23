// The page's side of the server: what it knows, and what it asks for.
import type { Answers, LiveEvent, PageBot, PageModel, PageSource, Refusal, Requests } from "../app/api.ts";

export interface Known {
	/** `closed`: this page has no token, or not the right one. */
	readonly link: "opening" | "open" | "lost" | "closed";
	/** The chief first. */
	readonly bots: readonly PageBot[];
	readonly model: PageModel | null;
	readonly sources: readonly PageSource[];
	readonly keysLast: boolean;
	readonly canReveal: boolean;
}

const KEPT = "oohki-token";
/** What stood behind the # and is not tried yet. Any page can link here with anything there, so it replaces nothing untried. */
let offered = "";
const takeOffer = (): void => {
	if (!location.hash) return;
	if (/^#[\w-]{43}$/.test(location.hash)) offered = location.hash.slice(1);
	// Taken out of the address at once: addresses get copied and shown.
	history.replaceState(null, "", location.pathname);
};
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

let known: Known = { link: "opening", bots: [], model: null, sources: [], keysLast: true, canReveal: false };
const watchers = new Set<() => void>();
const now = (change: Partial<Known>): void => { known = { ...known, ...change }; for (const w of watchers) w(); };
export const look = (): Known => known;
export const watch = (w: () => void): (() => void) => { watchers.add(w); return () => { watchers.delete(w); }; };

export class RefusedError extends Error {
	readonly code: string;
	constructor({ code, message }: Refusal["error"]) { super(message); this.code = code; }
}

export async function ask<K extends keyof Requests>(what: K, body: Requests[K]): Promise<Answers[K]> {
	if (known.link !== "open") throw new Error("not connected");
	const res = await fetch(`/api/${what}`, { method: "POST", headers: { ...headers(), "content-type": "application/json" }, body: JSON.stringify(body) });
	const answer = await res.json() as Answers[K] | Refusal;
	if (!res.ok) throw new RefusedError((answer as Refusal).error);
	return answer as Answers[K];
}

/** One Bot is another now. */
const change = (id: string, to: (bot: PageBot) => Partial<PageBot>): void => now({ bots: known.bots.map((b) => b.id === id ? { ...b, ...to(b) } : b) });
const botOf = (id: string): PageBot | undefined => known.bots.find((b) => b.id === id);

/** `before`: called when the earlier lines are here and not yet shown. */
export async function older(bot: string, before: () => void = () => {}): Promise<void> {
	const first = botOf(bot)?.turns[0];
	if (!first) return;
	const { turns, more } = await ask("older", { bot, before: first.id });
	// Whatever came meanwhile stays: these are all from before the first line of now.
	if (botOf(bot)?.turns[0]?.id !== first.id) return;
	before();
	change(bot, (b) => ({ turns: [...turns, ...b.turns], more }));
}

/** Load as far back as this line. */
export async function reach(bot: string, line: number): Promise<void> {
	for (let b = botOf(bot); b?.more && line < (b.turns[0]?.id ?? 0); b = botOf(bot)) await older(bot);
}

function hear(e: LiveEvent): void {
	switch (e.type) {
		case "state": {
			const { type: _, bots, ...rest } = e;
			now({ ...rest, link: "open", bots: bots.map((b) => {
				const had = botOf(b.id), from = b.turns[0]?.id;
				// After a break, what had been looked up from before is kept, as long as nothing is missing in between.
				const before = had && from !== undefined && had.turns.some((x) => x.id === from) ? had.turns.filter((x) => x.id < from) : [];
				return before.length ? { ...b, turns: [...before, ...b.turns], more: had!.more } : b;
			}) });
			break;
		}
		case "turn": change(e.bot, ({ turns }) => {
			const { turn } = e, at = turns.findIndex((x) => x.id === turn.id);
			return at >= 0 ? { turns: turns.with(at, turn) } : turn.id > (turns.at(-1)?.id ?? -1) ? { turns: [...turns, turn] } : {};
		}); break;
		case "gone": now({ bots: known.bots.map((b) => b.turns.some((x) => x.id === e.id) ? { ...b, turns: b.turns.filter((x) => x.id !== e.id) } : b) }); break;
		case "holds": change(e.bot, () => ({ holds: e.holds })); break;
		case "works": change(e.bot, () => ({ works: e.works })); break;
		case "bot": {
			const [chief, ...others] = botOf(e.bot.id) ? known.bots.map((b) => b.id === e.bot.id ? { ...b, ...e.bot } : b) : [...known.bots, { ...e.bot, holds: { kept: [], open: [], sites: [] }, turns: [], more: false, works: [] }];
			now({ bots: [chief!, ...others.sort((a, b) => a.name.localeCompare(b.name))] });
			break;
		}
		case "left": now({ bots: known.bots.filter((b) => b.id !== e.bot) }); break;
		case "model": now({ model: e.model }); break;
	}
}

/** Listens for as long as the page is open, and comes back after every break. */
export async function listen(): Promise<never> {
	for (;;) {
		try {
			token = await findToken();
			if (!token) now({ link: "closed" });
			const res = token ? await fetch("/api/live", { headers: headers() }) : undefined;
			if (res?.ok) {
				let rest = "";
				const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
				for (let part = await reader.read(); !part.done; part = await reader.read()) {
					const events = (rest + part.value).split("\n\n");
					rest = events.pop()!;
					for (const e of events) if (e.startsWith("data: ")) hear(JSON.parse(e.slice(6)) as LiveEvent);
				}
			}
		} catch { /* not running: asked again below */ }
		if (known.link !== "closed") now({ link: "lost" });
		await new Promise((r) => setTimeout(r, 1000));
	}
}
