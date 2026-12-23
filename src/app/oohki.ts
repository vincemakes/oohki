// Oohki itself: its Bots, the model they use, and what the page is shown.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { Bots, NoModelError, siteOf, writeWhole, type BotsOptions, type Connection, type Turn } from "../bot/index.ts";
import { claudeCode } from "../harness/claude.ts";
import { claudeBot, MODELS, type ClaudeBot } from "../harness/claude-bot.ts";
import { codex } from "../harness/codex.ts";
import type { Harness } from "../harness/harness.ts";
import { Works, type Look as Before, type Work } from "../harness/works.ts";
import { COLOURS, type Colour, type PageBot, type PageFace, type PageFound, type PageHolds, type Limits, type PageModel, type PageMoney, type PageRunning, type PageSource, type PageStep, type PageTurn, type PageWho, type PageWork } from "./api.ts";
import type { Keys } from "./keys.ts";
import { CLAUDE, connection, isFree, listModels, ModelError, pageSources, placeOf } from "./models.ts";
import { isPriced, type Price } from "./prices.ts";
import { LIMITS, Spending } from "./spending.ts";

const CHIEF = { id: "oohki", name: "Oohki", role: "You are the person's own assistant and you run on their computer. Be brief, warm and exact." };

/** What the page shows of a Bot and the Bot itself has no use for. */
type Look = Pick<PageFace, "does" | "colour">;
/** `price`: as the service gave it when the model was chosen. */
type Chosen = PageModel & { readonly window?: number; readonly price?: Price };
/** `models`: of the Bots that have one of their own. */
interface Settings { limits?: Limits; model?: Chosen; models?: Readonly<Record<string, Chosen>>; looks?: Readonly<Record<string, Look>> }

/** So many lines back a line that waits is looked for. */
const PENDING = 200;

export class NotABotError extends Error {}

export class Oohki {
	readonly bots: Bots;
	/** What the Bots have handed to other programs. */
	readonly works: Works;
	readonly spending: Spending;
	readonly #harnesses: readonly Harness[];
	readonly #claude: ClaudeBot | null;
	/** The chief: whom a line is for when nobody is named. */
	readonly bot = CHIEF.id;
	/** Opens the page's requests. In a file only this user can read, so that an open page survives a restart. */
	readonly token: string;
	readonly #file: string;
	readonly #keys: Keys;
	readonly keysLast: boolean;
	/** Shows a folder to the person. */
	readonly reveal: ((folder: string) => void) | undefined;
	#settings: Settings;

	constructor({ home, keys, reveal = process.platform === "darwin" ? (folder) => { spawn("/usr/bin/open", [folder], { stdio: "ignore" }); } : undefined, harnesses = [claudeCode(), codex()], claude = claudeBot(), ...rest }: { readonly home: string; readonly keys: Keys; /** The programs a Bot can hand work to. */ readonly harnesses?: readonly Harness[]; /** A Bot can run on it. Null: none can. */ readonly claude?: ClaudeBot | null; readonly reveal?: ((folder: string) => void) | undefined } & Pick<BotsOptions, "now" | "pauseMs" | "person" | "hosts">) {
		this.reveal = reveal;
		fs.mkdirSync(home, { recursive: true, mode: 0o700 });
		this.#keys = keys;
		this.keysLast = keys.last;
		this.#file = path.join(home, "settings.json");
		this.#settings = fs.existsSync(this.#file) ? JSON.parse(fs.readFileSync(this.#file, "utf8")) as Settings : {};
		this.spending = new Spending(path.join(home, "spending.sqlite"), { limits: this.#settings.limits ?? LIMITS, now: rest.now });
		this.#harnesses = harnesses;
		this.#claude = claude;
		this.bots = new Bots({ home, ...rest, connect: (bot, stretch) => this.#connect(bot.id, stretch), tools: (bot) => harnesses.length ? [this.works.tool(bot.id)] : [] });
		this.works = new Works({ home, harnesses, reach: (bot, folder) => this.bots.reaches(bot, folder), agreed: (session, call) => this.bots.agreed(session, call), tell: (bot, news, text, of) => this.bots.tell(bot, news, text, of), lineOf: (bot) => this.bots.lineOf(bot), wanted: (line, folder) => this.bots.team?.wanted(line, folder) ?? true });
		if (!this.bots.list().some((b) => b.id === CHIEF.id)) this.bots.create(CHIEF);
		const token = path.join(home, "page-token");
		if (!fs.existsSync(token)) writeWhole(token, randomBytes(32).toString("base64url"), 0o600);
		this.token = fs.readFileSync(token, "utf8").trim();
	}

	/** Take up what was left when Oohki last ended. */
	start(): void { this.bots.start(); this.works.start(); }
	/** The works first: a Bot that is closed cannot be told of their end. */
	async close(): Promise<void> { await this.works.close(); await this.bots.close(); this.spending.close(); }

	#keep(settings: Settings): void { this.#settings = settings; writeWhole(this.#file, `${JSON.stringify(settings, null, "\t")}\n`); }

	who(id: string): PageWho {
		const now = this.bots.list().find((b) => b.id === id);
		if (!now) throw new NotABotError("There is no such Bot.");
		return { id, name: now.name, does: "", colour: id === this.bot ? "ink" : "blue", ...this.#settings.looks?.[id], model: shown(this.#settings.models?.[id]) };
	}

	/** The chief first, the others by name. */
	faces(): PageWho[] {
		return this.bots.list().map((b) => this.who(b.id)).sort((a, b) => Number(b.id === this.bot) - Number(a.id === this.bot) || a.name.localeCompare(b.name));
	}

	all(limit: number): PageBot[] { return this.faces().map((f) => ({ ...f, holds: this.holds(f.id), works: this.running(f.id), ...this.page(f.id, limit) })); }

	hire(face: Omit<PageFace, "id">): PageWho {
		const { name, does, colour } = seemly(face), plain = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "bot";
		let id = plain;
		for (let n = 2; !this.bots.isFree(id); n++) id = `${plain}-${n}`;
		this.bots.create({ id, name, role: roleOf(does) });
		this.#keep({ ...this.#settings, looks: { ...this.#settings.looks, [id]: { does, colour } } });
		return this.who(id);
	}

	change(face: PageFace): PageWho {
		const { name, does, colour } = seemly(face), now = this.who(face.id), role = face.id === this.bot ? CHIEF.role : roleOf(does);
		if (now.name !== name || this.bots.list().find((b) => b.id === face.id)!.role !== role) this.bots.change(face.id, { name, role });
		this.#keep({ ...this.#settings, looks: { ...this.#settings.looks, [face.id]: { does, colour } } });
		return this.who(face.id);
	}

	/** Where something was said, the newest first. */
	find(text: string, most: number): PageFound[] {
		const wanted = text.trim().toLowerCase();
		if (!wanted) return [];
		return this.bots.list().flatMap(({ id }) => this.bots.turns(id).flatMap((t) => ([[t.news === undefined ? t.said : "", false], [t.reply, true]] as const).flatMap(([text, byBot]): PageFound[] => {
			// One line, without the marks of a list or a heading: it is read in a row of the list.
			const said = text.replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim(), at = said.toLowerCase().indexOf(wanted), from = at < 24 ? 0 : said.lastIndexOf(" ", at - 12) + 1;
			return at < 0 ? [] : [{ bot: id, line: t.id, at: t.at, byBot, text: `${from ? "\u2026" : ""}${said.slice(from, at + 120)}` }];
		}))).sort((a, b) => b.line - a.line).slice(0, most);
	}

	/** Of every Bot that has none of its own. */
	get model(): PageModel | null { return shown(this.#settings.model); }
	get sources(): PageSource[] { return pageSources(this.#claude !== null); }
	#chosen(bot: string): Chosen | undefined { return this.#settings.models?.[bot] ?? this.#settings.model; }

	holds(bot: string): PageHolds {
		return { kept: this.bots.facts(bot).map(({ n, quote, note }) => ({ n, quote, ...(note ? { note } : {}) })), open: this.bots.opened(bot).map((d) => this.bots.place(bot, d).shown), sites: this.bots.sites(bot) };
	}

	async #connect(bot: string, stretch: { readonly id: string; readonly at: number }): Promise<Connection> {
		const chosen = this.#chosen(bot);
		if (!chosen) throw new NoModelError();
		if (chosen.source === CLAUDE.id) {
			if (!this.#claude) throw new NoModelError("Claude Code cannot be used here.");
			return { model: chosen.model, windowTokens: 200_000, ...this.#claude.talk(stretch, this.bots.placeOf(bot), chosen.model) };
		}
		const place = placeOf(chosen.source, chosen.address), key = await this.#keys.get(place.account);
		if (!key && place.source.key === "needed") throw new NoModelError("The key for this model is not in the keychain.");
		// Not the stretch's own name: that has the Bot's in it.
		const made = connection(place, chosen.model, key, chosen.window, createHmac("sha256", this.token).update(stretch.id).digest("hex").slice(0, 32));
		return isFree(place) ? made : { ...made, ...this.spending.before({ bot, model: chosen.model, provider: place.source.provider, listed: chosen.price }, made.adapter!) };
	}

	async models(source: string, address: string | undefined, key: string | undefined): Promise<string[]> {
		if (source === CLAUDE.id && this.#claude) {
			const trouble = await this.#claude.trouble();
			if (trouble) throw new ModelError(trouble.code, trouble.message);
			return MODELS;
		}
		const place = placeOf(source, address);
		return (await listModels(place, clean(key) ?? await this.#keys.get(place.account))).map((m) => m.id);
	}

	/** `bot`: for this one only. */
	async connect(source: string, address: string | undefined, key: string | undefined, model: string, bot?: string): Promise<void> {
		if (source === CLAUDE.id && this.#claude) {
			if (!(await this.models(source, undefined, undefined)).includes(model)) throw new ModelError("no_model", `There is no model "${model}" there.`);
			this.#choose({ source, model }, bot);
			return;
		}
		const place = placeOf(source, address), given = clean(key), id = model.trim();
		if (!id) throw new ModelError("no_model", "Choose a model.");
		const listed = (await listModels(place, given ?? await this.#keys.get(place.account))).find((m) => m.id === id);
		if (!listed) throw new ModelError("no_model", `There is no model "${id}" there.`);
		if (given) await this.#keys.set(place.account, given);
		this.#choose({ source, model: id, ...(place.source.address === undefined ? {} : { address: place.at }), ...(listed.window ? { window: listed.window } : {}), ...(listed.price ? { price: listed.price } : {}) }, bot);
	}

	/** Undefined for a Bot: what the others use. */
	#choose(model: Chosen | undefined, bot?: string): void {
		const before = new Map(this.bots.list().map(({ id }) => [id, this.#chosen(id)?.source])), { [bot ?? ""]: _, ...others } = this.#settings.models ?? {};
		this.#keep(bot === undefined ? { ...this.#settings, ...(model ? { model } : {}) } : { ...this.#settings, models: { ...others, ...(model ? { [bot]: model } : {}) } });
		// Claude Code remembers what it was told, and nothing of what was said to a model meanwhile.
		this.bots.reconnected([...before].flatMap(([id, was]) => { const now = this.#chosen(id)?.source; return was !== now && (was === CLAUDE.id || now === CLAUDE.id) ? [id] : []; }));
	}
	share(bot: string): void { this.#choose(undefined, bot); }

	get money(): PageMoney {
		const used = this.bots.list().flatMap((b) => this.#chosen(b.id) ?? []).filter((c) => c.source !== CLAUDE.id && !c.price && !isPriced(c.model) && !isFree(placeOf(c.source, c.address)));
		return { ...this.spending.sum, limits: this.spending.limits, guessed: [...new Set(used.map((c) => c.model))] };
	}
	/** What had stopped at the limit goes on when there is room again. */
	limit(limits: Limits): void {
		this.#keep({ ...this.#settings, limits });
		this.spending.limits = limits;
		if (!this.spending.over) for (const { id } of this.bots.list()) if (this.bots.turns(id, { limit: PENDING }).some((t) => t.state === "failed" && t.problem?.code.startsWith("spent_"))) this.bots.retry(id);
	}

	/** Newest `limit` turns, or those before a line. */
	page(bot: string, limit: number, before?: number): { turns: PageTurn[]; more: boolean } {
		const turns = this.bots.turns(bot, { limit: limit + 1, before });
		return { turns: turns.slice(-limit).map((t) => this.show(bot, t)), more: turns.length > limit };
	}

	#work(w: Work): PageWork {
		const { id, title, ground, state, halted, begun, ended, says, problem, used, changed } = w, harness = this.#harnesses.find((h) => h.id === w.by);
		return {
			id, title, ground, state, begun, by: harness?.name ?? w.by, folder: this.bots.place(w.bot, w.folder).shown, ...(halted ? { halted } : {}), ...(ended === undefined ? {} : { ended }), ...(says ? { says } : {}), ...(problem ? { problem } : {}), ...(used ? { used } : {}), ...(changed ? { changed } : {}),
			...(w.copy ? { branch: w.copy.branch } : {}), ...(harness && w.session ? { byHand: `cd '${w.place.replaceAll("'", "'\\''")}' && ${harness.byHand(w.session)}` } : {}),
		};
	}
	running(bot: string): PageRunning[] { return this.works.of(bot).map((w) => ({ ...this.#work(w), doing: w.doing, asks: w.asks })); }
	/** What a waiting card to hand work over would mean. Null when it could not be begun. */
	async look(bot: string, line: number, step: number): Promise<Before | null> {
		const card = this.bots.botOf(line) === bot ? this.bots.turn(line)?.steps.find((s) => s.id === step && s.card && s.tool === "hand_over") : undefined, look = card && await this.works.look(bot, card.input);
		return look ? { ...look, place: this.bots.place(bot, look.place).shown } : null;
	}
	/** Show the person where a work is done. */
	showWork(bot: string, id: number): boolean {
		const w = this.works.get(id);
		if (!this.reveal || w?.bot !== bot || !fs.existsSync(w.place)) return false;
		this.reveal(w.place);
		return true;
	}

	/** What a step would touch, in the person's words for it. */
	#places(bot: string, { tool, input, state }: Turn["steps"][number]): Partial<PageStep> {
		if (tool === "read_page" && typeof input["url"] === "string") {
			const site = siteOf(input["url"]);
			return { place: input["url"].replace(/^https?:\/\//i, ""), ...(site ? { site, ...(this.bots.sites(bot).includes(site) ? { open: true } : {}) } : {}) };
		}
		if (tool === "hand_over") return { place: String(input["title"] ?? "") };
		// What Claude Code does beside files and commands.
		const about = OF_CLAUDE[tool];
		if (about) return { place: String(input[about] ?? "") };
		const changes = tool === "run" && Array.isArray(input["changes"]) ? input["changes"].map((p) => this.bots.place(bot, String(p)).shown) : [];
		if (changes.length) return { changes };
		if (!PLACED.has(tool) || typeof input["path"] !== "string") return {};
		const { full, shown } = this.bots.place(bot, input["path"]);
		return { place: shown, ...(tool === "open_folder" && state === "done" ? { open: this.bots.opened(bot).includes(full) } : {}), ...(tool === "write_file" && state === "waiting" && fs.existsSync(full) ? { replaces: true } : {}) };
	}

	show(bot: string, turn: Turn): PageTurn {
		const told = turn.news === undefined ? undefined : this.works.get(Number(/^work (\d+)$/.exec(turn.news)?.[1]));
		// What the Bot is told is written for a Bot. The person sees the work itself.
		return { ...turn, ...(told ? { said: told.title, work: this.#work(told) } : {}), steps: turn.steps.map((step): PageStep => {
			const change = step.execution ? this.bots.memoryChange(step.execution) : undefined;
			const about = step.state === "waiting" ? this.bots.fact(bot, Number(step.input["fact"] ?? step.input["replaces"]))?.quote : undefined;
			return {
				...step, ...(about ? { concerns: about } : {}), ...this.#places(bot, step),
				...(change && step.state === "done" ? { memory: { undone: change.undone, undoable: change.undoable, ...(change.added ? { added: change.added.quote + (change.added.note ? ` (${change.added.note})` : "") } : {}), ...(change.removed ? { removed: change.removed.quote } : {}) } } : {}),
			};
		}) };
	}
}

/** Which word of its input says what a step of Claude Code's is about. */
const OF_CLAUDE: Readonly<Record<string, string>> = { search_web: "query", helper: "title", reach: "host", use_tool: "tool" };
const shown = (chosen: Chosen | undefined): PageModel | null => chosen ? { source: chosen.source, model: chosen.model, ...(chosen.address ? { address: chosen.address } : {}) } : null;

/** The tools that are about one file or folder. */
const PLACED = new Set(["read_file", "write_file", "edit_file", "open_folder"]);

const roleOf = (does: string): string => `You are one of the person's own Bots and you run on their computer.${does ? ` What you are there for, in their words: ${does}` : ""} Be brief, warm and exact.`;

/** One line for the name, no more than fits, and a colour there is. */
function seemly({ name, does, colour }: Omit<PageFace, "id">): Omit<PageFace, "id"> {
	const one = (text: string, most: number): string => text.replace(/\s+/g, " ").trim().slice(0, most), called = one(name, 30);
	if (!called) throw new NotABotError("A Bot needs a name.");
	if (!COLOURS.includes(colour as Colour)) throw new NotABotError("There is no such colour.");
	return { name: called, does: one(does, 400), colour };
}

/** A key as it was meant: people paste line ends and quotes along. */
function clean(key: string | undefined): string | undefined {
	const k = key?.trim().replace(/^["']|["']$/g, "");
	if (!k) return undefined;
	if (!/^[\x21-\x7e]{8,1000}$/.test(k)) throw new ModelError("auth", "That does not look like a key.");
	return k;
}
