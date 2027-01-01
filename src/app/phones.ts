// The phones that may come in from outside. Each has a key of its own, and here is only what that key can be known by. All of
// it is off until the person switches it on.
import fs from "node:fs";
import type http from "node:http";
import os from "node:os";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { writeWhole } from "../bot/index.ts";
import type { PagePhone, PagePhones, Way } from "./api.ts";
import type { Bell } from "./notices.ts";

type Kept = PagePhone & { readonly digest: string; readonly bell?: Bell };
interface File { readonly on: boolean; readonly address?: string; readonly phones: readonly Kept[] }

/** A code is good for so long, and after so many wrong ones none is taken until the first of them is as old. */
const GOOD_MS = 120_000, WRONG = 10;
const digest = (s: string): string => createHash("sha256").update(s).digest("hex");
const secret = (bytes: number): string => randomBytes(bytes).toString("base64url");

/** `off`: it is switched off, or nothing leads here yet. */
export class PhoneError extends Error {
	readonly code: "off" | "wrong_code" | "too_many";
	constructor(code: PhoneError["code"], message: string) { super(message); this.code = code; }
}

export class Phones {
	readonly #file: string;
	readonly #find: (port: number) => Promise<Way>;
	readonly #now: () => number;
	readonly #watchers = new Set<() => void>();
	#kept: File;
	#way: Way | undefined;
	#port = 0;
	#code: { readonly digest: string; readonly until: number } | undefined;
	#wrong: number[] = [];

	constructor(file: string, { way, now = Date.now }: { readonly way: (port: number) => Promise<Way>; readonly now?: (() => number) | undefined }) {
		this.#file = file; this.#find = way; this.#now = now;
		this.#kept = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as File : { on: false, phones: [] };
	}
	#keep(change: Partial<File>): void {
		this.#kept = { ...this.#kept, ...change };
		writeWhole(this.#file, `${JSON.stringify(this.#kept, null, "\t")}\n`, 0o600);
		for (const w of this.#watchers) w();
	}
	watch(w: () => void): () => void { this.#watchers.add(w); return () => { this.#watchers.delete(w); }; }

	get page(): PagePhones { const { on, phones } = this.#kept; return { on, ...(on && this.#way ? { way: this.#way } : {}), phones: phones.map(({ digest: _, bell: _b, ...p }) => p) }; }
	/** What a phone calls this computer. */
	readonly computer = os.hostname().replace(/\.(local|lan|home)$/, "");

	/** The port that a way must lead to. */
	async served(port: number): Promise<void> { this.#port = port; if (this.#kept.on) await this.look(); }
	/** The address that was good last stays: the program that leads here may only be late. */
	async look(): Promise<void> {
		const way = await this.#find(this.#port);
		this.#way = way;
		this.#keep("address" in way ? { address: way.address } : {});
	}
	async turn(on: boolean): Promise<void> {
		this.#code = undefined;
		this.#keep({ on });
		if (on) await this.look();
	}
	remove(id: string): boolean {
		const phones = this.#kept.phones.filter((p) => p.id !== id), ok = phones.length < this.#kept.phones.length;
		if (ok) this.#keep({ phones });
		return ok;
	}

	/** What a phone reads from the screen. One at a time: a new one ends the one before. */
	offer(): { readonly link: string; readonly until: number } {
		if (!this.#kept.on || !this.#way || !("address" in this.#way)) throw new PhoneError("off", "No phone can come in yet.");
		// Short, so that what is scanned has fewer and larger dots.
		const code = secret(16), until = this.#now() + GOOD_MS;
		this.#code = { digest: digest(code), until };
		return { link: `oohki://${new URL(this.#way.address).host}#${code}`, until };
	}
	/** Digests are compared, so how long it takes says nothing of the code. */
	pair(code: string, name: string): { readonly key: string; readonly computer: string } {
		const now = this.#now(), good = this.#code;
		this.#wrong = this.#wrong.filter((at) => now - at < GOOD_MS);
		if (this.#wrong.length >= WRONG) throw new PhoneError("too_many", "Too many wrong codes. Wait two minutes.");
		if (!good || now >= good.until || digest(code) !== good.digest) { this.#wrong.push(now); throw new PhoneError("wrong_code", "This code is not good any more. Show a new one."); }
		this.#code = undefined;
		const key = secret(32);
		this.#keep({ phones: [...this.#kept.phones, { id: randomUUID(), name: name.replace(/\s+/g, " ").trim().slice(0, 40) || "iPhone", at: now, seen: now, digest: digest(key) }] });
		return { key, computer: this.computer };
	}

	/** Whether it came through a program that lets others in. Such a one says so, and whoever is outside cannot take that away. */
	static isFar(headers: http.IncomingHttpHeaders): boolean { return Object.keys(headers).some((h) => h === "forwarded" || h.startsWith("x-forwarded-") || h.startsWith("tailscale-")); }
	/** Whether it came the one way that is open. None of this says who it is: only a key does. No browser has anything to do here. */
	admits(headers: http.IncomingHttpHeaders): boolean {
		const { on, address } = this.#kept, at = on && address ? new URL(address) : undefined;
		return !!at && headers.host === at.host && headers["x-forwarded-proto"] === at.protocol.slice(0, -1) && headers.origin === undefined && headers["tailscale-funnel-request"] === undefined;
	}
	/** Whose key this is. */
	who(authorization: string | undefined): string | undefined { const [, key] = /^Bearer (\S+)$/.exec(authorization ?? "") ?? [], its = key && digest(key); return this.#kept.on && its ? this.#kept.phones.find((p) => p.digest === its)?.id : undefined; }
	/** Those that can be called, while phones may come in at all. */
	get bells(): string[] { return this.#kept.on ? this.#kept.phones.flatMap((p) => p.bell ? [p.id] : []) : []; }
	bell(id: string): Bell | undefined { return this.#kept.phones.find((p) => p.id === id)?.bell; }
	/** Undefined: it is not called any more. */
	ring(id: string, bell: Bell | undefined): void { this.#keep({ phones: this.#kept.phones.map(({ bell: had, ...p }) => { const now = p.id === id ? bell : had; return now ? { ...p, bell: now } : p; }) }); }
	saw(id: string): void { this.#keep({ phones: this.#kept.phones.map((p) => p.id === id ? { ...p, seen: this.#now() } : p) }); }
}
