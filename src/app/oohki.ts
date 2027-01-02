// Oohki itself: its Bots, the model they use, and what the page is shown.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { defineTool } from "@vincemakes/kiso-core";
import { Bots, canBox, isBlind, isFile, RUNS, isNothing, isShared, LATE, mostFor, mostOf, NoModelError, outBy, siteOf, writeWhole, type BotsOptions, type Connection, type Goal, type BotTool, type Plan, type Post, type Task, type Team, type Turn, type When, type Words } from "../bot/index.ts";
import { claudeCode } from "../harness/claude.ts";
import { claudeBot } from "../harness/claude-bot.ts";
import { codex } from "../harness/codex.ts";
import { codexBot } from "../harness/codex-bot.ts";
import type { Model, Runner } from "../harness/talk.ts";
import type { Harness } from "../harness/harness.ts";
import { nodeHere, noteTemporary } from "../harness/process.ts";
import { Works, type Look as Before, type Work } from "../harness/works.ts";
import { xcode } from "../xcode/index.ts";
import { COLOURS, type Answers, type Colour, type PageBot, type PageChat, type PageEnd, type PageFace, type PageFile, type PageFound, type PageGiven, type PageGoal, type PageHand, type PageHolds, type RoomLimits, type Limits, type PageMade, type PhoneMade, type PageModel, type PageMoney, type PageNamed, type PagePost, type PageProvider, type PageRunning, type PageSent, type PageStep, type PageTask, type PageTeam, type PageTime, type PageTurn, type PageWhen, type PageWho, type PageWork } from "./api.ts";
import pkg from "../../package.json" with { type: "json" };
import { putAside } from "./copies.ts";
import type { Keys } from "./keys.ts";
import { fileIn, find, openers, sorted, thingsIn, titleOf, type Found, type Openers, type Thing } from "./made.ts";
import { connection, isFree, isProgram, listModels, ModelError, nameOf, placeOf, type Listed, type Place } from "./models.ts";
import { named, unnamed } from "../bot/named.ts";
import { namesIn } from "./names.ts";
import { Notices } from "./notices.ts";
import { Phones } from "./phones.ts";
import { isPriced } from "./prices.ts";
import { Room, roomFor } from "./room.ts";
import { meant } from "./runs.ts";
import { Serving } from "./serving.ts";
import { Sites, type SiteOf } from "./sites.ts";
import { Services, type Service, type ServicesOptions } from "./services.ts";
import { Skills } from "./skills.ts";
import { LIMITS, Spending } from "./spending.ts";
import { tryPage, type Stage } from "./stage.ts";
import { wayIn, type Way } from "./way.ts";
import { plainly } from "./yes.ts";
import { repoOf, Uploads, type UploadsOptions } from "../github/uploads.ts";

/** The first of them, who is always there. The others are chiefs in the same way, each of its own team. */
const CHIEF = { id: "oohki", name: "Oohki", role: "You are the person's own assistant and you run on their computer. Be brief, warm and exact." };

/** What the page shows of a Bot and the Bot itself has no use for. */
type Look = Pick<PageFace, "does" | "colour"> & { readonly job?: string };
/** What the person has connected, with what it had when it was last asked. */
interface Provided { readonly source: string; readonly address?: string; readonly models: readonly Listed[] }
/** Whom a model is for: nobody named is all that have none of their own; with a card, the one of this name on it. */
export interface For { readonly bot?: string | undefined; readonly card?: string | undefined; readonly name?: string | undefined }
/** What the person chose on a goal's card that waits, by name. Null is what the others use. */
interface Picks { readonly card: string; readonly of: Readonly<Record<string, PageModel | null>> }
type By<T> = Readonly<Record<string, T>>;
/** `models`: of the Bots that have one of their own. `picks`: by the chief whose card it is. `cast`: of those that a chief's goal is just making, by name. `teams`: what the person calls them, the oldest first. */
interface Settings { teams?: readonly Omit<PageTeam, "chat">[]; limits?: Limits; room?: RoomLimits; web?: boolean; providers?: readonly Provided[]; model?: PageModel; models?: By<PageModel>; picks?: By<Picks>; cast?: By<By<PageModel>>; services?: readonly Service[]; looks?: Readonly<Record<string, Look>> }

/** So many lines back a line that waits is looked for. */
const PENDING = 200;

export class NotABotError extends Error {}

/** So many goals that have ended are shown beside the open ones. */
const ENDED = 8;
/** What is said in a team's chat. The rest there is work that was given or done. */
const SAID = ["said", "answer", "begun", "ended"] as const satisfies readonly Post["kind"][];
/** Of so many steps it is known where they were. */
const WERE = 20_000;
/** So many of the things that were made are listed, and of the papers beside them. */
const MADE = 200, PAPERS = 40, PAPERS_FAR = 200;
/** Whose things: those made for a goal, or a Bot's. */
type Of = Pick<PageFile, "bot" | "goal">;

export class Oohki {
	readonly bots: Bots;
	/** What the Bots have handed to other programs. */
	readonly works: Works;
	readonly spending: Spending;
	/** What they put on GitHub. */
	readonly uploads: Uploads;
	/** What they take of this computer. */
	readonly room: Room;
	/** Where the person's node is, asked once. */
	#node: Promise<readonly string[]> | undefined;
	/** What the person has connected. */
	readonly services: Services;
	/** How the Bots do some things. */
	readonly skills: Skills;
	/** The phones that may come in. */
	readonly phones: Phones;
	readonly notices: Notices;
	readonly #harnesses: readonly Harness[];
	readonly #runners: readonly Runner[];
	/** What each of them offers, as soon as it has said so. */
	readonly #offers = new Map<string, readonly Model[]>();
	/** Why one of those that are connected did not say what it has, by the name of its key. */
	readonly #troubles = new Map<string, NonNullable<PageProvider["problem"]>>();
	readonly #choosers = new Set<() => void>();
	/** Those that the person can open. */
	readonly #sites: Sites;
	readonly #serving = new Serving((bot, command, how) => this.bots.serve(bot, command, how));
	readonly #newcomers = new Set<(bot: PageWho) => void>();
	/** The first chief: whom a line is for when nobody is named. */
	readonly bot = CHIEF.id;
	/** Opens the page's requests. In a file only this user can read, so that an open page survives a restart. */
	readonly token: string;
	readonly #file: string;
	readonly #keys: Keys;
	readonly keysLast: boolean;
	/** Shows a folder to the person. */
	readonly reveal: ((folder: string) => void) | undefined;
	readonly #openers: Openers;
	#settings: Settings;

	constructor({ home, keys, reveal = process.platform === "darwin" ? (folder) => { spawn("/usr/bin/open", [folder], { stdio: "ignore" }); } : undefined, harnesses = [claudeCode(), codex()], runners = [claudeBot(), codexBot()], stage, github = {}, openers: open = openers, patience, way = wayIn, relay, ...rest }: { /** What hands notices to phones. */ readonly relay?: string | undefined; readonly home: string; readonly keys: Keys; /** The programs a Bot can hand work to. */ readonly harnesses?: readonly Harness[]; /** Those that a Bot can run on. */ readonly runners?: readonly Runner[]; readonly reveal?: ((folder: string) => void) | undefined; /** Where Bots try the pages they make. */ readonly stage?: Stage; /** For tests: another GitHub. */ readonly github?: Pick<UploadsOptions, "env" | "address">; /** How a file is opened for the person. */ readonly openers?: Openers; /** For tests: with a service. */ readonly patience?: ServicesOptions["patience"]; /** How a phone gets here. */ readonly way?: (port: number) => Promise<Way> } & Pick<BotsOptions, "now" | "codes" | "pauseMs" | "person" | "hosts">) {
		this.reveal = reveal;
		this.#openers = open;
		fs.mkdirSync(home, { recursive: true, mode: 0o700 });
		putAside(home, pkg.version, rest.now?.());
		this.#keys = keys;
		this.#sites = new Sites(path.join(home, "sites.json"));
		this.keysLast = keys.last;
		this.phones = new Phones(path.join(home, "phones.json"), { way, now: rest.now });
		this.notices = new Notices({ phones: this.phones, relay, now: rest.now });
		this.#file = path.join(home, "settings.json");
		this.#settings = fs.existsSync(this.#file) ? JSON.parse(fs.readFileSync(this.#file, "utf8")) as Settings : {};
		if (!this.#settings.providers) this.#settings = withProviders(this.#settings);
		// From when there was one chief, with one card.
		const { picks } = this.#settings;
		if (typeof picks?.["card"] === "string") this.#settings.picks = { [CHIEF.id]: picks as unknown as Picks };
		this.spending = new Spending(path.join(home, "spending.sqlite"), { limits: this.#settings.limits ?? LIMITS, now: rest.now });
		this.room = new Room({ home, limits: { ...roomFor(), ...this.#settings.room }, busy: () => this.bots.busy || this.works.busy });
		this.room.watch(() => { if (!this.room.full) this.bots.goOn(); });
		this.#harnesses = harnesses;
		this.#runners = runners;
		this.services = new Services({ keys, kept: this.#settings.services ?? [], keep: (services) => this.#keep({ ...this.#settings, services }), changed: () => this.bots.reconnected(), agreed: (session, call) => this.bots.agreed(session, call), filesOf: (bot) => this.bots.filesOf(bot), leads: (bot) => this.#leads(bot), patience });
		this.skills = new Skills(home, () => this.bots.reconnected());
		this.uploads = new Uploads({ ...github, home, reach: (bot, folder) => this.bots.reaches(bot, folder), teamOf: (bot) => this.bots.chiefOf(bot), agreed: (session, call) => this.bots.agreed(session, call), shut: (bot) => this.bots.placeOf(bot).shut });
		/** What they can do beside the core, each from a place of its own. One more is one more line: the core and the others do not know of it. */
		const abilities: readonly ((bot: string) => readonly BotTool[])[] = [
			(bot) => this.#leads(bot) ? [this.#puts(bot)] : [],
			(bot) => harnesses.length ? [this.works.tool(bot)] : [],
			(bot) => stage ? [tryPage({ bot, reach: (given) => this.bots.reaches(bot, given)?.full, looks: path.join(this.bots.placeOf(bot).own, ".looks"), stage, ...(canBox ? { serving: this.#serving, opened: (...how) => this.#tried(bot, ...how) } : {}) })] : [],
			(bot) => this.uploads.tools(bot),
			(bot) => this.services.tools(bot),
			() => this.skills.tools(),
			(bot) => xcode(bot, this.bots, this.room),
		];
		this.bots = new Bots({
			home, ...rest, team: { chief: CHIEF.id, hire: (who, chief) => this.#cast(who, chief), found: ({ team, name, model, effort }) => { const runs = model || effort ? this.#meant(undefined, { model, effort }) : undefined, id = this.makeTeam({ name: team, chief: name, colour: COLOURS.find((c) => !this.teams.some((x) => this.who(x.id).colour === c)) ?? "blue" }, typeof runs === "object" ? runs : undefined); return this.bots.list().find((b) => b.id === id)!; }, does: (bot) => this.who(bot).does, job: (bot) => this.who(bot).job, named: (chief) => this.teams.find((x) => x.id === chief)?.name ?? "", runs: (bot, words) => { const m = this.#meant(bot, words); return typeof m === "string" ? m : undefined; }, awaits: (line) => this.works.awaits(line), asks: (line) => this.works.asks(line), halt: (line) => this.works.halt(line), works: (bot) => this.works.of(bot).filter((w) => !w.halted).map(({ id, title, line }) => ({ id, title, line, stop: () => { this.works.stop(bot, id, true); } })), note: () => this.room.tight },
			programs: () => this.#node ??= nodeHere(process.env), there: (bot) => { const said = this.services.told(this.bots.chiefs.includes(bot)); return said ? [said] : []; }, full: () => this.room.full, web: () => this.web,
			connect: (bot, stretch) => this.#connect(bot.id, stretch), tools: ({ id }) => abilities.flatMap((of) => of(id)),
		});
		this.works = new Works({ home, harnesses, reach: (bot, folder) => this.bots.reaches(bot, folder), agreed: (session, call) => this.bots.agreed(session, call), tell: (bot, news, text, of) => this.bots.tell(bot, news, text, of), lineOf: (bot) => this.bots.lineOf(bot), web: (place) => this.web && siteOf(/^https?:/i.test(place) ? place : `https://${place}`) !== undefined, wanted: (line, folder) => this.bots.teamOf(this.bots.botOf(line) ?? this.bot)?.wanted(line, folder) ?? true });
		// Not before the Bots are there: only then is it certain that no other Oohki is at work on this folder.
		noteTemporary(path.join(home, "temporary"));
		if (!this.bots.list().some((b) => b.id === CHIEF.id)) this.bots.create(CHIEF);
		void this.skills.look();
		const token = path.join(home, "page-token");
		if (!fs.existsSync(token)) writeWhole(token, randomBytes(32).toString("base64url"), 0o600);
		this.token = fs.readFileSync(token, "utf8").trim();
	}

	/** Take up what was left when Oohki last ended. */
	start(): void { void this.#ask(); this.bots.start(); this.works.start(); this.room.start(); }
	/** The works first: a Bot that is closed cannot be told of their end. */
	async close(): Promise<void> { await this.room.close(); await this.works.close(); await this.#serving.close(); await this.bots.close(); await this.services.close(); this.spending.close(); }

	#keep(settings: Settings): void { this.#settings = settings; writeWhole(this.#file, `${JSON.stringify(settings, null, "\t")}\n`); }

	who(id: string): PageWho {
		const now = this.bots.list().find((b) => b.id === id);
		if (!now) throw new NotABotError("There is no such Bot.");
		return { id, name: now.name, job: id === this.bot ? CHIEF.name : now.name, does: "", colour: id === this.bot ? "ink" : "blue", ...this.#settings.looks?.[id], team: this.bots.chiefOf(id), model: shown(this.#settings.models?.[id]) };
	}

	/** Each by its chief, the oldest first. Before them whoever has the main chat, whose Bots are in no team: so that has no name either. */
	get teams(): Omit<PageTeam, "chat">[] {
		const named = this.#settings.teams ?? [], place = (id: string): number => { const at = named.findIndex((x) => x.id === id); return id === this.bot ? -1 : at < 0 ? named.length : at; };
		return this.bots.chiefs.map((id) => ({ id, name: id === this.bot ? "" : named.find((x) => x.id === id)?.name ?? "" })).sort((a, b) => place(a.id) - place(b.id));
	}
	/** Whether it has a team chat, where what it does is seen too. Oohki's own Bots have none any more. */
	#talk(bot: string): boolean { return this.bots.chiefOf(bot) !== this.bot; }
	#leads(bot: string): boolean { return this.bots.chiefOf(bot) === bot; }
	/** Another chief, who can do all that the first can, for the Bots it will have. */
	makeTeam({ name, chief, colour }: { readonly name: string; readonly chief: string; readonly colour: Colour }, model?: PageModel): PageTeam["id"] {
		const face = this.#seemly({ name: chief, does: "", colour }), id = this.#idFor(face.name);
		this.bots.create({ id, name: face.name, role: CHIEF.role, team: id });
		this.#keep({ ...this.#settings, teams: [...this.teams.filter((x) => x.id !== id), { id, name: oneLine(name, 30) }], looks: { ...this.#settings.looks, [id]: { job: face.name, does: "", colour: face.colour } }, ...(model ? { models: { ...this.#settings.models, [id]: model } } : {}) });
		this.#changed(id);
		return id;
	}
	nameTeam(id: string, name: string): void { this.#keep({ ...this.#settings, teams: this.teams.map((x) => x.id === id ? { id, name: oneLine(name, 30) } : x) }); this.bots.chiefsChanged(id); }

	/** The chiefs first, the oldest of them before the others, and the other Bots by name. */
	faces(): PageWho[] {
		const { chiefs } = this.bots, order = this.teams.map((x) => x.id), place = ({ id }: PageWho): number => chiefs.includes(id) ? order.indexOf(id) : order.length;
		return this.bots.list().map((b) => this.who(b.id)).sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name));
	}

	all(limit: number): PageBot[] { return this.faces().map((f) => ({ ...f, holds: this.holds(f.id), works: this.running(f.id), ...this.page(f.id, limit) })); }

	hire({ job = "", team = this.bot, ...face }: Omit<PageFace, "id" | "job"> & { readonly job?: string; readonly team?: string }, model?: PageModel): PageWho {
		const { name, does, colour } = this.#seemly({ ...face, name: face.name.trim() || job }, team), made = oneLine(job, 30) || name, id = this.#idFor(made);
		this.bots.create({ id, name, role: roleOf(does, made === name ? "" : made), team });
		this.#keep({ ...this.#settings, looks: { ...this.#settings.looks, [id]: { job: made, does, colour } }, ...(model ? { models: { ...this.#settings.models, [id]: model } } : {}) });
		this.#changed(id);
		return this.who(id);
	}
	/** With a chief its whole team goes. Who went, the chief last: nobody while one of them is at work. */
	dismiss(id: string): readonly string[] {
		const its = this.#leads(id) ? this.faces().filter((f) => f.team === id).map((f) => f.id) : [id];
		return its.some((bot) => this.works.of(bot).length) ? [] : this.bots.dismiss(id);
	}
	#idFor(name: string): string {
		const plain = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "bot";
		let id = plain;
		for (let n = 2; !this.bots.isFree(id); n++) id = `${plain}-${n}`;
		return id;
	}
	/** One line for the name, no more than fits, that nobody else in its team has: a Bot is called by it. No two chiefs have one name
	 *  either, or the person could not tell their teams apart. And a colour there is. `team`: absent for one that is to be a chief. */
	#seemly({ name, does, colour }: Omit<PageFace, "id" | "job">, team?: string, now?: PageWho): Omit<PageFace, "id" | "job"> {
		const called = oneLine(name.replace(/^[\s@]+/, ""), 30), leads = team === undefined || team === now?.id, clash = (id: string): boolean => this.bots.chiefOf(id) === team || leads && this.#leads(id), same = (a: string): boolean => a.toLowerCase() === called.toLowerCase();
		if (!called) throw new NotABotError("A Bot needs a name.");
		if (!COLOURS.includes(colour as Colour)) throw new NotABotError("There is no such colour.");
		// Two that had one name before this was looked at keep it until one of them gets another.
		if (!(now && same(now.name)) && this.bots.list().some((b) => b.id !== now?.id && same(b.name) && clash(b.id))) throw new NotABotError(`There is a Bot called ${called} already.`);
		return { name: called, does: oneLine(does, 400), colour };
	}
	#changed(id: string): void { for (const n of this.#newcomers) n(this.who(id)); }
	/** Told of every new Bot, for the chief finds some too, and of one that runs on something else because the chief was told so. */
	watchHired(newcomer: (bot: PageWho) => void): () => void { this.#newcomers.add(newcomer); return () => { this.#newcomers.delete(newcomer); }; }
	/** The colours that the next Bots of a team get, one after another: those that nobody there has yet, then all of them again. */
	#free(chief: string, n = 1): Colour[] {
		const all = COLOURS.filter((c) => c !== "ink"), there = this.faces().filter((f) => f.team === chief), taken = new Set(there.map((f) => f.colour)), free = all.filter((c) => !taken.has(c)), { length } = there;
		return Array.from({ length: n }, (_, i) => free[i] ?? all[(length + i) % all.length]!);
	}

	/** Its job stays what it is. Without a name it is called by that. */
	change(face: Omit<PageFace, "job">): PageWho {
		const now = this.who(face.id), { job } = now, { name, does, colour } = this.#seemly({ ...face, name: face.name.trim() || job }, now.team, now), role = this.#leads(face.id) ? CHIEF.role : roleOf(does, job === name ? "" : job);
		if (now.name !== name || this.bots.list().find((b) => b.id === face.id)!.role !== role) this.bots.change(face.id, { name, role });
		this.#keep({ ...this.#settings, looks: { ...this.#settings.looks, [face.id]: { job, does, colour } } });
		return this.who(face.id);
	}

	/** Where something was said, the newest first. */
	find(text: string, most: number): PageFound[] {
		const wanted = text.trim().toLowerCase();
		if (!wanted) return [];
		return this.bots.list().flatMap(({ id }) => this.bots.turns(id).flatMap((t) => ([[t.news === undefined ? t.said : "", false], ...(t.meanwhile ?? []).map((m) => [m.said, false] as const), [t.reply, true]] as const).flatMap(([text, byBot]): PageFound[] => {
			// One line, without the marks of a list or a heading: it is read in a row of the list.
			const said = text.replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim(), at = said.toLowerCase().indexOf(wanted), from = at < 24 ? 0 : said.lastIndexOf(" ", at - 12) + 1;
			return at < 0 ? [] : [{ bot: id, line: t.id, at: t.at, byBot, text: `${from ? "\u2026" : ""}${said.slice(from, at + 120)}` }];
		}))).sort((a, b) => b.line - a.line).slice(0, most);
	}

	/** Of every Bot that has none of its own. */
	get model(): PageModel | null { return shown(this.#settings.model); }
	/** Where models come from now. The programs are among them without being connected: the person has signed in there. */
	get providers(): PageProvider[] {
		const troubled = (account: string): Pick<PageProvider, "problem"> => { const problem = this.#troubles.get(account); return problem ? { problem } : {}; };
		return [
			...this.#runners.map((r) => ({ source: r.id, name: r.name, program: true as const, models: this.#offered(r), ...troubled(r.id) })),
			...(this.#settings.providers ?? []).map(({ source, address, models }) => { const place = placeOf(source, address); return { source, ...(address === undefined ? {} : { address }), name: nameOf(place), models: models.map(({ id, name }) => ({ id, ...(name ? { name } : {}) })), ...troubled(place.account) }; }),
		];
	}
	/** Said again when something about them is another. */
	async #telling(what: () => unknown): Promise<void> {
		const before = JSON.stringify(this.providers);
		await what();
		if (JSON.stringify(this.providers) !== before) for (const w of this.#choosers) w();
	}
	watchProviders(w: () => void): () => void { this.#choosers.add(w); return () => { this.#choosers.delete(w); }; }
	#runner(source: string): Runner | undefined { return this.#runners.find((r) => r.id === source); }
	#offered({ id, first }: Runner): readonly Model[] { return this.#offers.get(id) ?? first; }
	/** Another version of a program has other models. */
	async #ask(): Promise<void> {
		await Promise.all(this.#runners.map(async (r) => {
			const now = await r.models().catch(() => undefined);
			await this.#telling(() => { if (now) this.#offers.set(r.id, now); });
		}));
	}
	/** Asks each of them again what it has. */
	async lookAtModels(): Promise<void> {
		const troubled = (account: string, { code, message }: { readonly code?: string; readonly message?: string } = {}): Promise<void> => this.#telling(() => { if (code && message) this.#troubles.set(account, { code, message }); else this.#troubles.delete(account); });
		await Promise.all([
			this.#ask(), ...this.#runners.map((r) => r.trouble().then((trouble) => troubled(r.id, trouble))),
			...(this.#settings.providers ?? []).map(async ({ source, address }) => {
				const place = placeOf(source, address);
				try { const models = await listModels(place, await this.#keys.get(place.account)); if (this.#at(place)) await this.#telling(() => { this.#troubles.delete(place.account); this.#provided(place, models); }); } catch (e) { if (!(e instanceof ModelError)) throw e; await troubled(place.account, e); }
			}),
		]);
	}
	#at({ account }: Place): Provided | undefined { return this.#settings.providers?.find((p) => placeOf(p.source, p.address).account === account); }
	#provided(place: Place, models: readonly Listed[]): void {
		const now = { ...by(place), models }, { providers = [] } = this.#settings, had = this.#at(place);
		this.#keep({ ...this.#settings, providers: had ? providers.map((p) => p === had ? now : p) : [...providers, now] });
	}
	/** Connects one, or gives it another key: once it is sure that it answers, and that the key is good. */
	async provide(source: string, address: string | undefined, key: string | undefined): Promise<void> {
		const place = placeOf(source, address), given = clean(key), models = await listModels(place, given ?? await this.#keys.get(place.account));
		if (given) await this.#keys.set(place.account, given);
		await this.#telling(() => { this.#troubles.delete(place.account); this.#provided(place, models); });
	}
	/** Takes one away, with its key. Returns the Bots that ran on it: they go on with what the others use. */
	async withdraw(source: string, address: string | undefined): Promise<string[]> {
		const place = placeOf(source, address), its = (m: PageModel | null | undefined): boolean => !!m && !isProgram(m.source) && placeOf(m.source, m.address).account === place.account;
		if (its(this.#settings.model)) throw new ModelError("in_use", "The default runs on it. Choose another default first.");
		await this.#keys.remove(place.account);
		const { providers = [], models = {}, cast = {}, picks = {} } = this.#settings, had = this.#at(place), left = (of: By<PageModel>): By<PageModel> => Object.fromEntries(Object.entries(of).filter(([, m]) => !its(m)));
		await this.#telling(() => {
			this.#troubles.delete(place.account);
			this.#change({
				...this.#settings, providers: providers.filter((p) => p !== had), models: left(models), cast: Object.fromEntries(Object.entries(cast).map(([team, of]) => [team, left(of)])),
				picks: Object.fromEntries(Object.entries(picks).map(([chief, { card, of }]) => [chief, { card, of: Object.fromEntries(Object.entries(of).map(([name, m]) => [name, its(m) ? null : m])) }])),
			});
		});
		return Object.keys(models).filter((bot) => its(models[bot]) && this.bots.list().some((b) => b.id === bot));
	}
	#chosen(bot: string): PageModel | undefined { return this.#settings.models?.[bot] ?? this.#settings.model; }
	/** What its service says of it, if it says anything. */
	#listed(place: Place, model: string): Listed { return this.#at(place)?.models.find((m) => m.id === model) ?? { id: model }; }

	/** Whether every site is open to every Bot, without a card for each: until the person shuts it. What is on this computer or in its network is not a site. */
	get web(): boolean { return this.#settings.web !== false; }
	/** What waits for a site when it is opened goes on. */
	async openWeb(on: boolean): Promise<void> {
		this.#keep({ ...this.#settings, web: on });
		if (on) { this.works.webOpened(); await this.bots.webOpened(); }
	}

	holds(bot: string): PageHolds {
		return { kept: this.bots.facts(bot).map(({ n, quote, note, said }) => ({ n, quote, ...(note ? { note } : {}), said, ...(isShared(n) ? { all: true as const } : {}) })), open: this.bots.opened(bot).map((d) => this.bots.place(bot, d).shown), sites: this.bots.sites(bot), uploads: this.uploads.open(bot), services: this.services.open(bot), times: this.#times(bot) };
	}

	#times(bot: string): PageTime[] {
		const { times } = this.bots;
		return times.of(bot).map((s) => {
			const { id, title, task } = s, next = times.coming(s);
			return { id, title, task, ...whenOf(s), ...(s.watch === null ? {} : { command: s.watch, ...(isBlind(s) ? { blind: true as const } : {}) }), paused: s.state === "paused", ...(s.chat && this.#talk(bot) ? { chat: true } : {}), ...(next === undefined ? {} : { next }), runs: times.runs(id).map(({ line, at, state, quiet }) => ({ line, at, state, quiet })) };
		});
	}

	async #connect(bot: string, stretch: { readonly id: string; readonly at: number }): Promise<Connection> {
		const chosen = this.#chosen(bot);
		if (!chosen) throw new NoModelError();
		if (isProgram(chosen.source)) {
			const runner = this.#runner(chosen.source);
			if (!runner) throw new NoModelError("The program it runs on cannot be used here.");
			return { model: chosen.model, windowTokens: 200_000, ...runner.talk(stretch, this.bots.placeOf(bot), chosen.model, chosen.effort, () => this.skills.all) };
		}
		const place = placeOf(chosen.source, chosen.address), listed = this.#listed(place, chosen.model), key = await this.#keys.get(place.account);
		if (!key && place.source.key === "needed") throw new NoModelError("The key for this model is not in the keychain.");
		// Not the stretch's own name: that has the Bot's in it.
		const made = connection(place, listed, key, createHmac("sha256", this.token).update(stretch.id).digest("hex").slice(0, 32));
		return isFree(place) ? made : { ...made, ...this.spending.before({ bot, model: chosen.model, provider: made.provider!, listed: listed.price }, made.adapter!) };
	}

	/** One that the chief finds. What was chosen for it on the card of a goal holds from its first line on. */
	#cast({ name, does, model: named, effort }: Pick<PageFace, "name" | "does"> & Words, team: string): ReturnType<Bots["list"]>[number] {
		const { [name.toLowerCase()]: chosen, ...cast } = this.#settings.cast?.[team] ?? {}, said = named || effort ? this.#meant(undefined, { model: named || undefined, effort: effort || undefined }) : undefined, model = chosen ?? (typeof said === "object" ? said : undefined), { id } = this.hire({ name, does, colour: this.#free(team)[0]!, team }, model);
		if (chosen) this.#keep({ ...this.#settings, cast: { ...this.#settings.cast, [team]: cast } });
		return this.bots.list().find((b) => b.id === id)!;
	}
	/** What the chief was told for a Bot, of what is connected. */
	#meant(bot: string | undefined, words: Words): PageModel | string {
		return meant(words, bot === undefined ? this.#settings.model : this.#chosen(bot), this.providers.flatMap(({ source, address, name, program, models }) => models.map((offer) => ({ runs: { source, model: offer.id, ...(address === undefined ? {} : { address }) }, offer, of: program && name }))));
	}
	/** For a chief: the person says what a Bot runs on, and need not look for where that is chosen. */
	#puts(chief: string): BotTool {
		return {
			tool: defineTool<{ bot?: string } & Words>({
				name: "set_model", description: "Change what one of the Bots runs on, or you yourself, when the person says so. It holds from its next line on.",
				parameters: { type: "object", required: ["bot"], additionalProperties: false, properties: { bot: { type: "string", description: "Its name." }, ...RUNS } },
				idempotent: true,
				execute: async ({ bot, model, effort }) => {
					const no = (content: string) => ({ content, isError: true, errorKind: "precondition" as const }), id = this.bots.teamOf(chief)!.find(bot)?.id;
					if (id === undefined) return no(`There is no Bot "${String(bot ?? "").slice(0, 60)}".`);
					if (!model && !effort) return no("Say which model, or how hard it thinks.");
					const runs = this.#meant(id, { model: model || undefined, effort: effort || undefined });
					if (typeof runs === "string") return no(runs);
					this.#choose(runs, id);
					this.#changed(id);
					const runner = this.#runner(runs.source), name = runner && this.#offered(runner).find((o) => o.id === runs.model)?.name;
					return { content: `${this.who(id).name} runs on ${name ?? runs.model}${runs.effort ? `, effort ${runs.effort},` : ""} from its next line on.`, isError: false };
				},
			}),
			asks: () => false,
		};
	}

	/** A goal's card that waits for the person, and the line it is in. */
	#waiting(bot: string, card: string): { readonly line: number; readonly plan: Plan } | undefined {
		for (const { id, steps } of this.bots.turns(bot, { limit: PENDING })) for (const s of steps) if (s.card === card && s.tool === "begin_goal" && s.state === "waiting") { const plan = this.bots.teamOf(bot)!.plan(s.input); return typeof plan === "string" ? undefined : { line: id, plan }; }
		return undefined;
	}
	/** What one who is in on it has of its own after the yes: as the person chose it on the card, else as they told the chief, else as it is now. */
	#would(card: string | undefined, { name, bot, runs }: Plan["team"][number]): PageModel | null {
		const { picks = {}, models } = this.#settings, picked = Object.values(picks).find((p) => p.card === card)?.of[name.toLowerCase()];
		if (picked !== undefined) return picked;
		const said = runs && this.#meant(bot, runs);
		return (typeof said === "object" ? said : bot === undefined ? undefined : models?.[bot]) ?? null;
	}
	/** The card that a line is the answer to, as if they had pressed its button: when it says nothing but yes or no, and `card`, which
	 *  they had before them since they began to write, is the only one there and is of who it is said to. `team`: said in the chat of that one. */
	pressed(text: string, card: string | undefined, { bot, team }: { readonly bot: string; readonly team?: never } | { readonly bot?: never; readonly team: string }): { readonly bot: string; readonly line: number; readonly yes: boolean } | undefined {
		if (card === undefined) return undefined;
		const there = this.bots.list().filter((b) => team === undefined ? b.id === bot : this.bots.chiefOf(b.id) === team), to = team === undefined ? [] : named(text, there), who = team === undefined ? bot : to[0]?.id ?? team, yes = plainly(unnamed(text, to));
		if (yes === undefined || to.length > 1) return undefined;
		const open = there.flatMap(({ id }) => { const line = this.bots.lineOf(id), here = line !== undefined && (team === undefined || this.bots.inChat(line)); return [...(here ? this.bots.turn(line)!.steps.flatMap((s) => s.card ? [{ bot: id, line, card: s.card }] : []) : []), ...this.running(id).flatMap((w) => team === undefined || w.chat ? w.asks.map(() => undefined) : [])]; });
		return open.length === 1 && open[0]?.card === card && open[0].bot === who ? { bot: who, line: open[0].line, yes } : undefined;
	}
	/** Answer a card. Returns which Bots run on something else with it. Undefined: the answer came too late. */
	async answer(bot: string, card: string, yes: boolean): Promise<string[] | undefined> {
		const cast = (of: By<PageModel>): void => { if (team.length) this.#keep({ ...this.#settings, cast: { ...this.#settings.cast, [bot]: of } }); }, had = this.#settings.cast?.[bot] ?? {}, team = (yes ? this.#waiting(bot, card)?.plan.team ?? [] : []).map((b) => ({ ...b, would: this.#would(card, b) }));
		// Written down first: one that the goal makes gets it when it is made, also after a crash.
		cast(Object.fromEntries(team.flatMap((b) => b.would && b.bot === undefined ? [[b.name.toLowerCase(), b.would]] : [])));
		if (!await this.bots.answer(bot, card, yes)) { cast(had); return undefined; }
		const { [bot]: picked, ...picks } = this.#settings.picks ?? {};
		if (picked?.card === card) this.#keep({ ...this.#settings, picks });
		return team.flatMap((b) => {
			if (b.bot === undefined || JSON.stringify(shown(b.would)) === JSON.stringify(shown(this.#settings.models?.[b.bot]))) return [];
			this.#choose(b.would ?? undefined, b.bot);
			return [b.bot];
		});
	}

	/** Yes to a card for an upload, and from now on to all into this repository: what waits for that in the team goes on. False: it does not wait any more. */
	async always(bot: string, card: string): Promise<boolean> {
		const team = this.bots.chiefOf(bot), waiting = () => this.bots.list().filter((b) => this.bots.chiefOf(b.id) === team).flatMap((b) => this.bots.turns(b.id, { limit: PENDING }).flatMap((x) => x.steps).flatMap((s) => s.card && s.tool === "upload" ? [{ bot: b.id, card: s.card, name: repoOf(String(s.input["to"])) }] : []));
		const name = waiting().find((w) => w.bot === bot && w.card === card)?.name;
		if (!name) return false;
		// First: what is called from here on is not asked for any more.
		this.uploads.turn(bot, name, true);
		// Of several in one line the next is put to them when the one before has its answer.
		for (let next; next = waiting().find((w) => w.name?.toLowerCase() === name.toLowerCase());) if (!await this.bots.answer(next.bot, next.card, true)) break;
		return true;
	}

	/** What was chosen, once it is sure that the place has it. A good key is kept. */
	async #known({ source, address, model, effort }: PageModel, key: string | undefined): Promise<PageModel> {
		const runner = this.#runner(source);
		if (runner) {
			// Whether it is there and signed in, too.
			const trouble = await runner.trouble(), offer = this.#offered(runner).find((o) => o.id === model);
			if (trouble) throw new ModelError(trouble.code, trouble.message);
			if (!offer) throw new ModelError("no_model", `There is no model "${model}" there.`);
			if (effort !== undefined && !offer.efforts.includes(effort)) throw new ModelError("no_effort", `${offer.name} does not know the effort "${effort}".`);
			return { source, model, ...(effort === undefined ? {} : { effort }) };
		}
		if (effort !== undefined) throw new ModelError("no_effort", "How hard it thinks cannot be chosen there.");
		const place = placeOf(source, address), id = model.trim();
		if (!id) throw new ModelError("no_model", "Choose a model.");
		const there = (): boolean => !!this.#at(place)?.models.some((m) => m.id === id);
		if (key || !there()) await this.provide(source, address, key);
		if (!there()) throw new ModelError("no_model", `There is no model "${id}" there.`);
		return { ...by(place), model: id };
	}
	/** Returns the line of the card, when it is for one on a card. */
	async connect(model: PageModel, key?: string, whom: For = {}): Promise<number | undefined> { return this.#set(await this.#known(model, key), whom); }
	/** What the others use. */
	share(whom: For): number | undefined { return this.#set(undefined, whom); }
	#set(model: PageModel | undefined, { bot, card, name = "" }: For): number | undefined {
		if (card === undefined) { this.#choose(model, bot); return undefined; }
		const chief = bot ?? this.bot, waits = this.#waiting(chief, card), { picks } = this.#settings, before = picks?.[chief], who = name.toLowerCase();
		if (!waits?.plan.team.some((b) => b.name.toLowerCase() === who)) throw new ModelError("late", "This card does not wait any more.");
		this.#keep({ ...this.#settings, picks: { ...picks, [chief]: { card, of: { ...(before?.card === card ? before.of : {}), [who]: model ?? null } } } });
		return waits.line;
	}

	/** Undefined for a Bot: what the others use. */
	#choose(model: PageModel | undefined, bot?: string): void {
		const { [bot ?? ""]: _, ...others } = this.#settings.models ?? {};
		this.#change(bot === undefined ? { ...this.#settings, ...(model ? { model } : {}) } : { ...this.#settings, models: { ...others, ...(model ? { [bot]: model } : {}) } });
	}
	/** Some of them run on something else with it. */
	#change(settings: Settings): void {
		const before = new Map(this.bots.list().map(({ id }) => [id, this.#chosen(id)?.source]));
		this.#keep(settings);
		// A program remembers what it was told, and nothing of what was said to another one or to a model meanwhile.
		this.bots.reconnected([...before].flatMap(([id, was]) => { const now = this.#chosen(id)?.source; return was !== now && [was, now].some((s) => s !== undefined && isProgram(s)) ? [id] : []; }));
	}

	get money(): PageMoney {
		const used = this.bots.list().flatMap((b) => this.#chosen(b.id) ?? []).filter((c) => { if (isProgram(c.source)) return false; const place = placeOf(c.source, c.address); return !isPriced(c.model) && !isFree(place) && !this.#listed(place, c.model).price; });
		return { ...this.spending.sum, limits: this.spending.limits, guessed: [...new Set(used.map((c) => c.model))] };
	}
	/** What had stopped at the limit goes on when there is room again. */
	limit(limits: Limits): void {
		this.#keep({ ...this.#settings, limits });
		this.spending.limits = limits;
		if (!this.spending.over) for (const { id } of this.bots.list()) if (this.bots.turns(id, { limit: PENDING }).some((t) => t.state === "failed" && t.problem?.code.startsWith("spent_"))) this.bots.retry(id);
	}

	/** What may be taken from now on is looked at at once. */
	allow(room: RoomLimits): void {
		this.#keep({ ...this.#settings, room });
		this.room.limits = room;
		this.room.changed();
	}

	/** Newest `limit` turns, or those before a line. */
	page(bot: string, limit: number, before?: number): { turns: PageTurn[]; more: boolean } {
		const turns = this.bots.turns(bot, { limit: limit + 1, before, receipts: true });
		return { turns: turns.slice(-limit).map((t) => this.show(bot, t)), more: turns.length > limit };
	}

	#work(w: Work): PageWork {
		const { id, title, ground, state, halted, begun, ended, says, problem, used, changed } = w, harness = this.#harnesses.find((h) => h.id === w.by);
		return {
			id, title, ground, state, begun, by: harness?.name ?? w.by, folder: this.bots.place(w.bot, w.folder).shown, ...(halted ? { halted } : {}), ...(ended === undefined ? {} : { ended }), ...(says ? { says } : {}), ...(problem ? { problem } : {}), ...(used ? { used } : {}), ...(changed ? { changed } : {}),
			...(w.line !== undefined && this.#talk(w.bot) && this.bots.inChat(w.line) ? { chat: true } : {}), ...(w.copy ? { branch: w.copy.branch } : {}), ...(harness && w.session ? { byHand: `cd '${w.place.replaceAll("'", "'\\''")}' && ${harness.byHand(w.session)}` } : {}),
		};
	}
	running(bot: string): PageRunning[] { return this.works.of(bot).map((w) => ({ ...this.#work(w), doing: w.doing, asks: w.asks })); }
	/** What a waiting card to hand work over would mean. Null when it could not be begun. */
	async look(bot: string, line: number, step: number): Promise<Before | null> {
		const card = this.bots.botOf(line) === bot ? this.bots.turn(line)?.steps.find((s) => s.id === step && s.card && s.tool === "hand_over") : undefined, look = card && await this.works.look(bot, card.input);
		const goal = look && this.bots.teamOf(bot)!.shared(bot).find((s) => look.place === s.dir || look.place.startsWith(s.dir + path.sep));
		return look ? { ...look, place: this.bots.place(bot, look.place).shown, ...(goal ? { together: goal.name } : {}) } : null;
	}
	/** Show the person where the skills are, so that they can put one there. */
	showSkills(): boolean {
		if (!this.reveal) return false;
		fs.mkdirSync(this.skills.folder, { recursive: true, mode: 0o700 });
		this.reveal(this.skills.folder);
		return true;
	}
	/** Show the person where a work is done. */
	showWork(bot: string, id: number): boolean {
		const w = this.works.get(id);
		if (!this.reveal || w?.bot !== bot || !fs.existsSync(w.place)) return false;
		this.reveal(w.place);
		return true;
	}

	// ---- what they do together ---------------------------------------------------

	/** Only for what has a number of its own: any team finds that. */
	get #team(): Team { return this.bots.team!; }
	/** Who began a goal and leads it. */
	#leader(goal: Goal): string { return this.bots.botOf(goal.line)!; }
	/** Also of one that was let go. */
	#hand(bot: string): PageHand { return { bot, name: this.bots.nameOf(bot), colour: this.#settings.looks?.[bot]?.colour ?? (bot === this.bot ? "ink" : "blue") }; }
	/** Where a task began to be worked on. That does not change. */
	readonly #begun = new Map<number, number>();
	#task(t: Task, says = false): PageTask {
		const known = t.state === "open" ? undefined : this.#begun.get(t.id);
		const said = says && t.says ? { says: t.says, ...this.#named(t.bot, t.says, t.goal) } : {};
		if (known !== undefined) return { ...this.#hand(t.bot), id: t.id, title: t.title, state: t.state as PageTask["state"], line: known, ...said };
		const lines = this.#team.linesOf(t.id), turns = t.state === "open" ? lines.map((l) => this.bots.turn(l.id)) : [], states = turns.map((x) => x?.state), asked = t.state === "open" && this.works.of(t.bot).some((w) => w.asks.length && lines.some((l) => l.id === w.line));
		const state = t.state !== "open" ? t.state : asked || states.includes("waiting") ? "waiting" : states.includes("failed") ? "failed" : states.every((s) => s === "queued") ? "queued" : "working", line = lines[0]?.id, problem = state === "failed" ? turns.find((x) => x?.state === "failed")?.problem : undefined;
		if (line !== undefined) this.#begun.set(t.id, line);
		return { ...this.#hand(t.bot), id: t.id, title: t.title, state, ...(line === undefined ? {} : { line }), ...(problem === undefined ? {} : { problem: problem.code, ...(problem.again === undefined ? {} : { again: problem.again }) }), ...said };
	}
	#goal(g: Goal): PageGoal {
		const { id, title, what, doneWhen, state, line, at, until, endedAt } = g, tasks = this.#team.tasksFor(id), chief = this.#leader(g), comes = this.bots.teamOf(chief)!.comes(g);
		return { id, title, what, doneWhen, state, line, at, most: mostOf(g), until, ...(endedAt === null ? {} : { endedAt }), rests: this.bots.teamOf(chief)!.rests(g), aside: this.bots.teamOf(chief)!.isAside(g), ...(comes ? { comes } : {}), chief, used: this.#team.used(g), team: g.team, folders: g.folders.map((f) => this.bots.place(chief, f).shown), sites: g.sites, tasks: tasks.map((t) => this.#task(t)), questions: state === "open" ? this.#team.questions(id).map(({ id, ask, note, choices }) => ({ id, ask, note, choices })) : [] };
	}
	goals(): PageGoal[] { return this.bots.chiefs.flatMap((chief) => { const all = this.bots.teamOf(chief)!.goals(), over = all.filter((g) => g.state !== "open").slice(-ENDED); return all.filter((g) => g.state === "open" || over.includes(g)).map((g) => this.#goal(g)); }); }
	/** Newest `limit` of what is said in a team's chat, or those before one of it, with the work that was done between them. */
	chat(limit: number, before?: number, team = this.bot): PageChat {
		const all = this.bots.posts({ team, limit: limit + 1, before, kinds: SAID }), more = all.length > limit, said = all.slice(-limit), works = this.bots.posts({ team, before, after: more ? said[0]!.id : 0, kinds: ["report"] });
		const from = [0, ...said.map((p) => p.id)], between = from.map((id, i) => works.filter((w) => w.id > id && w.id < (from[i + 1] ?? Infinity)));
		return { posts: between.flatMap((some, i) => [...(i ? [this.post(said[i - 1]!) ?? []].flat() : []), ...(some.length ? [this.#done(some)] : [])]), more };
	}
	/** What was done between the same two things said as this. */
	#beside({ id, team }: Post): Post[] {
		const after = this.bots.posts({ team, before: id, limit: 1, kinds: SAID })[0]?.id, before = this.bots.posts({ team, after: id, kinds: SAID })[0]?.id;
		return this.bots.posts({ team, after, before, kinds: ["report"] });
	}
	/** It has the number of its first and keeps it, however much is added. */
	#done(some: readonly Post[]): PagePost {
		const { id, at } = some[0]!, tasks = some.map((p) => this.#team.task(p.what)!), done = tasks.filter((x) => x.state === "done").length;
		return { id, at, kind: "work", last: some.at(-1)!.at, done, left: tasks.length - done, by: [...new Set(tasks.map((x) => x.bot))].map((b) => this.#hand(b)) };
	}
	/** What one of these is made of, the latest first. */
	pieces(post: number): PageTask[] {
		const [p] = this.bots.posts({ after: post - 1, before: post + 1, kinds: ["report"] });
		return p ? this.#beside(p).reverse().map((x) => this.#task(this.#team.task(x.what)!)) : [];
	}
	/** Undefined when what was said was taken back, and for what was only given: who is at what is seen with each Bot. */
	post(post: Post): PagePost | undefined {
		const { id, at, kind, what, by } = post, said = kind === "said" ? this.bots.saidAt(id) : [], who = by === null ? undefined : this.#hand(by);
		if (kind === "said") { const goal = said.flatMap((l) => l.goal ?? [])[0]; return said.length ? { id, at, kind, text: said[0]!.text, ...sentWith(said[0]!.pictures), to: said.map((l) => ({ ...this.#hand(l.bot), line: l.line })), ...(goal === undefined ? {} : { goal: this.#team.goal(goal)!.title }) } : undefined; }
		if (kind === "answer") { const turn = this.bots.turn(what), text = this.bots.answerOf(what); if (!turn || text === undefined) return undefined; const timed = this.#timed(turn)?.timed; return { id, at, kind, by: who!, line: turn.readIn ?? what, text, ...this.#named(by!, text, this.#goalOf(turn.readIn === undefined ? turn.news : this.bots.turn(turn.readIn)!.news)), ...(turn.shows ? { shows: turn.shows } : {}), state: turn.readIn === undefined ? turn.state : "done", ...(timed ? { timed } : {}) }; }
		if (kind === "given") return undefined;
		if (kind === "report") return this.#done(this.#beside(post));
		const g = this.#team.goal(what)!;
		return kind === "begun" ? { id, at, kind, by: who!, title: g.title } : { id, at, kind, end: this.#end(g) };
	}
	#end(goal: Goal): PageEnd { const { id, title, state, doneWhen, checks } = goal, never = this.#team.questions(id).map(({ ask, note }) => ({ ask, note })); return { id, title, state, doneWhen, checks: checks ?? [], ...(never.length ? { unanswered: never } : {}), ...this.#named(this.#leader(goal), (checks ?? []).map((c) => `\`${c.file ?? ""}\``).join("\n"), id) }; }
	showGoal(id: number): boolean {
		const folder = this.#team.folder(id);
		if (!this.reveal || !this.#team.goal(id) || !fs.existsSync(folder)) return false;
		this.reveal(folder);
		return true;
	}
	/** The goal that a line of Oohki's was for. */
	#goalOf(news = ""): number | null { const [what, a, b] = news.split(" "); return (what === "task" ? this.#team.task(Number(a))?.goal : what === "tasks" || what === "still" ? Number(b) : (what === "goal" || what === "handed") && Number(a)) || null; }

	// ---- what they have made -----------------------------------------------------

	/** Where a Bot makes things: in the folder of the goal it is at, in its own, and in those of its other goals. */
	#folders(bot: string, goal: number | null = null): (Of & { readonly dir: string })[] {
		if (!this.bots.list().some((b) => b.id === bot)) return [];
		const goals = this.bots.teamOf(bot)!.goals().filter((g) => this.#leads(bot) || g.team.includes(bot)).reverse().map((g) => ({ goal: g.id, dir: this.#team.folder(g.id) }));
		return [...goals.filter((g) => g.goal === goal), { bot, dir: this.bots.filesOf(bot) }, ...goals.filter((g) => g.goal !== goal)];
	}
	readonly #siteOf: SiteOf = (folder) => this.#sites.of(folder);
	/** A Bot has opened a site of its own. The person can too from now on, if it is where they would look for it. */
	async #tried(bot: string, command: string, at: string, title: string): Promise<void> {
		const folder = await this.#serving.folderOf(bot);
		if (folder && this.bots.reaches(bot, folder)?.own) this.#sites.keep({ folder, bot, command, path: at, title });
	}
	/** As it can be done here. */
	#way({ how, site }: Pick<Found, "how" | "site">): Pick<PageFile, "how"> { const way = this.#openers[site ? "site" : how] ? how : this.#openers.folder && "folder"; return way ? { how: way } : {}; }
	/** The files that a Bot names, as far as they are there. */
	#named(bot: string, text: string, goal: number | null): { readonly names?: readonly PageNamed[] } {
		const places = text && Object.keys(this.#openers).length ? this.#folders(bot, goal) : [], names = places.length ? namesIn(text).flatMap((said) => this.#there(bot, said, goal, said, places) ?? []) : [];
		return names.length ? { names } : {};
	}
	/** A file by its name or its path, `said` as the person sees it. */
	#there(bot: string, name: string, goal: number | null, said: string, places = this.#folders(bot, goal)): PageNamed | undefined {
		for (const { dir, ...of } of places) { const f = find(dir, name, this.#siteOf); if (f) return { said, ...of, path: f.path, ...this.#way(f) }; }
		return undefined;
	}
	async made({ bot, goal }: Of): Promise<Answers["made"]> {
		const places = goal === undefined ? this.#folders(bot!) : this.#team.goal(goal) ? [{ goal, dir: this.#team.folder(goal) }] : [];
		const { made, papers, left } = sorted((await Promise.all(places.map(async ({ dir, ...of }) => (await thingsIn(dir, this.#siteOf)).map((thing) => ({ of, thing }))))).flat(), MADE);
		const one = (title: string, of: Of, thing: Thing): PageMade => ({ ...of, path: thing.path, title, at: thing.at, ...this.#way(thing) });
		return { made: made.map(({ title, of, thing }) => one(title, of, thing)), papers: papers.slice(0, PAPERS).map(({ of, thing }) => one(titleOf(thing), of, thing)), more: { made: left, papers: Math.max(0, papers.length - PAPERS) } };
	}
	/** As a phone lists it: for a goal, or whoever made it. */
	async things(goal?: number): Promise<Answers["things"]> {
		const goals = goal === undefined ? this.bots.chiefs.flatMap((id) => this.bots.teamOf(id)!.goals()) : [this.#team.goal(goal) ?? []].flat();
		const places = [...goals.map((g) => ({ of: { goal: g.id, by: this.#hand(this.#leader(g)), for: g.title }, dir: this.#team.folder(g.id) })), ...(goal === undefined ? this.bots.list().map(({ id }) => ({ of: { bot: id, by: this.#hand(id) }, dir: this.bots.filesOf(id) })) : [])];
		const { made, papers, left } = sorted((await Promise.all(places.map(async ({ dir, of }) => (await thingsIn(dir, this.#siteOf)).map((thing) => ({ of, thing }))))).flat(), MADE);
		const one = (title: string, of: Omit<PhoneMade, "path" | "title" | "at" | "kind">, thing: Thing): PhoneMade => ({ ...of, path: thing.path, title, at: thing.at, kind: thing.site ? "site" : thing.page ? "page" : "file" });
		return { made: made.map(({ title, of, thing }) => one(title, of, thing)), papers: papers.slice(0, PAPERS_FAR).map(({ of, thing }) => one(titleOf(thing), of, thing)), more: { made: left, papers: Math.max(0, papers.length - PAPERS_FAR) } };
	}
	/** By its real path. */
	#dirOf({ bot, goal }: Of): string | undefined {
		const dir = goal === undefined ? this.bots.list().some((b) => b.id === bot) ? this.bots.filesOf(bot!) : undefined : this.#team.goal(goal) && this.#team.folder(goal);
		return dir && fs.existsSync(dir) ? fs.realpathSync.native(dir) : undefined;
	}
	/** What a phone would open. Undefined: it is not there, or nothing for it. "site": it needs its server. */
	thing(of: Of, at: string): Answers["thing"] | "site" | undefined {
		const dir = this.#dirOf(of), found = dir && find(dir, at, this.#siteOf); if (!found) return undefined;
		if (found.site) return "site";
		const file = path.relative(dir!, found.full);
		return found.how === "folder" || fileIn(dir!, file) !== found.full ? undefined : { kind: found.how === "window" ? "page" : "file", path: file };
	}
	/** A file of what it has opened, by its real path. */
	fileOf(of: Of, at: string): string | undefined { const dir = this.#dirOf(of); return dir && fileIn(dir, at); }
	/** What they have sent. A page from somewhere else is shown where it is: only one that a Bot made is played. */
	openSent(name: string): Answers["openSent"] {
		const file = this.bots.fileSent(name), found = file === undefined ? undefined : find(path.dirname(file), path.basename(file)), does = found && this.#openers[found.how === "program" ? "program" : "folder"];
		does?.(file!);
		return { ok: !!does };
	}
	/** Whatever the page sends is looked for anew, in that folder only. */
	async open({ bot, goal }: Of, at: string): Promise<Answers["open"]> {
		const of = goal === undefined ? undefined : this.#team.goal(goal), dir = goal === undefined ? this.bots.filesOf(bot!) : of && this.#team.folder(goal), found = dir && find(dir, at, this.#siteOf), { how } = found ? this.#way(found) : {}, site = how === "window" && found ? found.site : undefined;
		if (!found || !how) return { ok: false };
		if (!site) { this.#openers[how]!(found.full); return { ok: true }; }
		try {
			// Its chief is in on every goal, also when the Bot that made it is no longer here.
			const begun = await this.#serving.open(site.folder, this.bots.list().some((b) => b.id === site.bot) ? site.bot : of ? this.#leader(of) : this.bot, site.command);
			void this.#openers.site!(new URL(site.path, begun).href, titleOf({ ...found, title: "", page: true, at: 0 })).then(() => this.#serving.close(site.folder, begun));
			return { ok: true };
		} catch (e) { return { ok: false, wrong: e instanceof Error ? e.message : String(e) }; }
	}

	/** What a line of Oohki's was about, when it was about a task or a goal: the person sees that, and not what the Bot was told. */
	#together(bot: string, news: string, { id, at, state }: Turn): Pick<PageTurn, "handed" | "receipt"> & { readonly state?: Turn["state"]; readonly said: string; readonly given?: PageGiven; readonly back?: readonly PageTask[]; readonly goes?: string; readonly byItself?: "alone" | "over"; readonly last?: true } | undefined {
		const [, what, first, how, second] = /^(task|tasks|goal) (\d+)(?: (?:(on|alone|over) )?(\d+))?$/.exec(news) ?? [], n = Number(first);
		if (what === "task") {
			const t = this.#team.task(n), goal = t?.goal ? this.#team.goal(t.goal)?.title : undefined, now = this.#team.insteadOf(n), moved = this.bots.handedFrom(n);
			return t && { said: t.title, given: { by: this.#hand(t.by), title: t.title, task: t.task, ...(goal ? { goal } : {}), ...(now ? { instead: this.bots.nameOf(now.bot) } : {}), ...(moved === undefined ? {} : { moved: this.bots.nameOf(moved) }) }, /** Its time was over. They did not stop it. */ ...(t.state === "limit" && state === "stopped" ? { state: "limit" } : {}) };
		}
		const receipt = /^receipt (\d+)$/.exec(news)?.[1], its = receipt === undefined ? undefined : this.bots.fateOf(Number(receipt));
		if (its) return { said: this.bots.handed(Number(receipt))!.title, receipt: { by: this.#hand(its.by), line: its.line, fate: its.fate } };
		const over = news.startsWith("handed ") ? this.bots.handed(id) : undefined;
		if (over) { const { by, title, task, files } = over, goal = this.#goalOf(news); return { said: title, handed: { by: this.#hand(by), title, task, ...(goal === null ? {} : { goal: this.#team.goal(goal)!.title }), files: files.flatMap((f) => this.#there(bot, f, goal, path.basename(f)) ?? []) } }; }
		if (what === "tasks") { const back = this.#team.tasksIn(n, Number(second) || null).filter((t) => t.by === bot).map((t) => this.#task(t, true)); return { said: back.map((t) => t.title).join(", "), back }; }
		// Some of them stood still then. What those came to is told in a line of its own.
		const some = /^still \d+ \d+ ([\d,]+)$/.exec(news)?.[1]?.split(",").flatMap((x) => this.#team.task(Number(x)) ?? []).map((t) => this.#task(t, t.endedAt !== null && t.endedAt <= at));
		if (some) return { said: some.map((t) => t.title).join(", "), back: some };
		const goal = what === "goal" ? this.#team.goal(n) : undefined, goes = goal?.title;
		return goes === undefined ? undefined : { said: goes, goes, ...(how === "alone" || how === "over" ? { byItself: how } : {}), ...(how === "alone" && this.bots.teamOf(bot)?.isLast(goal!, id) ? { last: true } : {}) };
	}
	/** A card to keep something has the sentence as it would be kept. */
	#quoted(bot: string, { tool, input, state }: Turn["steps"][number]): Pick<PageStep, "inLong"> & Partial<Pick<PageStep, "input">> {
		const said = tool === "remember" && state === "waiting" ? this.bots.sentence(bot, String(input["quote"])) : undefined;
		return said ? { input: { ...input, quote: said.whole }, ...(said.long ? { inLong: true } : {}) } : {};
	}
	/** What a card to begin a goal asks for, how one stood when it was ended, and what goes over to another team. */
	#aim(bot: string, { tool, input, state, card, execution }: Turn["steps"][number]): Pick<PageStep, "plan" | "ended" | "sets" | "watches" | "hands" | "back"> {
		if (tool === "give_task" && this.bots.chiefs.length > 1 && this.#leads(bot)) {
			const team = this.bots.teamOf(bot)!, parcel = card ? team.parcel(input) : undefined, to = card && team.goesTo(bot, input)?.id;
			if (to !== undefined && parcel && typeof parcel !== "string") return { hands: { to: this.#hand(to), title: parcel.title, task: parcel.task, ...(parcel.goal ? { goal: parcel.goal.title } : {}), files: parcel.files.map((f) => { const along = parcel.goal && path.relative(team.folder(parcel.goal.id), f); return along && !along.startsWith("..") ? along : this.bots.place(bot, f).shown; }) } };
			const gone = state === "done" && execution ? this.bots.handedIn(execution) : undefined, what = gone && this.bots.handed(gone.line);
			const its = gone && what?.line !== undefined ? this.bots.fateOf(gone.line) : undefined;
			return gone && what ? { hands: { to: this.#hand(gone.bot), line: gone.line, ...(its ? { fate: its.fate } : {}), title: what.title, task: what.task, files: what.files.map((f) => path.basename(f)) } } : {};
		}
		if (tool === "schedule" && state === "waiting") {
			const plan = this.bots.times.plan(bot, input);
			if (typeof plan === "string") return {};
			const { title, task, next, watch, was } = plan, all = { title, task, ...whenOf(plan), ...(was ? { was: whenOf(was) } : {}) }, prints = watch === null ? undefined : this.bots.times.printed(bot, watch);
			return watch === null ? { sets: { ...all, next } } : { watches: { ...all, command: watch, ...(prints === undefined ? {} : { prints }) } };
		}
		const back = tool === "schedule" && state === "done" && execution ? this.bots.times.setIn(execution) : undefined;
		if (back) { const { schedule: { id, title, state }, at } = back; return { back: { id, title, at, state } }; }
		if (tool === "begin_goal" && state === "waiting") {
			const team = this.bots.teamOf(bot)!, plan = team.plan(input);
			if (typeof plan === "string") return {};
			const colours = this.#free(bot, plan.team.length), open = team.goals().filter((g) => g.state === "open"), instead = open.find((g) => g.id === plan.instead?.id), beside = open.filter((g) => g !== instead).map((g) => g.title);
			return { plan: { ...(instead ? { instead: instead.title } : {}), ...(beside.length ? { beside } : {}), title: plan.title, what: plan.what, doneWhen: plan.doneWhen, most: mostFor(plan), hours: plan.hours, sites: plan.sites, folders: plan.folders.map((f) => this.bots.place(bot, f).shown), team: plan.team.map((b) => { const { name, does, bot } = b, own = shown(this.#would(card, b)); return { name, job: bot === undefined ? name : this.who(bot).job, does, colour: bot === undefined ? colours.shift()! : this.who(bot).colour, fresh: !bot, ...(own ? { model: own } : {}) }; }) } };
		}
		const g = tool === "end_goal" && state === "done" ? this.#team.goalCalled(input["goal"]) : undefined;
		return g?.checks ? { ended: this.#end(g) } : {};
	}

	/** Where a step that has ended was. To find that out the disk is asked, and a line that goes on for hours is shown at every word. */
	readonly #were = new Map<string, Partial<PageStep>>();
	#placed(bot: string, line: number, step: Turn["steps"][number]): Partial<PageStep> {
		if (!(PLACED.has(step.tool) || step.tool === "run" || step.tool === "xcode") || step.state === "running" || step.state === "waiting") return this.#places(bot, step);
		const key = `${line} ${step.id}`, known = this.#were.get(key);
		if (known) return known;
		const at = this.#places(bot, step);
		if (this.#were.size >= WERE) this.#were.delete(this.#were.keys().next().value!);
		this.#were.set(key, at);
		return at;
	}
	/** What a step would touch, in the person's words for it. */
	#places(bot: string, { tool, input, state }: Turn["steps"][number]): Partial<PageStep> {
		if (tool === "read_page" && typeof input["url"] === "string") {
			const site = siteOf(input["url"]);
			return { place: input["url"].replace(/^https?:\/\//i, ""), ...(site ? { site } : {}) };
		}
		if (tool === "hand_over" || tool === "begin_goal") return { place: String(input["title"] ?? "") };
		if (tool === "set_model") return { place: [`${String(input["bot"] ?? "")}:`, input["model"], input["effort"]].filter(Boolean).join(" ") };
		if (tool === "give_task") return { place: `${String(input["to"] ?? "")}: ${String(input["title"] ?? "")}` };
		if (tool === "schedule") return { place: String(input["title"] ?? this.bots.times.get(Number(input["number"]))?.title ?? "") };
		if (tool === "upload") { const name = repoOf(String(input["to"] ?? "")) ?? String(input["to"] ?? ""), repo = state === "waiting" ? this.uploads.known(name) : undefined; return { place: name, ...(repo ? { isPublic: !repo.isPrivate } : {}) }; }
		if (tool === "see_service") return { place: String(input["service"] ?? "") };
		if (tool === "use_service") return { place: `${String(input["service"] ?? "")}: ${String(input["tool"] ?? "")}`, ...(state === "waiting" && this.services.isFirst(bot, input) ? { first: true } : {}) };
		if (tool === "read_skill" || tool === "keep_skill") { const name = String(input["name"] ?? ""); return { place: name, ...(tool === "keep_skill" && state === "waiting" && this.skills.has(name) ? { replaces: true } : {}) }; }
		if (tool === "ask_person") return { place: String(input["question"] ?? "") };
		if (tool === "close_question") return { place: this.bots.question(Number(input["question"])) ?? "" };
		// By their names: the person has never seen the numbers.
		if (tool === "stop_task" && Array.isArray(input["what"]) && input["what"].length && !input["what"].some((w) => /^\s*all\s*$/i.test(String(w)))) return { place: input["what"].map((w) => { const [, kind, id] = /^(task|work) (\d+)$/i.exec(String(w).trim()) ?? []; return (kind?.toLowerCase() === "task" ? this.#team.task(Number(id))?.title : this.works.get(Number(id))?.title) ?? String(w); }).join(", ") };
		if (tool === "hire_bot") return { place: String(input["name"] ?? ""), ...(input["team"] ? { leads: String(input["team"]) } : {}) };
		if (tool === "end_goal") return { place: this.#team.goalCalled(input["goal"])?.title ?? "" };
		// What a program does beside files and commands.
		const about = OF_PROGRAMS[tool];
		if (about) return { place: String(input[about] ?? "") };
		const changes = tool === "run" && Array.isArray(input["changes"]) ? input["changes"].map((p) => this.bots.place(bot, String(p)).shown) : [];
		if (changes.length) return { changes };
		if (!PLACED.has(tool) || typeof input["path"] !== "string") return {};
		const { full, shown, folder } = this.bots.place(bot, input["path"]), opens = state === "waiting" && (tool === "read_file" || tool === "open_folder");
		return { place: shown, ...(opens ? { folder } : {}), ...(tool === "write_file" && state === "waiting" && fs.existsSync(full) ? { replaces: true } : {}) };
	}

	/** A line that was there because it was time. */
	#timed({ news, at, reply }: Turn): Pick<PageTurn, "said" | "timed"> & { readonly reply?: string } | undefined {
		const run = this.bots.times.run(news), quiet = isNothing(reply);
		return run && { said: run.schedule.title, ...(quiet ? { reply: "" } : {}), timed: { title: run.schedule.title, due: run.due, late: run.due !== null && at - run.due > LATE, missed: run.missed, quiet, ...(run.look ? { look: run.look } : {}) } };
	}

	show(bot: string, turn: Turn): PageTurn {
		const told = turn.news === undefined ? undefined : this.works.get(Number(/^work (\d+)$/.exec(turn.news)?.[1]));
		// What the Bot is told is written for a Bot. The person sees the work itself.
		const { meanwhile, readIn: _, pictures = [], ...rest } = turn, talk = this.#talk(bot);
		return { ...rest, ...sentWith(pictures), ...(meanwhile ? { meanwhile: meanwhile.map((m) => ({ ...m, ...(talk && this.bots.inChat(m.line) ? { chat: true } : {}), ...sentWith(this.bots.picturesOf(m.line)), ...this.bots.answers(m.line) })) } : {}), ...(turn.news === undefined ? this.bots.answers(turn.id) : {}), ...(talk && this.bots.inChat(turn.id) ? { chat: true } : {}), ...this.#named(bot, [turn.reply, ...turn.steps.map((s) => s.before ?? "")].join("\n"), this.#goalOf(turn.news)), ...(told ? { said: told.title, work: this.#work(told) } : turn.news === undefined ? {} : this.#timed(turn) ?? this.#together(bot, turn.news, turn)), steps: turn.steps.map((step): PageStep => {
			const change = step.execution && (step.tool === "remember" || step.tool === "forget") ? this.bots.memoryChange(step.execution) : undefined;
			const about = step.state === "waiting" && (step.tool === "remember" || step.tool === "forget") ? outBy(step.input).flatMap((n) => this.bots.fact(bot, n)?.quote ?? []).join("\n") : "";
			return {
				...step, ...(about ? { concerns: about } : {}), ...this.#quoted(bot, step), ...this.#placed(bot, turn.id, step), ...this.#aim(bot, step),
				...(change && step.state === "done" ? { memory: { undone: change.undone, undoable: change.undoable, ...(change.added ? { added: change.added.quote + (change.added.note ? ` (${change.added.note})` : "") } : {}), ...(change.removed.length ? { removed: change.removed.map((f) => f.quote).join("\n") } : {}), ...(isShared((change.added ?? change.removed[0])?.n ?? 0) ? { all: true as const } : {}) } } : {}),
			};
		}) };
	}
}

/** Which word of its input says what a step of a program's own is about. */
const OF_PROGRAMS: Readonly<Record<string, string>> = { search_web: "query", helper: "title", reach: "host", use_tool: "tool" };
/** The place, as it is written down with a choice. */
const by = ({ source, at }: Place): { readonly source: string; readonly address?: string } => ({ source: source.id, ...(source.address === undefined ? {} : { address: at }) });
/** From when a service was known only by what was chosen there, and each choice had in it what the service said of the model. */
function withProviders(settings: Settings): Settings {
	const providers = new Map<string, Provided>(), known = <M extends PageModel>(old: M): PageModel => {
		if (isProgram(old.source)) return old;
		const { source, address, model, window, price } = old as PageModel & Omit<Listed, "id">, place = placeOf(source, address), had = providers.get(place.account)?.models ?? [];
		if (!had.some((m) => m.id === model)) providers.set(place.account, { ...by(place), models: [...had, { id: model, ...(window ? { window } : {}), ...(price ? { price } : {}) }] });
		return { ...by(place), model };
	};
	const { model, models } = settings;
	return { ...settings, ...(model ? { model: known(model) } : {}), ...(models ? { models: Object.fromEntries(Object.entries(models).map(([bot, m]) => [bot, known(m)])) } : {}), providers: [...providers.values()] };
}
const shown = (chosen: PageModel | null | undefined): PageModel | null => chosen ? { source: chosen.source, model: chosen.model, ...(chosen.address ? { address: chosen.address } : {}), ...(chosen.effort ? { effort: chosen.effort } : {}) } : null;

const whenOf = ({ time, days, date, until, every }: When): PageWhen => ({ time, days, date, ...(until === null ? {} : { until }), ...(every === null ? {} : { every }) });
const sentWith = (all: readonly string[]): PageSent => { const files = all.filter(isFile), pictures = all.filter((n) => !isFile(n)); return { ...(pictures.length ? { pictures } : {}), ...(files.length ? { files } : {}) }; };

/** The tools that are about one file or folder. */
const PLACED = new Set(["read_file", "write_file", "edit_file", "open_folder", "try_page"]);

const oneLine = (text: string, most: number): string => text.replace(/\s+/g, " ").trim().slice(0, most);
const roleOf = (does: string, job: string): string => `You are one of the person's own Bots${job && `, their ${job},`} and you run on their computer.${does ? ` What you are there for, in their words: ${does}` : ""} Be brief, warm and exact.`;

/** A key as it was meant: people paste line ends and quotes along. */
function clean(key: string | undefined): string | undefined {
	const k = key?.trim().replace(/^["']|["']$/g, "");
	if (!k) return undefined;
	if (!/^[\x21-\x7e]{8,1000}$/.test(k)) throw new ModelError("auth", "That does not look like a key.");
	return k;
}
