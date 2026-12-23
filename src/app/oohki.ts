// Oohki itself: its Bots, the model they use, and what the page is shown.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { Bots, NoModelError, siteOf, writeWhole, type BotsOptions, type Connection, type Turn } from "../bot/index.ts";
import { COLOURS, type Colour, type PageBot, type PageFace, type PageFound, type PageHolds, type PageModel, type PageStep, type PageTurn } from "./api.ts";
import type { Keys } from "./keys.ts";
import { connection, listModels, ModelError, placeOf } from "./models.ts";

const CHIEF = { id: "oohki", name: "Oohki", role: "You are the person's own assistant and you run on their computer. Be brief, warm and exact." };

/** What the page shows of a Bot and the Bot itself has no use for. */
type Look = Pick<PageFace, "does" | "colour">;
interface Settings { model?: PageModel & { readonly window?: number }; looks?: Readonly<Record<string, Look>> }

export class NotABotError extends Error {}

export class Oohki {
	readonly bots: Bots;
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

	constructor({ home, keys, reveal = process.platform === "darwin" ? (folder) => { spawn("/usr/bin/open", [folder], { stdio: "ignore" }); } : undefined, ...rest }: { readonly home: string; readonly keys: Keys; readonly reveal?: ((folder: string) => void) | undefined } & Pick<BotsOptions, "now" | "pauseMs" | "person" | "hosts">) {
		this.reveal = reveal;
		fs.mkdirSync(home, { recursive: true, mode: 0o700 });
		this.#keys = keys;
		this.keysLast = keys.last;
		this.#file = path.join(home, "settings.json");
		this.#settings = fs.existsSync(this.#file) ? JSON.parse(fs.readFileSync(this.#file, "utf8")) as Settings : {};
		this.bots = new Bots({ home, ...rest, connect: () => this.#connect() });
		if (!this.bots.list().some((b) => b.id === CHIEF.id)) this.bots.create(CHIEF);
		const token = path.join(home, "page-token");
		if (!fs.existsSync(token)) writeWhole(token, randomBytes(32).toString("base64url"), 0o600);
		this.token = fs.readFileSync(token, "utf8").trim();
	}

	#keep(settings: Settings): void { this.#settings = settings; writeWhole(this.#file, `${JSON.stringify(settings, null, "\t")}\n`); }

	/** The chief first, the others by name. */
	faces(): PageFace[] {
		return this.bots.list().map(({ id, name }): PageFace => ({ id, name, does: "", colour: id === this.bot ? "ink" : "blue", ...this.#settings.looks?.[id] })).sort((a, b) => Number(b.id === this.bot) - Number(a.id === this.bot) || a.name.localeCompare(b.name));
	}

	all(limit: number): PageBot[] { return this.faces().map((f) => ({ ...f, holds: this.holds(f.id), ...this.page(f.id, limit) })); }

	hire(face: Omit<PageFace, "id">): PageFace {
		const { name, does, colour } = seemly(face), plain = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "bot";
		let id = plain;
		for (let n = 2; !this.bots.isFree(id); n++) id = `${plain}-${n}`;
		this.bots.create({ id, name, role: roleOf(does) });
		this.#keep({ ...this.#settings, looks: { ...this.#settings.looks, [id]: { does, colour } } });
		return { id, name, does, colour };
	}

	change(face: PageFace): PageFace {
		const { name, does, colour } = seemly(face), now = this.bots.list().find((b) => b.id === face.id), role = face.id === this.bot ? CHIEF.role : roleOf(does);
		if (!now) throw new NotABotError("There is no such Bot.");
		if (now.name !== name || now.role !== role) this.bots.change(face.id, { name, role });
		this.#keep({ ...this.#settings, looks: { ...this.#settings.looks, [face.id]: { does, colour } } });
		return { id: face.id, name, does, colour };
	}

	/** Where something was said, the newest first. */
	find(text: string, most: number): PageFound[] {
		const wanted = text.trim().toLowerCase();
		if (!wanted) return [];
		return this.bots.list().flatMap(({ id }) => this.bots.turns(id).flatMap((t) => ([[t.said, false], [t.reply, true]] as const).flatMap(([text, byBot]): PageFound[] => {
			// One line, without the marks of a list or a heading: it is read in a row of the list.
			const said = text.replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim(), at = said.toLowerCase().indexOf(wanted), from = at < 24 ? 0 : said.lastIndexOf(" ", at - 12) + 1;
			return at < 0 ? [] : [{ bot: id, line: t.id, at: t.at, byBot, text: `${from ? "\u2026" : ""}${said.slice(from, at + 120)}` }];
		}))).sort((a, b) => b.line - a.line).slice(0, most);
	}

	get model(): PageModel | null {
		if (!this.#settings.model) return null;
		const { source, model, address } = this.#settings.model;
		return { source, model, ...(address ? { address } : {}) };
	}

	holds(bot: string): PageHolds {
		return { kept: this.bots.facts(bot).map(({ n, quote, note }) => ({ n, quote, ...(note ? { note } : {}) })), open: this.bots.opened(bot).map((d) => this.bots.place(bot, d).shown), sites: this.bots.sites(bot) };
	}

	async #connect(): Promise<Connection> {
		const chosen = this.#settings.model;
		if (!chosen) throw new NoModelError();
		const place = placeOf(chosen.source, chosen.address), key = await this.#keys.get(place.account);
		if (!key && place.source.key === "needed") throw new NoModelError("The key for this model is not in the keychain.");
		return connection(place, chosen.model, key, chosen.window);
	}

	async models(source: string, address: string | undefined, key: string | undefined): Promise<string[]> {
		const place = placeOf(source, address);
		return (await listModels(place, clean(key) ?? await this.#keys.get(place.account))).map((m) => m.id);
	}

	async connect(source: string, address: string | undefined, key: string | undefined, model: string): Promise<void> {
		const place = placeOf(source, address), given = clean(key), id = model.trim();
		if (!id) throw new ModelError("no_model", "Choose a model.");
		const listed = (await listModels(place, given ?? await this.#keys.get(place.account))).find((m) => m.id === id);
		if (!listed) throw new ModelError("no_model", `There is no model "${id}" there.`);
		if (given) await this.#keys.set(place.account, given);
		this.#keep({ ...this.#settings, model: { source, model: id, ...(place.source.address === undefined ? {} : { address: place.at }), ...(listed.window ? { window: listed.window } : {}) } });
		this.bots.reconnected();
	}

	/** Newest `limit` turns, or those before a line. */
	page(bot: string, limit: number, before?: number): { turns: PageTurn[]; more: boolean } {
		const turns = this.bots.turns(bot, { limit: limit + 1, before });
		return { turns: turns.slice(-limit).map((t) => this.show(bot, t)), more: turns.length > limit };
	}

	/** What a step would touch, in the person's words for it. */
	#places(bot: string, { tool, input, state }: Turn["steps"][number]): Partial<PageStep> {
		if (tool === "read_page" && typeof input["url"] === "string") {
			const site = siteOf(input["url"]);
			return { place: input["url"].replace(/^https?:\/\//i, ""), ...(site ? { site, ...(this.bots.sites(bot).includes(site) ? { open: true } : {}) } : {}) };
		}
		const changes = tool === "run" && Array.isArray(input["changes"]) ? input["changes"].map((p) => this.bots.place(bot, String(p)).shown) : [];
		if (changes.length) return { changes };
		if (!PLACED.has(tool) || typeof input["path"] !== "string") return {};
		const { full, shown } = this.bots.place(bot, input["path"]);
		return { place: shown, ...(tool === "open_folder" && state === "done" ? { open: this.bots.opened(bot).includes(full) } : {}), ...(tool === "write_file" && state === "waiting" && fs.existsSync(full) ? { replaces: true } : {}) };
	}

	show(bot: string, turn: Turn): PageTurn {
		return { ...turn, steps: turn.steps.map((step): PageStep => {
			const change = step.execution ? this.bots.memoryChange(step.execution) : undefined;
			const about = step.state === "waiting" ? this.bots.fact(bot, Number(step.input["fact"] ?? step.input["replaces"]))?.quote : undefined;
			return {
				...step, ...(about ? { concerns: about } : {}), ...this.#places(bot, step),
				...(change && step.state === "done" ? { memory: { undone: change.undone, undoable: change.undoable, ...(change.added ? { added: change.added.quote + (change.added.note ? ` (${change.added.note})` : "") } : {}), ...(change.removed ? { removed: change.removed.quote } : {}) } } : {}),
			};
		}) };
	}
}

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
