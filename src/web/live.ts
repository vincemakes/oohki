// The page's side of the server: what it knows, and what it asks for.
import type { Answers, LiveEvent, PageModel, PageSource, PageTurn, Refusal, Requests } from "../app/api.ts";

export interface Known {
	/** `closed`: this page has no token, or not the right one. */
	readonly link: "opening" | "open" | "lost" | "closed";
	readonly name: string;
	readonly model: PageModel | null;
	readonly sources: readonly PageSource[];
	readonly keysLast: boolean;
	readonly canReveal: boolean;
	readonly turns: readonly PageTurn[];
	readonly more: boolean;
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

let known: Known = { link: "opening", name: "Oohki", model: null, sources: [], keysLast: true, canReveal: false, turns: [], more: false };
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

/** `before`: called when the earlier lines are here and not yet shown. */
export async function older(before: () => void): Promise<void> {
	const first = known.turns[0];
	if (!first) return;
	const { turns, more } = await ask("older", { before: first.id });
	// Whatever came meanwhile stays: these are all from before the first line of now.
	if (known.turns[0]?.id !== first.id) return;
	before();
	now({ turns: [...turns, ...known.turns], more });
}

function hear(e: LiveEvent): void {
	switch (e.type) {
		case "state": {
			const { type: _, turns, more, ...rest } = e, from = turns[0]?.id;
			// After a break, what had been looked up from before is kept, as long as nothing is missing in between.
			const before = from !== undefined && known.turns.some((x) => x.id === from) ? known.turns.filter((x) => x.id < from) : [];
			now({ ...rest, link: "open", turns: [...before, ...turns], more: before.length ? known.more : more });
			break;
		}
		case "turn": {
			const { turn } = e, at = known.turns.findIndex((x) => x.id === turn.id);
			if (at >= 0) now({ turns: known.turns.with(at, turn) });
			else if (turn.id > (known.turns.at(-1)?.id ?? -1)) now({ turns: [...known.turns, turn] });
			break;
		}
		case "gone": now({ turns: known.turns.filter((x) => x.id !== e.id) }); break;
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
