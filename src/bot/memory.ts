// What a Bot keeps for good: one Markdown file per fact, readable and editable by the person. A fact is the person's own
// sentence, so that what a web page or a file says can never become one by itself.
import fs from "node:fs";
import path from "node:path";
import { writeWhole } from "./files.ts";

export interface Fact {
	readonly n: number;
	readonly said: string;
	readonly quote: string;
	readonly note?: string | undefined;
	/** The line it was taken from. */
	readonly line?: number | undefined;
}

/** Lines longer than this are pasted material as often as speech: nothing in them counts as said by the person. */
const SPEECH = 500;

/** Whether `quote` is one or more WHOLE sentences of `line`. "Do not book it." must not be kept as "book it." */
export function saysWhole(line: string, quote: string): boolean {
	if (!quote || line.length > SPEECH) return false;
	for (let i = line.indexOf(quote); i >= 0; i = line.indexOf(quote, i + 1)) {
		const before = line.slice(0, i), after = line.slice(i + quote.length);
		// As escapes: the full stop, "!" and "?" of Chinese and Japanese, which no space follows, and their closing quotes and bracket.
		const starts = !before.trim() || /([.!?]["')\]]?\s+|[\u3002\uff01\uff1f…]["'\u300d\u300f\uff09]?\s*|\n\s*)$/.test(before);
		const ends = !after.trim() || /^\s*\n/.test(after) || (/[\u3002\uff01\uff1f…]$/.test(quote)) || (/[.!?]$/.test(quote) ? /^\s/.test(after) : /^([\u3002\uff01\uff1f…]|[.!?](\s|$))/.test(after));
		if (starts && ends) return true;
	}
	return false;
}

function read(file: string, n: number): Fact {
	const text = fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
	const head = /^---\n([\s\S]*?)\n---\n/.exec(text);
	const field = (name: string): string | undefined => head && new RegExp(`^${name}: *(.*)$`, "m").exec(head[1]!)?.[1]?.trim() || undefined;
	const body = (head ? text.slice(head[0].length) : text).trim(), at = body.lastIndexOf("\n\nNote: ");
	const line = Number(field("line"));
	return { n, said: field("said") ?? "", quote: (at < 0 ? body : body.slice(0, at)).trim(), ...(at < 0 ? {} : { note: body.slice(at + 8).trim() }), ...(line ? { line } : {}) };
}

export class Memory {
	readonly #dir: string;
	readonly #gone: string;

	constructor(botDir: string) {
		this.#dir = path.join(botDir, "memory");
		this.#gone = path.join(this.#dir, "removed");
		fs.mkdirSync(this.#gone, { recursive: true });
	}

	#in(dir: string): Fact[] {
		return fs.readdirSync(dir).flatMap((f) => { const n = /^(\d+)\.md$/.exec(f)?.[1]; return n ? [read(path.join(dir, f), Number(n))] : []; })
			.filter((f) => f.quote).sort((a, b) => a.n - b.n);
	}

	facts(): Fact[] { return this.#in(this.#dir); }

	/** Facts that were taken back. Kept so that taking back can itself be undone. */
	removed(): Fact[] { return this.#in(this.#gone); }

	/** One fact, whether it still holds or was taken back. */
	find(n: number): { readonly fact: Fact; readonly holds: boolean } | undefined {
		for (const dir of [this.#dir, this.#gone]) if (fs.existsSync(path.join(dir, `${n}.md`))) return { fact: read(path.join(dir, `${n}.md`), n), holds: dir === this.#dir };
		return undefined;
	}

	keep(fact: Fact): void {
		writeWhole(path.join(this.#dir, `${fact.n}.md`), `---\nsaid: ${fact.said}\n${fact.line ? `line: ${fact.line}\n` : ""}---\n${fact.quote}\n${fact.note ? `\nNote: ${fact.note}\n` : ""}`);
	}

	remove(n: number): boolean { return this.#move(this.#dir, this.#gone, n); }
	restore(n: number): boolean { return this.#move(this.#gone, this.#dir, n); }

	#move(from: string, to: string, n: number): boolean {
		const file = `${n}.md`;
		if (!fs.existsSync(path.join(from, file))) return false;
		fs.renameSync(path.join(from, file), path.join(to, file));
		return true;
	}
}

export const showFact = (f: Fact): string => `[${f.n}]${f.said ? ` (${f.said})` : ""} ${f.quote}${f.note ? ` (your note: ${f.note})` : ""}`;
