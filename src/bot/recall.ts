// Search over what was said and kept. Plain words, no index and no model: the text is one person's conversation.

export interface Passage {
	/** What the Bot is shown in front of the text: where it is from and when. */
	readonly from: string;
	readonly text: string;
	/** The number of the line it belongs to. */
	readonly line?: number;
}

const CJK = "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}]";
const RUNS = new RegExp(`(${CJK}+)|(?:(?!${CJK})[\\p{L}\\p{N}])+`, "gu");

/** Words for scripts that put spaces between them, pairs of neighbouring characters for Chinese, Japanese and Korean. */
export function words(text: string, singles = false): string[] {
	return [...new Set([...text.normalize("NFKC").toLowerCase().matchAll(RUNS)].flatMap(([run, cjk]) => {
		const chars = [...run];
		if (cjk === undefined || chars.length < 2) return [run];
		return [...chars.slice(1).map((c, i) => chars[i]! + c), ...(singles ? chars : [])];
	}))];
}

/** The part of a long text that says most about the question. */
export function around(text: string, question: string, most: number): string {
	if (text.length <= most) return text;
	const low = text.toLowerCase(), asked = words(question), found = asked.flatMap((w) => { const at: number[] = []; for (let i = low.indexOf(w); i >= 0 && at.length < 50; i = low.indexOf(w, i + w.length)) at.push(i); return at; });
	const from = found.map((i) => Math.max(0, Math.min(i - Math.round(most / 4), text.length - most))).map((f) => ({ f, has: asked.filter((w) => low.slice(f, f + most).includes(w)).length })).reduce((a, b) => b.has > a.has ? b : a, { f: 0, has: 0 }).f;
	return `${from ? "… " : ""}${text.slice(from, from + most)}${from + most < text.length ? " …" : ""}`;
}

/** The passages that share words with the question, best first; a rare word counts for more, and the newer wins a tie. */
export function search(passages: readonly Passage[], question: string): Passage[] {
	const read = passages.map((p) => ({ p, has: new Set(words(p.text, true)) }));
	const whole = new Set(words(question));
	// One character of a longer Chinese word says a little too: "how many nights" and "three nights" share only the one for
	// night. It counts for less than two together.
	const weight = new Map([...whole, ...words(question, true)].map((w) =>
		[w, (whole.has(w) ? 1 : 0.3) * Math.log(1 + read.length / (1 + read.filter((r) => r.has.has(w)).length))]));
	return read.map((r, i) => ({ p: r.p, i, score: [...weight].reduce((n, [w, v]) => n + (r.has.has(w) ? v : 0), 0) }))
		.filter((r) => r.score > 0).sort((a, b) => b.score - a.score || b.i - a.i).map((r) => r.p);
}
