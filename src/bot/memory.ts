// What a Bot keeps for good: one Markdown file per fact, readable and editable by the person. A fact is the person's own
// sentence, so that what a web page or a file says can never become one by itself. What holds whatever the work is, such as who
// they are, is kept once for all Bots, in a folder beside theirs.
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

/** Above this are the numbers of what is kept for all: so a number alone says where it is. */
const SHARED = 10_000;
export const isShared = (n: number): boolean => n > SHARED;
export const inShared = (n: number): number => SHARED + n;
/** The facts that a call would take out of force. One number, as it was asked for until several could be. */
export const outBy = ({ replaces, facts, fact }: Readonly<Record<string, unknown>>): number[] => [...new Set([replaces ?? facts ?? fact ?? []].flat().map(Number))];

/** A line longer than this is pasted material as often as speech: whether what stands in it is theirs, only they can say. No sentence is longer. */
const SPEECH = 500;

/** Where a sentence ends. As escapes: the full stop, "!" and "?" of Chinese and Japanese, which no space follows, and their closing quotes and bracket. Two spaces end one too, for those who type no full stop. */
const END = /[.!?]["')\]]?(?=\s|$)|[\u3002\uff01\uff1f\u2026]["'\u300d\u300f\uff09]?|\s{2,}|\n|$/g;

/** The WHOLE sentences of `line` that these words are in: "Do not book it." must not be kept as "book it." Undefined: they are
 *  not in it, or in several, and nobody can say which was meant. */
export function wholeIn(line: string, words: string): string | undefined {
	if (!words) return undefined;
	const ends = [0, ...[...line.matchAll(END)].map((m) => m.index + m[0].length)], all = new Set<string>();
	for (let i = line.indexOf(words); i >= 0; i = line.indexOf(words, i + 1)) all.add(line.slice(ends.findLast((e) => e <= i), ends.find((e) => e >= i + words.length)).trim());
	const whole = all.has(words) ? words : all.size === 1 ? [...all][0]! : "";
	return whole && whole.length <= SPEECH ? whole : undefined;
}

/** The last of their lines that has these words, and the sentence. One that they surely typed comes before a `long` one, then what they have said just now, then one that is the whole of these words. */
export function sentenceIn<L extends { readonly text: string; readonly now: boolean }>(lines: readonly L[], words: string): L & { readonly whole: string; readonly long: boolean } | undefined {
	const found = lines.flatMap((l) => { const whole = wholeIn(l.text, words.trim()); return whole === undefined ? [] : [{ ...l, whole, long: l.text.length > SPEECH }]; }), typed = found.filter((l) => !l.long), all = typed.length ? typed : found;
	return all.findLast((l) => l.now) ?? all.findLast((l) => l.whole === words.trim()) ?? all.at(-1);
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
	readonly #own: string;
	readonly #all: string;

	/** `home`: where what all Bots know is. */
	constructor(botDir: string, home: string) {
		[this.#own, this.#all] = [botDir, home].map((d) => path.join(d, "memory")) as [string, string];
		for (const dir of [this.#own, this.#all]) fs.mkdirSync(path.join(dir, "removed"), { recursive: true });
	}

	#in(gone: "" | "removed"): Fact[] {
		return [this.#own, this.#all].flatMap((at) => fs.readdirSync(path.join(at, gone)).flatMap((f) => { const n = Number(/^(\d+)\.md$/.exec(f)?.[1]); return n && isShared(n) === (at === this.#all) ? [read(path.join(at, gone, f), n)] : []; }))
			.filter((f) => f.quote).sort((a, b) => a.n - b.n);
	}

	/** Its own first, then what all know: each the oldest first. */
	facts(): Fact[] { return this.#in(""); }

	/** Facts that were taken back. Kept so that taking back can itself be undone. */
	removed(): Fact[] { return this.#in("removed"); }

	#file(n: number, gone: "" | "removed" = ""): string { return path.join(isShared(n) ? this.#all : this.#own, gone, `${n}.md`); }

	/** One fact, whether it still holds or was taken back. */
	find(n: number): { readonly fact: Fact; readonly holds: boolean } | undefined {
		for (const gone of ["", "removed"] as const) if (fs.existsSync(this.#file(n, gone))) return { fact: read(this.#file(n, gone), n), holds: !gone };
		return undefined;
	}

	keep(fact: Fact): void {
		writeWhole(this.#file(fact.n), `---\nsaid: ${fact.said}\n${fact.line ? `line: ${fact.line}\n` : ""}---\n${fact.quote}\n${fact.note ? `\nNote: ${fact.note}\n` : ""}`);
	}

	remove(n: number): boolean { return this.#move(this.#file(n), this.#file(n, "removed")); }
	restore(n: number): boolean { return this.#move(this.#file(n, "removed"), this.#file(n)); }

	#move(from: string, to: string): boolean {
		if (!fs.existsSync(from)) return false;
		fs.renameSync(from, to);
		return true;
	}
}

export const showFact = (f: Fact): string => `[${f.n}]${f.said ? ` (${f.said})` : ""} ${f.quote}${f.note ? ` (your note: ${f.note})` : ""}`;
