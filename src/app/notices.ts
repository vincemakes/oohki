// What calls the person here reaches their phone as well while nobody is at this computer. The words are sealed for that phone: the
// relay that hands them to Apple cannot read them, and neither can Apple. A notice tells and never asks: nothing is approved by one.
import { createCipheriv, createHmac, randomBytes } from "node:crypto";
import type { Phones } from "./phones.ts";
import { t } from "../web/texts.ts";

/** Something they are called for. `id`: the same one for as long as it is the same thing. */
export interface Called { readonly id: string; readonly bot: string; readonly line?: number; readonly title: string; readonly body: string }
/** How it stands on this computer. `waits`: all that waits for them. `ends`: what has ended since the last time. `idle`: nothing was touched here for so many milliseconds; endless while the screen is locked. */
export interface Stands { readonly waits: readonly Called[]; readonly ends: readonly Called[]; readonly idle: number }
/** How one phone is called. `key`: only it and this computer have it. `secret`: what lets this computer send through the relay, which
 *  knows the phone as `id`. `told`: what it knows of that waits. */
export interface Bell { readonly token: string; readonly sandbox: boolean; readonly key: string; readonly secret: string; readonly id?: string; readonly told: readonly Omit<Called, "body">[] }
/** What a phone gives for it. */
export type Wanted = Pick<Bell, "token" | "sandbox" | "key">;
/** It waits for them; it has ended; it does not wait any more. Only this the relay is told. */
export type Kind = "waits" | "news" | "over";

/** After so long without a hand on it nobody is at the computer. */
export const GONE_MS = 120_000;
/** Where a relay does not answer it is tried again after this. */
const AGAIN_MS = 60_000, PATIENCE_MS = 10_000;
/** So much of the words goes along: all that is sealed has to go into 3 KB. */
const MOST = 300;

const short = (words: string): string => words.length > MOST ? `${words.slice(0, MOST)}\u2026` : words;
/** `c`: what is sealed, and then the 16 bytes that show whether it is whole. */
export function seal(words: string, key: string): { readonly v: 1; readonly n: string; readonly c: string } {
	const nonce = randomBytes(12), cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "base64url"), nonce).setAAD(Buffer.from("oohki-notice/1"));
	return { v: 1, n: nonce.toString("base64url"), c: Buffer.concat([cipher.update(words, "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64url") };
}
/** What is said of one thing takes the place of what was said of it before. The relay cannot tell what thing it is. */
const nameFor = (key: string, id: string): string => createHmac("sha256", Buffer.from(key, "base64url")).update(`name/${id}`).digest().subarray(0, 16).toString("base64url");

export class Notices {
	readonly #phones: Phones;
	readonly #relay: string | undefined;
	readonly #now: () => number;
	#stands: Omit<Stands, "ends"> = { waits: [], idle: 0 };
	/** Those nobody has seen here yet, and the phones that know. */
	#ends: { readonly what: Called; readonly at: number; readonly known: Set<string> }[] = [];
	/** Those whose app is open, as often as it is. */
	readonly #open = new Map<string, number>();
	readonly #busy = new Set<string>();
	readonly #rests = new Map<string, number>();
	#last = 0;

	/** `relay`: without one no phone is called. */
	constructor({ phones, relay, now = Date.now }: { readonly phones: Phones; readonly relay?: string | undefined; readonly now?: (() => number) | undefined }) {
		this.#phones = phones; this.#now = now;
		// Sealed or not, nothing leaves this computer in the open.
		this.#relay = relay && /^(https:\/\/[^/]+|http:\/\/127\.0\.0\.1:\d+)\/?$/.test(relay) ? relay.replace(/\/$/, "") : undefined;
	}
	/** Of two notices the later one has the higher number, whichever arrives first. Undefined: no phone can be called. */
	next(): number | undefined { return this.#relay === undefined ? undefined : this.#last = Math.max(this.#last + 1, this.#now()); }

	know({ waits, ends, idle }: Stands): void {
		const now = this.#now();
		this.#stands = { waits, idle };
		// Who has touched something since has seen it here.
		this.#ends = [...this.#ends, ...ends.map((what) => ({ what, at: now, known: new Set<string>() }))].filter(({ at }) => now - at <= idle);
		for (const phone of this.#phones.bells) this.#call(phone).catch((e: unknown) => { console.error(e); });
	}
	#change(phone: string, to: (bell: Bell) => Bell | undefined): void { const bell = this.#phones.bell(phone); if (bell) this.#phones.ring(phone, to(bell)); }
	/** Its app is open, until what this gives back is called: it hears by itself how everything is. */
	here(phone: string): () => void {
		const now = (more: number): void => { const n = (this.#open.get(phone) ?? 0) + more; if (n) this.#open.set(phone, n); else this.#open.delete(phone); this.#seen(phone); };
		now(1);
		return () => now(-1);
	}
	#seen(phone: string): void {
		for (const end of this.#ends) end.known.add(phone);
		this.#change(phone, (bell) => ({ ...bell, told: this.#stands.waits.map(({ body: _, ...what }) => what) }));
	}

	/** A phone says each time it comes how it can be called, or that it must not be. */
	async want(phone: string, wanted: Wanted | undefined): Promise<void> {
		const had = this.#phones.bell(phone);
		if (had && wanted && had.token === wanted.token && had.sandbox === wanted.sandbox && had.key === wanted.key) return;
		if (!wanted || had && had.token !== wanted.token) this.leave(phone);
		if (!wanted || this.#relay === undefined) return;
		this.#phones.ring(phone, { ...wanted, secret: had?.secret ?? randomBytes(32).toString("base64url"), ...(had?.id !== undefined && had.token === wanted.token ? { id: had.id } : {}), told: [] });
		this.#seen(phone);
		await this.#known(phone);
	}
	/** The relay forgets it as well, if it can be reached. */
	leave(phone: string): void {
		const bell = this.#phones.bell(phone);
		if (bell?.id !== undefined) void this.#ask("DELETE", `/${bell.id}`, bell.secret);
		if (bell) this.#phones.ring(phone, undefined);
	}

	/** What this phone is to be told next, as it stands at this moment. */
	#next(phone: string): readonly [Kind, Called] | undefined {
		const bell = this.#phones.bell(phone), { waits, idle } = this.#stands;
		if (!bell) return undefined;
		const over = bell.told.find(({ id }) => !waits.some((w) => w.id === id));
		if (over && !this.#open.has(phone)) return ["over", { ...over, body: t.desktop.over }];
		if (idle < GONE_MS) return undefined;
		const wait = waits.find(({ id }) => !bell.told.some((x) => x.id === id)), end = this.#ends.find((e) => !e.known.has(phone));
		return wait ? ["waits", wait] : end && ["news", end.what];
	}
	/** One after the other, and before each it is looked again. */
	async #call(phone: string): Promise<void> {
		if (this.#busy.has(phone) || (this.#rests.get(phone) ?? 0) > this.#now()) return;
		this.#busy.add(phone);
		try { for (let next = this.#next(phone); next; next = this.#next(phone)) if (!await this.#send(phone, ...next)) { this.#rests.set(phone, this.#now() + AGAIN_MS); return; } } finally { this.#busy.delete(phone); }
	}
	/** Whether it is on its way. */
	async #send(phone: string, kind: Kind, { body, ...what }: Called): Promise<boolean> {
		if (!await this.#known(phone)) return false;
		const bell = this.#phones.bell(phone)!, told = (had: Bell["told"]): Bell["told"] => [...had.filter((x) => x.id !== what.id), ...(kind === "waits" ? [what] : [])];
		// How many wait is said each time: one that never arrives takes nothing away from that.
		const words = JSON.stringify({ kind, n: this.next(), count: this.#stands.waits.length, ...what, title: short(what.title), body: short(body) });
		const status = (await this.#ask("POST", `/${bell.id}/notices`, bell.secret, { kind, name: nameFor(bell.key, what.id), k: seal(words, bell.key) }))?.status;
		if (status === 200) { if (kind === "news") this.#ends.find((e) => e.what.id === what.id)?.known.add(phone); else this.#change(phone, (b) => ({ ...b, told: told(b.told) })); return true; }
		// Not known there any more, it is made known again; gone from that phone, or called by another computer now, it is left alone.
		if (status === 404) this.#change(phone, ({ id: _, ...b }) => b); else if (status === 401 || status === 410) this.#change(phone, () => undefined);
		return false;
	}
	/** The relay knows this phone, by now if not before. */
	async #known(phone: string): Promise<boolean> {
		const bell = this.#phones.bell(phone);
		if (!bell || bell.id !== undefined) return !!bell;
		const made = await this.#ask("POST", "", bell.secret, { token: bell.token, sandbox: bell.sandbox }), id = made?.status === 200 ? (await made.json().catch(() => ({})) as { id?: unknown }).id : undefined;
		if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) return false;
		this.#change(phone, (b) => b.token === bell.token ? { ...b, id } : b);
		return this.#phones.bell(phone)?.id === id;
	}
	#ask(method: string, where: string, secret: string, body?: object): Promise<Response | undefined> {
		return fetch(`${this.#relay}/v1/phones${where}`, { method, headers: { authorization: `Bearer ${secret}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: "error", signal: AbortSignal.timeout(PATIENCE_MS) }).catch(() => undefined);
	}
}

/** Undefined: it does not want to be called. Null: that is none. */
export function wantedOf({ token, sandbox, key }: Readonly<Record<string, unknown>>): Wanted | undefined | null {
	if (token === undefined) return undefined;
	return typeof token === "string" && /^[0-9a-f]{64,200}$/.test(token) && typeof sandbox === "boolean" && typeof key === "string" && /^[\w-]{43}$/.test(key) ? { token, sandbox, key } : null;
}
