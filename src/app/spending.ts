// What the Bots spend, and where it ends. Every request to a model that costs money goes through here: before it the limit
// is looked at, after it what it took is written down. So no Bot, no line and no repeated try gets around it.
import { DatabaseSync } from "node:sqlite";
import type { Adapter } from "@vincemakes/kiso-core";
import { canonicalizeUsage, estimateTokens } from "@vincemakes/kiso-runtime";
import { day, type Connection, type Problem } from "../bot/index.ts";
import type { Limits } from "./api.ts";
import { costOf, type Price, type Used } from "./prices.ts";

/** Until the person says otherwise. A computer that works by itself should not be able to spend without end on its first day. */
export const LIMITS: Limits = { day: 5, month: 50 };
export const inDollars = (n: number): string => `$${n.toFixed(2)}`;
/** Nobody counts letters exactly like a model does; four to a token is what kiso reckons with. */
const tokensIn = (letters: number): number => Math.ceil(letters / 4);

export interface Spender { readonly bot: string; readonly model: string; readonly provider: string; readonly listed?: Price | undefined }

export class Spending {
	readonly #db: DatabaseSync;
	readonly #now: () => number;
	readonly #zone: string;
	readonly #watchers = new Set<() => void>();
	limits: Limits;

	constructor(file: string, { limits, now = Date.now, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone }: { readonly limits: Limits; readonly now?: (() => number) | undefined; readonly timeZone?: string | undefined }) {
		this.limits = limits;
		this.#now = now;
		this.#zone = timeZone;
		this.#db = new DatabaseSync(file);
		// `guessed`: how many of the requests did not say what they took.
		this.#db.exec(`CREATE TABLE IF NOT EXISTS spent (
			day TEXT NOT NULL, bot TEXT NOT NULL, model TEXT NOT NULL, requests INTEGER NOT NULL, guessed INTEGER NOT NULL,
			read INTEGER NOT NULL, kept INTEGER NOT NULL, stored INTEGER NOT NULL, written INTEGER NOT NULL, dollars REAL NOT NULL,
			PRIMARY KEY (day, bot, model)) STRICT, WITHOUT ROWID`);
	}
	close(): void { this.#db.close(); }
	/** Told when something was spent. */
	watch(w: () => void): () => void { this.#watchers.add(w); return () => { this.#watchers.delete(w); }; }

	/** In dollars, by the person's own calendar. */
	get sum(): { readonly today: number; readonly month: number } {
		const today = day(this.#now(), this.#zone), r = this.#db.prepare("SELECT COALESCE(SUM(dollars) FILTER (WHERE day = ?), 0) AS today, COALESCE(SUM(dollars), 0) AS month FROM spent WHERE day BETWEEN ? AND ?").get(today, `${today.slice(0, 7)}-01`, `${today.slice(0, 7)}-31`) as { today: number; month: number };
		return { today: r.today, month: r.month };
	}

	/** The limit that is reached, if one is. */
	get over(): Problem | undefined {
		const { today, month } = this.sum, { limits } = this;
		if (limits.month !== null && month >= limits.month) return { code: "spent_month", message: `${inDollars(month)} of ${inDollars(limits.month)}` };
		if (limits.day !== null && today >= limits.day) return { code: "spent_day", message: `${inDollars(today)} of ${inDollars(limits.day)}` };
		return undefined;
	}

	#add({ bot, model, listed }: Spender, used: Used, guessed: boolean): void {
		const now = this.#now();
		this.#db.prepare(`INSERT INTO spent VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET requests = requests + 1, guessed = guessed + excluded.guessed,
			read = read + excluded.read, kept = kept + excluded.kept, stored = stored + excluded.stored, written = written + excluded.written, dollars = dollars + excluded.dollars`)
			.run(day(now, this.#zone), bot, model, Number(guessed), used.read, used.kept, used.stored, used.written, costOf(model, listed, used, now));
		for (const w of this.#watchers) w();
	}

	/** Stands before a model. The limit can be passed by what is under way when it is reached: what an answer costs is only known at its end. */
	before(who: Spender, adapter: Adapter): Required<Pick<Connection, "adapter" | "trouble">> {
		let trouble: Problem | undefined;
		const spending = this;
		return {
			trouble: () => trouble,
			adapter: { async *stream(options) {
				trouble = spending.over;
				if (trouble) throw Object.assign(new Error(trouble.message), { code: "quota", retryable: false });
				let used: Used | undefined, begun = false, letters = 0;
				try {
					for await (const e of adapter.stream(options)) {
						begun = true;
						if (e.type === "usage" && e.known) { const u = canonicalizeUsage(who.provider, e); used = { read: u.input, kept: u.cacheRead, stored: u.cacheWrite ?? 0, written: u.output }; }
						else letters += e.type === "text_delta" || e.type === "thinking" ? e.text.length : e.type === "tool_call_input_delta" ? e.inputJsonDelta.length : 0;
						yield e;
					}
				} finally {
					// Cut off, or from a service that does not say: what was sent is known, and what came back until then.
					if (begun) spending.#add(who, used ?? { read: estimateTokens(options.messages) + tokensIn((options.systemPrompt ?? "").length + JSON.stringify(options.tools ?? []).length), kept: 0, stored: 0, written: tokensIn(letters) }, !used);
				}
			} },
		};
	}
}
