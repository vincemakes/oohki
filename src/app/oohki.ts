// Oohki itself: its one Bot for now, the model it uses, and what the page is shown.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { Bots, NoModelError, writeWhole, type BotsOptions, type Connection, type Turn } from "../bot/index.ts";
import type { PageModel, PageStep, PageTurn } from "./api.ts";
import type { Keys } from "./keys.ts";
import { connection, listModels, ModelError, placeOf } from "./models.ts";

const CHIEF = { id: "oohki", name: "Oohki", role: "You are the person's own assistant and you run on their computer. Be brief, warm and exact." };

interface Settings { model?: PageModel & { readonly window?: number } }

export class Oohki {
	readonly bots: Bots;
	readonly bot = CHIEF.id;
	/** Opens the page's requests. In a file only this user can read, so that an open page survives a restart. */
	readonly token: string;
	readonly #file: string;
	readonly #keys: Keys;
	readonly keysLast: boolean;
	#settings: Settings;

	constructor({ home, keys, ...rest }: { readonly home: string; readonly keys: Keys } & Pick<BotsOptions, "now" | "pauseMs">) {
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

	get name(): string { return this.bots.list().find((b) => b.id === this.bot)!.name; }

	get model(): PageModel | null {
		if (!this.#settings.model) return null;
		const { source, model, address } = this.#settings.model;
		return { source, model, ...(address ? { address } : {}) };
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
		this.#settings = { ...this.#settings, model: { source, model: id, ...(place.source.address === undefined ? {} : { address: place.at }), ...(listed.window ? { window: listed.window } : {}) } };
		writeWhole(this.#file, `${JSON.stringify(this.#settings, null, "\t")}\n`);
		this.bots.reconnected();
	}

	/** Newest `limit` turns, or those before a line. */
	page(limit: number, before?: number): { turns: PageTurn[]; more: boolean } {
		const turns = this.bots.turns(this.bot, { limit: limit + 1, before });
		return { turns: turns.slice(-limit).map((t) => this.show(t)), more: turns.length > limit };
	}

	show(turn: Turn): PageTurn {
		return { ...turn, steps: turn.steps.map((step): PageStep => {
			const change = step.execution ? this.bots.memoryChange(step.execution) : undefined;
			const about = step.state === "waiting" ? this.bots.fact(this.bot, Number(step.input["fact"] ?? step.input["replaces"]))?.quote : undefined;
			return {
				...step, ...(about ? { concerns: about } : {}),
				...(change && step.state === "done" ? { memory: { undone: change.undone, undoable: change.undoable, ...(change.added ? { added: change.added.quote + (change.added.note ? ` (${change.added.note})` : "") } : {}), ...(change.removed ? { removed: change.removed.quote } : {}) } } : {}),
			};
		}) };
	}
}

/** A key as it was meant: people paste line ends and quotes along. */
function clean(key: string | undefined): string | undefined {
	const k = key?.trim().replace(/^["']|["']$/g, "");
	if (!k) return undefined;
	if (!/^[\x21-\x7e]{8,1000}$/.test(k)) throw new ModelError("auth", "That does not look like a key.");
	return k;
}
