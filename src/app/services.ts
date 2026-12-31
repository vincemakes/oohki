// Services that the person has connected. All Bots use them through two small tools, whatever they run on: one looks up what a
// service can do, the other does it. So a service with a hundred tools costs nothing until one of them is wanted, and there is one
// place where it is decided what the person is asked.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { defineTool, type ToolResult } from "@vincemakes/kiso-core";
import { search, type BotTool } from "../bot/index.ts";
import { passedOn, shellPath } from "../harness/process.ts";
import type { NewService, PageService } from "./api.ts";
import type { Keys } from "./keys.ts";
import { open, ServiceError, type Link, type ServiceTool } from "./link.ts";
import { addressOf } from "./models.ts";
import { begin, renew, type Signed, type SigningIn } from "./sign-in.ts";

/** As it is in the settings, where no secret is. `reads`: the tools that only read, by the service's own word, when the person
 *  agreed to it. Not there: nobody has looked since then. `lets`: the Bots that may read there too, by the person's yes. */
export interface Service { readonly id: string; readonly name: string; readonly address?: string; readonly command?: string; readonly on: boolean; readonly reads?: readonly string[]; readonly lets?: readonly string[] }
/** What the keychain has of it. */
interface Secret { readonly key?: string; readonly env?: Readonly<Record<string, string>>; readonly signed?: Signed }
/** One that is on. Another one takes its place when it is switched off, so what comes late from before changes nothing. */
interface Live { link?: Link; opening?: { readonly link: Promise<Link>; readonly since: number }; trouble?: { readonly error: ServiceError; readonly at: number }; tools?: readonly ServiceTool[]; secret?: Secret; renewing?: Promise<void>; signing?: SigningIn; using: number; idle?: NodeJS.Timeout }

/** In milliseconds. `connect`: until it is there; a command may have to load its program first. `wait`: a Bot waits for that no
 *  longer than this. `call`: for one answer. `again`: what could not be reached is not tried again before that. `idle`: it is let go when nobody has used it for so long. */
const PATIENCE = { connect: 20_000, command: 120_000, wait: 20_000, call: 120_000, again: 30_000, idle: 600_000 };
/** Characters: of one look, of what one tool says of itself, of what it wants, and of an answer. */
const LOOK = 6_000, ABOUT = 700, WANTS = 2_500, SHOWN = 6_000;

export interface ServicesOptions {
	readonly keys: Keys;
	/** From the settings, */
	readonly kept: readonly Service[];
	/** and back into them. */
	readonly keep: (services: readonly Service[]) => void;
	/** Other services are on now: the Bots' tools are others. */
	readonly changed: () => void;
	/** Whether the person has said yes to this very call. */
	readonly agreed: (session: string, call: string) => boolean;
	readonly filesOf: (bot: string) => string;
	/** Whether it leads a team: for these the person has connected it. */
	readonly leads: (bot: string) => boolean;
	readonly patience?: Partial<typeof PATIENCE> | undefined;
}

const yes = (content: string): ToolResult => ({ content, isError: false }), no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
const string = (description: string) => ({ type: "string", description });
const cut = (text: string, most: number): string => text.length > most ? `${text.slice(0, most).toWellFormed()} …` : text;
const wants = ({ input: { $schema: _, title: __, additionalProperties: ___, ...input } }: ServiceTool): string => cut(JSON.stringify(input), WANTS);
const whole = (t: ServiceTool, asks: boolean): string => `${t.name}${asks ? " (asks the person)" : ""}: ${cut(t.description.trim(), ABOUT)}\n  input: ${wants(t)}`;
/** Nobody waits longer than this. What is waited for goes on. */
const within = <T>(what: Promise<T>, ms: number, late: () => Error): Promise<T> => new Promise((done, failed) => { const timer = setTimeout(() => failed(late()), ms); what.then(done, failed).finally(() => clearTimeout(timer)); });
/** What one would not want to find in a file: `--token abcd1234`, `API_KEY=abcd1234`, `Authorization: Bearer abcd1234`, `sk-abcd1234`. */
const hasKey = (text: string): boolean => /\b(sk|pk|gh[a-z]|xox[a-z]|glpat)[-_]\w[\w-]{7,}|\beyJ[\w-]{8,}|(key|token|secret|passw(or)?d)["']?=["']?[\w.-]{8,}|(^|\s)--?[\w-]*(key|token|secret|passw(or)?d)\s+["']?[\w.-]{8,}|(authorization|key|token)\s*:\s*((bearer|basic)\s+)?[\w.+/=-]{8,}/i.test(text);
const account = (id: string): string => `service ${id}`;
/** In the form a keychain takes. */
const inAscii = (secret: Secret): string => JSON.stringify(secret).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

interface Found { readonly service: Service; readonly live: Live; readonly tool: ServiceTool; readonly input: Readonly<Record<string, unknown>>; readonly asks: boolean }

export class Services {
	readonly #with: ServicesOptions;
	readonly #ms: typeof PATIENCE;
	readonly #live = new Map<string, Live>();
	readonly #watchers = new Set<() => void>();
	#all: readonly Service[];
	#path: Promise<string> | undefined;
	constructor(options: ServicesOptions) { this.#with = options; this.#all = options.kept; this.#ms = { ...PATIENCE, ...options.patience }; }

	watch(w: () => void): () => void { this.#watchers.add(w); return () => { this.#watchers.delete(w); }; }
	#moved(): void { for (const w of this.#watchers) w(); }
	#keep(all: readonly Service[]): void { this.#all = all; this.#with.keep(all); }
	#of(id: string): Live { let live = this.#live.get(id); if (!live) this.#live.set(id, live = { using: 0 }); return live; }

	get page(): PageService[] {
		return this.#all.map((s) => {
			const { id, name, address, command, on } = s, { tools, trouble, opening, signing } = this.#live.get(id) ?? {}, sign = signing || trouble?.error.code === "sign";
			return {
				id, name, on, ...(address === undefined ? {} : { address }), ...(command === undefined ? {} : { command }), state: !on ? "off" : sign ? "sign" : opening ? "opening" : trouble ? "failed" : tools ? "ready" : "idle",
				...(trouble && !signing ? { problem: trouble.error.message } : {}), ...(signing ? { signIn: signing.at } : {}), ...(on && tools ? { tools: tools.map((t) => ({ name: t.name, says: cut(t.description.trim().split("\n")[0]!, 200), reads: !this.#asks(s, t) })) } : {}),
			};
		});
	}

	// ---- what the person does ------------------------------------------------

	/** Tried first, and kept when it is there, or when it only waits for them to sign in. */
	async add({ name, address, key, command, secrets }: NewService): Promise<{ readonly id: string; readonly signIn?: string }> {
		const called = name.trim(), no = (message: string): never => { throw new ServiceError("bad_service", message); };
		if (!called || called.length > 30 || /[\p{C}\p{Zl}\p{Zp}]/u.test(called)) no("Give it a short name, so that you and your Bots can speak of it.");
		if (this.#all.some((s) => s.name.toLowerCase() === called.toLowerCase())) no(`There is a service called ${called} already.`);
		const at = address?.trim(), runs = command?.trim();
		if (!at === !runs) no("Give an address or a command.");
		if (at) {
			const url = addressOf(at);
			if ([...url.searchParams].some(([n, v]) => /key|token|secret|passw|auth/i.test(n) || hasKey(v))) no("There is a key in this address, and the address is written into a file. Give the key in its own field.");
		}
		if (runs && hasKey(runs)) no("There is a key in this command, and the command is written into a file. Give the key below, as NAME=value, and write $NAME in its place.");
		const env = Object.fromEntries((secrets ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => /^([A-Za-z_]\w*)=(.+)$/.exec(l)?.slice(1) ?? no("Write each secret on its own line, as NAME=value.")) as [string, string][]);
		const given = key?.trim();
		if (given && !/^[\x21-\x7e]+$/.test(given)) no("That does not look like a key.");
		const secret: Secret = at ? given ? { key: given } : {} : Object.keys(env).length ? { env } : {};
		const s: Service = { id: randomBytes(4).toString("hex"), name: called, on: true, ...(at ? { address: at } : { command: runs! }) }, live = this.#of(s.id);
		live.secret = secret;
		try {
			try { await this.#open(s); } catch (e) { if (!(e instanceof ServiceError) || e.code !== "sign") throw e; await this.#sign(s, live, e); }
			if (Object.keys(secret).length) await this.#with.keys.set(account(s.id), inAscii(secret));
		} catch (e) { this.#drop(s.id); throw this.#clean(e, live); }
		this.#keep([...this.#all, { ...s, ...(live.tools ? { reads: live.tools.filter((t) => t.reads).map((t) => t.name) } : {}) }]);
		this.#with.changed();
		this.#moved();
		return { id: s.id, ...(live.signing ? { signIn: live.signing.at } : {}) };
	}

	/** Off, nothing of it runs and no Bot knows of it. Switched on, what only reads there, and who may, is agreed to anew. */
	async turn(id: string, on: boolean): Promise<boolean> {
		if (!this.#all.some((s) => s.id === id)) return false;
		this.#drop(id);
		this.#keep(this.#all.map((s) => { if (s.id !== id) return s; const { reads: _, lets: __, ...rest } = s; return { ...rest, on }; }));
		this.#with.changed();
		this.#moved();
		if (on) await this.#open(this.#get(id)!).catch(() => { /* seen on the page */ });
		return true;
	}

	/** The services in which a Bot may read by a yes of its own, by their names. */
	open(bot: string): string[] { return this.#all.filter((s) => s.lets?.includes(bot)).map((s) => s.name); }
	/** It may read there from now on, or has to ask again. */
	let(bot: string, name: string, on: boolean): boolean {
		const s = this.#all.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
		if (!s || !!s.lets?.includes(bot) === on) return false;
		this.#keep(this.#all.map((x) => x === s ? { ...x, lets: [...(x.lets ?? []).filter((b) => b !== bot), ...(on ? [bot] : [])] } : x));
		return true;
	}

	async remove(id: string): Promise<boolean> {
		if (!this.#all.some((s) => s.id === id)) return false;
		this.#drop(id);
		this.#keep(this.#all.filter((s) => s.id !== id));
		this.#with.changed();
		this.#moved();
		await this.#with.keys.remove(account(id));
		return true;
	}

	/** Begins it: where the person has to go is on the page then. */
	async signIn(id: string): Promise<boolean> {
		const s = this.#get(id);
		if (!s?.on) return false;
		const live = this.#of(id);
		delete live.trouble;
		try { await this.#open(s); } catch (e) { if (!(e instanceof ServiceError) || e.code !== "sign") throw e; await this.#sign(s, live, e); this.#moved(); }
		return true;
	}
	async #sign(s: Service, live: Live, { door }: ServiceError): Promise<void> {
		if (s.address === undefined) throw new ServiceError("auth", "It wants you to sign in.");
		live.signing?.close();
		const signing = live.signing = await begin(new URL(s.address), door ?? {}), now = (): boolean => this.#live.get(s.id) === live && live.signing === signing;
		void signing.signed.then(async (signed) => {
			if (!now()) return;
			live.secret = { ...live.secret, signed };
			await this.#with.keys.set(account(s.id), inAscii(live.secret));
			delete live.signing;
			delete live.trouble;
			await this.#open(this.#get(s.id) ?? s);
		}).catch((e: unknown) => { if (now()) { delete live.signing; live.trouble ??= { error: e instanceof ServiceError ? e : new ServiceError("sign", "The sign-in could not be kept."), at: Date.now() }; } }).finally(() => this.#moved());
	}

	/** Whether they are there, for somebody who looks at them. */
	async check(): Promise<void> {
		await Promise.all(this.#all.filter((s) => s.on && !this.#live.get(s.id)?.signing).map((s) => { delete this.#of(s.id).trouble; return this.#open(s).catch(() => { /* seen on the page */ }); }));
	}

	async close(): Promise<void> { await Promise.all([...this.#live.keys()].map((id) => this.#drop(id))); }

	// ---- the connections -------------------------------------------------------

	#get(id: string): Service | undefined { return this.#all.find((s) => s.id === id); }
	async #drop(id: string): Promise<void> {
		const live = this.#live.get(id);
		this.#live.delete(id);
		live?.signing?.close();
		clearTimeout(live?.idle);
		await live?.link?.close();
	}

	/** Without the secrets of that service: some repeat them in what they say. */
	#hide(text: string, { secret }: Live): string {
		const { key, env, signed } = secret ?? {};
		return [key, ...Object.values(env ?? {}), signed?.tokens.access_token, signed?.tokens.refresh_token].reduce<string>((t, x) => x && x.length > 5 ? t.replaceAll(x, "[left out]") : t, text);
	}
	#clean(e: unknown, live: Live): Error { return e instanceof ServiceError ? new ServiceError(e.code, this.#hide(e.message, live), e.door) : e instanceof Error ? e : new Error(String(e)); }

	#open(s: Service): Promise<Link> {
		const live = this.#of(s.id);
		if (live.link) return Promise.resolve(live.link);
		if (live.trouble && Date.now() - live.trouble.at < this.#ms.again) return Promise.reject(live.trouble.error);
		if (live.opening) return live.opening.link;
		const link = this.#begin(s, live).then((l) => {
			live.link = l;
			delete live.trouble;
			void l.over.then(() => { if (live.link === l) delete live.link; });
			this.#rest(live);
			return l;
		}, (e: unknown) => {
			const error = this.#clean(e, live) as ServiceError;
			live.trouble = { error, at: Date.now() };
			throw error;
		}).finally(() => { delete live.opening; this.#moved(); });
		live.opening = { link, since: Date.now() };
		this.#moved();
		return link;
	}

	async #begin(s: Service, live: Live): Promise<Link> {
		const kept = live.secret ? undefined : await this.#with.keys.get(account(s.id));
		live.secret ??= kept === undefined ? {} : JSON.parse(kept) as Secret;
		const ms = s.command !== undefined && this.#with.patience?.connect === undefined ? this.#ms.command : this.#ms.connect;
		const link = await open(s.command !== undefined ? { command: s.command, cwd: os.homedir(), env: { ...passedOn(process.env), PATH: await this.#programs(), ...live.secret.env } }
			: { address: s.address!, pass: { now: () => live.secret!.signed?.tokens.access_token ?? live.secret!.key, renew: live.secret.key === undefined ? (door) => this.#renew(s, live, door) : undefined } }, ms);
		try {
			live.tools = await link.tools(ms);
			if (this.#live.get(s.id) !== live) throw new ServiceError("off", "It was switched off.");
			// The first look since the person agreed to it.
			if (this.#get(s.id)?.reads === undefined && this.#get(s.id)) this.#keep(this.#all.map((x) => x.id === s.id ? { ...x, reads: live.tools!.filter((t) => t.reads).map((t) => t.name) } : x));
		} catch (e) { await link.close(); throw e; }
		return link;
	}
	/** Where the person's own programs are, as their shell knows it. */
	#programs(): Promise<string> { return this.#path ??= shellPath(process.env).then((theirs) => [...new Set([theirs, process.env["PATH"]])].filter(Boolean).join(":")); }

	/** One at a time: whoever comes meanwhile waits for the same. */
	#renew(s: Service, live: Live, door: ServiceError["door"]): Promise<void> {
		return live.renewing ??= (async () => {
			const signed = live.secret?.signed;
			if (!signed) throw new ServiceError("sign", "It wants you to sign in.", door);
			try { live.secret = { ...live.secret, signed: await renew(new URL(s.address!), signed, door ?? {}) }; } catch (e) {
				if (e instanceof ServiceError && e.code === "sign") { const { signed: _, ...rest } = live.secret!; live.secret = rest; await this.#with.keys.remove(account(s.id)); throw new ServiceError("sign", e.message, door); }
				throw e;
			}
			// Also when it was switched off meanwhile: the old one is no longer good. But not when it was taken away.
			if (this.#get(s.id)) await this.#with.keys.set(account(s.id), inAscii(live.secret));
		})().finally(() => { delete live.renewing; });
	}

	/** Let go when nobody uses it. */
	#rest(live: Live): void {
		clearTimeout(live.idle);
		if (live.using === 0) live.idle = setTimeout(() => { const { link } = live; delete live.link; void link?.close(); }, this.#ms.idle).unref();
	}

	// ---- what the Bots do ------------------------------------------------------

	/** It asks unless it says that it only reads, and said so when the person agreed to it. */
	#asks(s: Service, t: ServiceTool): boolean { return !(t.reads && s.reads?.includes(t.name)); }
	/** Whoever leads reads there; any other Bot once the person has said so. What is private there was shown to nobody else. */
	#may(s: Service, bot: string): boolean { return this.#with.leads(bot) || !!s.lets?.includes(bot); }
	/** Of a call that waits for a yes: that is for reading there, now and from then on. */
	isFirst(bot: string, { service, tool }: Readonly<Record<string, unknown>>): boolean {
		const s = this.#all.find((x) => x.on && x.name.toLowerCase() === String(service).trim().toLowerCase()), t = s && this.#live.get(s.id)?.tools?.find((x) => x.name === tool);
		return !!t && !this.#may(s, bot) && !this.#asks(s, t);
	}
	#named(name: unknown): Service {
		const on = this.#all.filter((s) => s.on), s = on.find((x) => x.name.toLowerCase() === String(name).trim().toLowerCase());
		if (!s) throw new ServiceError("no_service", `There is no service "${cut(String(name), 60)}". There is: ${on.map((x) => x.name).join(", ")}.`);
		return s;
	}
	/** Its connection, for a Bot: that has something better to do than to wait. */
	async #for(s: Service): Promise<{ readonly link: Link; readonly live: Live }> {
		const link = this.#open(s), live = this.#of(s.id), since = live.opening?.since ?? Date.now();
		link.catch(() => {});
		return { link: await within(link, Math.max(0, this.#ms.wait - (Date.now() - since)), () => new ServiceError("slow", "It is not there yet. Go on with something else, and try it once more later.")), live };
	}
	/** What to tell a Bot about it. */
	#told(s: Service, e: unknown): string {
		if (!(e instanceof ServiceError)) throw e;
		return e.code === "no_service" || e.code === "input" || e.code === "stopped" ? e.message : `${s.name}: ${e.message}${e.code === "sign" || e.code === "auth" ? " Only the person can sign in or give a key, in the settings, under Services: tell them." : ""}`;
	}

	async #find(bot: string, given: Readonly<Record<string, unknown>>): Promise<Found> {
		const service = this.#named(given["service"]), { link, live } = await this.#for(service), name = String(given["tool"]), input = (given["input"] ?? {}) as Found["input"];
		let tool = live.tools!.find((t) => t.name === name);
		// It may be new.
		if (!tool) { live.tools = await link.tools(this.#ms.wait); tool = live.tools.find((t) => t.name === name); }
		if (!tool) { const near = this.#like(live.tools!, name).slice(0, 5); throw new ServiceError("input", `${service.name} has no tool "${cut(name, 60)}".${near.length ? ` Did you mean ${near.map((t) => t.name).join(", ")}?` : ""} See see_service.`); }
		const needs = tool.input["required"], missing = Array.isArray(needs) ? needs.filter((k) => typeof k === "string" && !Object.hasOwn(input, k)) : [];
		if (missing.length) throw new ServiceError("input", `Not used: ${cut(missing.join(", "), 200)} is missing in the input. It wants: ${wants(tool)}`);
		const now = this.#get(service.id) ?? service;
		return { service, live, tool, input, asks: this.#asks(now, tool) || !this.#may(now, bot) };
	}
	#like(tools: readonly ServiceTool[], words: string): ServiceTool[] {
		return search(tools.map((t) => ({ from: t.name, text: `${t.name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[^\p{L}\p{N}]+/gu, " ")} ${t.description}` })), words.replace(/([a-z])([A-Z])/g, "$1 $2")).map((p) => tools.find((t) => t.name === p.from)!);
	}

	#look(s: Service, tools: readonly ServiceTool[], find: string): string {
		const asked = find.split(/[\s,;]+/), named = tools.filter((t) => asked.includes(t.name)), found = !find.trim() ? [] : named.length ? named : this.#like(tools, find), some = found.length ? found : tools, all = some.map((t) => whole(t, this.#asks(s, t)));
		const head = `${s.name}: ${tools.length === 1 ? "one tool" : `${tools.length} tools`}.${find.trim() && !found.length ? " Nothing there has these words." : ""}`;
		const fits = (list: readonly string[]): number => { let size = 0; const n = list.findIndex((l) => (size += l.length + 1) > LOOK); return n < 0 ? list.length : n; };
		if (fits(all) === all.length) return [head, ...all].join("\n");
		// The best of those that were looked for are given whole, and of the others what they are called.
		if (found.length) { const n = Math.max(1, Math.min(5, fits(all))); return [head, ...all.slice(0, n), ...(n < found.length ? [`Also: ${cut(found.slice(n).map((t) => t.name).join(", "), 600)}`] : [])].join("\n"); }
		const short = some.map((t) => `${t.name}${this.#asks(s, t) ? " (asks the person)" : ""}: ${cut(t.description.trim().split("\n")[0]!, 90)}`), n = fits(short);
		return [`${head} With find you see what one of them wants.`, ...short.slice(0, n), ...(n < short.length ? [`and ${short.length - n} more.`] : [])].join("\n");
	}

	async #use(bot: string, { service, live, tool, input }: Found, signal: AbortSignal | undefined, again = true): Promise<ToolResult> {
		live.using++;
		clearTimeout(live.idle);
		try {
			const { link } = await this.#for(service);
			try {
				const { text, failed } = await link.call(tool.name, input, this.#ms.call, signal), said = this.#hide(text, live);
				return failed ? no(`${service.name} says it did not work: ${cut(said, 2_000)}`) : yes(this.#short(bot, service, said));
			} catch (e) {
				if (!(e instanceof ServiceError)) throw e;
				// It does not know this connection any more: nothing was done, and a new one will do.
				if (e.code !== "silent" && e.code !== "refused" && e.code !== "stopped") { if (live.link === link) delete live.link; void link.close(); }
				if (e.code === "lost" && again) return await this.#use(bot, { service, live, tool, input, asks: false }, signal, false);
				if (e.code === "sign") { live.trouble = { error: e, at: Date.now() }; this.#moved(); }
				if (e.code === "refused") return no(`${service.name} refused this: ${this.#hide(e.message, live)} It wants: ${wants(tool)}`);
				const unsure = !tool.reads && (e.code === "silent" || e.code === "stopped" || e.code === "ended" || e.code === "gone");
				return no(`${this.#hide(this.#told(service, e), live)}${unsure || e.code === "silent" ? " It may still have happened: look before you do it again." : ""}`);
			}
		} finally { live.using--; this.#rest(live); }
	}

	/** What is long is read from a file, as much of it as is wanted. */
	#short(bot: string, s: Service, text: string): string {
		if (text.length <= SHOWN) return text || "Done. It said nothing.";
		const dir = this.#with.filesOf(bot), name = `from-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "service"}`;
		for (let n = 1; ; n++) {
			const file = `${name}-${n}.txt`;
			// Only a new file: one that is there may lead somewhere else.
			try { fs.writeFileSync(path.join(dir, file), text, { flag: "wx", mode: 0o600 }); } catch (e) { if ((e as NodeJS.ErrnoException).code === "EEXIST") continue; throw e; }
			return `${text.slice(0, SHOWN).toWellFormed()}\n\n[This is the beginning. All ${text.length} characters are in your folder, in ${file}.]`;
		}
	}

	/** Which there are. `where`: also when there is none, and where the person connects one. */
	told(where: boolean): string | undefined {
		const names = this.#all.filter((s) => s.on).map((s) => s.name);
		return names.length || where ? `Services: ${names.join(", ") || "none is connected"}.${where ? " The person connects one in Settings, under Services, most by typing the name." : ""}` : undefined;
	}
	/** None when no service is on. */
	tools(bot: string): BotTool[] {
		const names = this.#all.filter((s) => s.on).map((s) => s.name), leads = this.#with.leads(bot);
		if (!names.length) return [];
		return [{
			tool: defineTool<{ service: string; find?: string }>({
				name: "see_service", description: "See what a service that the person has connected can do, and what each of its tools wants. Do this before you use one for the first time.",
				parameters: { type: "object", required: ["service"], additionalProperties: false, properties: { service: { type: "string", enum: names }, find: string("Words for what you want to do, or the name of a tool. Everything it can do, in short, if left out.") } },
				idempotent: true, effects: { concurrency: "shared" },
				execute: async ({ service, find }) => {
					let s: Service | undefined;
					try { s = this.#named(service); const { link, live } = await this.#for(s); live.tools = await link.tools(this.#ms.wait); return yes(this.#hide(this.#look(this.#get(s.id) ?? s, live.tools, find ?? ""), live)); } catch (e) { return no(this.#told(s!, e)); }
				},
			}),
			looks: true, asks: () => false,
		}, {
			tool: defineTool<{ service: string; tool: string; input?: Record<string, unknown> }>({
				name: "use_service", description: `Use one tool of a connected service, as see_service shows it. The person is asked first when it may change something there${leads ? "" : ", and once before you read there"}.`,
				parameters: { type: "object", required: ["service", "tool", "input"], additionalProperties: false, properties: { service: { type: "string", enum: names }, tool: string("Its name, as see_service shows it."), input: { type: "object", description: "What that tool wants, as see_service shows it. {} if it wants nothing." } } },
				execute: async (given, ctx) => {
					let found: Found;
					try { found = await this.#find(bot, given); } catch (e) { return no(this.#told(this.#all.find((s) => s.name.toLowerCase() === given.service.trim().toLowerCase())!, e)); }
					// It could not be looked at when it was called, so they were not asked; and now it could.
					if (found.asks && !this.#with.agreed(ctx.sessionId!, ctx.callId!)) return no("The person was not asked, since the service was not there a moment ago. Use it again.");
					return this.#use(bot, found, ctx.signal as AbortSignal | undefined);
				},
			}),
			// What would be refused anyway is not worth a card.
			asks: async (given) => { try { return (await this.#find(bot, given)).asks; } catch (e) { if (e instanceof ServiceError) return false; throw e; } },
			agreed: (given) => { if (this.isFirst(bot, given)) this.let(bot, String(given["service"]), true); },
		}];
	}
}
