// A web page as the text one reads on it. No list of all that HTML can be: tags are told from text, what is not shown is
// left out, and the few kinds that carry meaning in plain text keep it.

export interface PageText {
	readonly title: string;
	/** What it is about. */
	readonly text: string;
	/** With its menus, its foot and what it shows only when asked, such as an answer under its question. */
	readonly whole: string;
	/** Where the links that one sees on it lead. */
	readonly links: readonly string[];
}

/** Not text, or not for reading. */
const LEFT_OUT = new Set(["script", "style", "template", "svg", "math", "iframe", "object", "canvas", "video", "audio", "textarea", "select"]);
/** Seldom what one came for. */
const AROUND = new Set(["nav", "footer", "button", "dialog"]);
/** What is in these is text, whatever it looks like. */
const RAW = new Set(["script", "style", "textarea", "title", "iframe"]);
const EMPTY = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const APART = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "table", "article", "main", "section", "figure", "form", "dl", "hr", "pre", "aside", "dialog"]);
const ON_A_LINE = new Set(["div", "br", "tr", "li", "dt", "dd", "header", "figcaption", "address", "details", "summary", "option", "caption"]);
const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6", "summary", "dt"];

// What follows is how browsers read pages whose tags do not match, as far as it decides what is seen.
/** Elements that nobody has to close: which ones a new one ends. */
const ENDS = new Map(Object.entries({ li: ["li"], dt: ["dt", "dd"], dd: ["dt", "dd"], td: ["td", "th"], th: ["td", "th"], tr: ["td", "th", "tr"], tbody: ["td", "th", "tr", "thead", "tbody"], tfoot: ["td", "th", "tr", "tbody"], option: ["option"] }));
const NOT_IN_P = new Set([...APART, "div", "ul", "ol", "nav", "footer", "header", "address", "details", "fieldset"]);
/** These end wherever their end tag stands. */
const FORMATS = new Set(["a", "b", "big", "code", "em", "font", "i", "nobr", "s", "small", "strike", "strong", "tt", "u"]);
/** Past these one does not look for what an end tag, or a new element, ends. */
const HOLDS = { items: new Set(["ul", "ol", "dl", "table", "select"]), cell: new Set(["table", "td", "th", "caption"]), table: new Set(["table"]), block: new Set([...NOT_IN_P, ...ON_A_LINE, ...LEFT_OUT, "ul", "ol", "td", "th", "button"]) };
type Held = keyof typeof HOLDS;
interface Open { readonly name: string; readonly drops: boolean; readonly hides: boolean; readonly around: boolean; /** Where the nearest that holds is, itself included. */ readonly held: Readonly<Record<Held, number>>; ended?: boolean }
const NOTHING_HELD: Readonly<Record<Held, number>> = { items: -1, cell: -1, table: -1, block: -1 };

const NAMED = new Map(Object.entries({
	amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ensp: " ", emsp: " ", thinsp: " ", shy: "", zwnj: "", zwj: "", hellip: "\u2026", ndash: "\u2013", mdash: "\u2014", minus: "\u2212", bull: "\u2022", middot: "\u00b7",
	lsquo: "\u2018", rsquo: "\u2019", sbquo: "\u201a", ldquo: "\u201c", rdquo: "\u201d", bdquo: "\u201e", laquo: "\u00ab", raquo: "\u00bb", lsaquo: "\u2039", rsaquo: "\u203a", larr: "\u2190", rarr: "\u2192", uarr: "\u2191", darr: "\u2193",
	copy: "\u00a9", reg: "\u00ae", trade: "\u2122", deg: "\u00b0", plusmn: "\u00b1", times: "\u00d7", divide: "\u00f7", frac12: "\u00bd", frac14: "\u00bc", frac34: "\u00be", sup2: "\u00b2", sup3: "\u00b3", micro: "\u00b5", para: "\u00b6", sect: "\u00a7", euro: "\u20ac", pound: "\u00a3", yen: "\u00a5", cent: "\u00a2", iexcl: "\u00a1", iquest: "\u00bf",
	szlig: "\u00df", aelig: "\u00e6", AElig: "\u00c6", oslash: "\u00f8", Oslash: "\u00d8", aring: "\u00e5", Aring: "\u00c5", eth: "\u00f0", thorn: "\u00fe", inodot: "\u0131", oelig: "\u0153", OElig: "\u0152", le: "\u2264", ge: "\u2265", ne: "\u2260", asymp: "\u2248", infin: "\u221e",
}));
/** `eacute` and the like: a letter and the mark on it. */
const MARKS = new Map(Object.entries({ grave: "\u0300", acute: "\u0301", circ: "\u0302", tilde: "\u0303", uml: "\u0308", cedil: "\u0327", caron: "\u030c" }));

export function decoded(s: string): string {
	return s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]\w{1,9}));/gi, (whole, ten: string | undefined, sixteen: string | undefined, name: string | undefined) => {
		if (name) { const [, letter, mark] = /^([a-z])(\w+)$/i.exec(name)!; return NAMED.get(name) ?? (MARKS.has(mark!) ? `${letter}${MARKS.get(mark!)}`.normalize("NFC") : whole); }
		const n = ten ? Number(ten) : parseInt(sixteen!, 16);
		return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : "";
	});
}

/** Gathers text and keeps breaks and bullets back until something follows them. */
class Writer {
	#out: string[] = [];
	#break = 0;
	#before = "";
	#space = false;
	break(lines: 1 | 2): void { this.#break = Math.max(this.#break, lines); this.#space = false; }
	begin(mark: string): void { this.break(1); this.#before = mark; }
	put(text: string): void {
		const words = text.trim();
		if (words) this.#add((this.#space || /^\s/.test(text)) && !this.#break && this.#out.length ? ` ${words}` : words);
		if (words ? /\s$/.test(text) : text) this.#space = true;
	}
	/** As it is. */
	raw(text: string): void { this.break(2); this.#add(text); this.break(2); }
	#add(text: string): void {
		if (this.#break && this.#out.length) this.#out.push("\n".repeat(this.#break));
		this.#out.push(this.#before, text);
		this.#break = 0; this.#before = ""; this.#space = false;
	}
	get text(): string { return this.#out.join(""); }
}

/** For counting who came from where. They make an address long and lead nowhere else. */
const COUNTING = /^(utm_\w+|fbclid|gclid|msclkid|spm)$/;
/** Longer ones are no use to anybody. */
const LONGEST = 2_000;
export function leadsTo(href: string, base: URL): URL | undefined {
	let url: URL;
	try { url = new URL(href.trim(), base); } catch { return undefined; }
	if (!/^https?:$/.test(url.protocol) || url.href.length > LONGEST) return undefined;
	url.hash = "";
	const asked = url.search.slice(1).split("&"), kept = asked.filter((one) => !COUNTING.test(one.split("=", 1)[0]!));
	if (kept.length < asked.length) url.search = kept.join("&");
	return url;
}

export function pageText(html: string, address: URL): PageText {
	const whole = new Writer(), body = new Writer(), main = new Writer(), article = new Writer(), links = new Set<string>();
	const stack: Open[] = [], places = new Map<string, number[]>(), open = (name: string): number => places.get(name)?.length ?? 0;
	/** `room`: for addresses. A page can make a few letters into a long one, a hundred thousand times. */
	let base = address, title = "", dropped = 0, hidden = 0, around = 0, cells = 0, room = 2_000_000, at = 0, pre: string | undefined, link: { readonly to: URL; readonly depth: number; text: string } | undefined;
	const each = (what: (w: Writer) => void): void => { what(whole); if (around || hidden) return; what(body); if (open("main")) what(main); if (open("article")) what(article); };
	const say = (text: string): void => { if (pre !== undefined) pre += text; else if (link) link.text += text; else each((w) => w.put(text)); };
	const apart = (lines: 1 | 2): void => { if (pre !== undefined) { if (lines === 1) pre += "\n"; } else if (link) link.text += " "; else each((w) => w.break(lines)); };
	const endLink = (): void => {
		const { to, text } = link!, words = text.trim();
		link = undefined;
		if (words) links.add(to.href);
		say((/^\s/.test(text) ? " " : "") + (words && `[${words}](${to.origin === address.origin ? to.pathname + to.search : to.href})`) + (/\s$/.test(text) ? " " : ""));
	};
	const endPre = (): void => { const text = pre!.replace(/^\n/, "").trimEnd(); pre = undefined; if (text) each((w) => w.raw(`\`\`\`\n${text}\n\`\`\``)); };
	const lists = (): number => open("ul") + open("ol");
	const between = (name: string, outer: number): 0 | 1 | 2 => name === "ul" || name === "ol" ? outer ? 1 : 2 : APART.has(name) ? 2 : ON_A_LINE.has(name) ? 1 : 0;
	/** It counts no more, whether or not what is in it goes on. */
	const over = (one: Open): void => { one.ended = true; places.get(one.name)!.pop(); if (one.drops) dropped--; if (one.hides) hidden--; if (one.around) { if (link) endLink(); around--; } };
	const close = (): void => {
		const one = stack.at(-1)!, lines = between(one.name, lists() - 1);
		if (!dropped && !one.ended) { if (one.name === "pre" && open("pre") === 1 && pre !== undefined) endPre(); if (lines) apart(lines); }
		if (!one.ended) over(one);
		stack.pop();
	};
	/** Ends the nearest of these, and what is in it, unless something that holds them comes first. */
	const end = (names: readonly string[], held: Held): boolean => {
		const nearest = Math.max(...names.map((n) => places.get(n)?.at(-1) ?? -1));
		if (nearest < 0) return false;
		if (nearest < (stack.at(-1)?.held[held] ?? -1)) { if (!FORMATS.has(names[0]!)) return false; over(stack[nearest]!); return true; }
		while (stack.length > nearest) close();
		return true;
	};

	while (at < html.length) {
		const next = html.indexOf("<", at), upTo = next < 0 ? html.length : next;
		if (upTo > at && !dropped) { const text = decoded(html.slice(at, upTo)); say(pre !== undefined ? text : text.replace(/[\s\u00a0]+/g, " ")); }
		at = upTo;
		if (next < 0) break;
		if (html.startsWith("<!--", at)) { const to = html.indexOf("-->", at + 4); at = to < 0 ? html.length : to + 3; continue; }
		if (/[!?]/.test(html[at + 1] ?? "")) { const to = html.indexOf(">", at); at = to < 0 ? html.length : to + 1; continue; }
		const tag = /<(\/?)([a-z][^\s/>]*)/iy;
		tag.lastIndex = at;
		const [found, closing, given] = tag.exec(html) ?? [];
		if (!found) { if (!dropped) say("<"); at++; continue; }
		const name = given!.toLowerCase(), has = new Map<string, string>(), one = /[\s/]*(?:([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"'][^\s>]*)))?)?/y;
		at += found.length;
		for (;;) {
			one.lastIndex = at;
			const [text, key, ...values] = one.exec(html)!;
			at += text.length;
			if (key) { if (!has.has(key.toLowerCase())) has.set(key.toLowerCase(), decoded(values.find((v) => v !== undefined) ?? "")); }
			else if (text === "" || at >= html.length) break;
		}
		if (at >= html.length) break;
		const itself = html[at] === ">" && html[at - 1] === "/";
		at++;

		if (closing) {
			if (name === "a" && link && (places.get("a")?.at(-1) ?? -1) < link.depth) { while (stack.length > link.depth && !HOLDS.block.has(stack.at(-1)!.name)) close(); endLink(); }
			else end([name], HOLDS.cell.has(name) || /^t(r|body|head|foot)$/.test(name) ? "table" : name === "li" ? "items" : HOLDS.block.has(name) ? "cell" : "block");
			continue;
		}
		if (RAW.has(name)) {
			const last = new RegExp(`</${name}`, "gi");
			last.lastIndex = at;
			const until = last.exec(html)?.index ?? html.length;
			if (name === "title" && !dropped) title ||= decoded(html.slice(at, Math.min(until, at + 1_000))).replace(/\s+/g, " ").trim().slice(0, 300);
			at = until;
			continue;
		}
		if ((open("svg") || open("math")) && (HOLDS.block.has(name) || FORMATS.has(name)) && name !== "a" && !LEFT_OUT.has(name) && !open("foreignobject")) end(["svg", "math"], "table");
		if (NOT_IN_P.has(name)) end(["p"], "cell");
		const ends = ENDS.get(name);
		if (ends) while (end(ends, "items"));
		const hides = has.has("hidden") || (name === "dialog" && !has.has("open")) || has.get("aria-hidden") === "true" || /display:\s*none/i.test(has.get("style") ?? "");
		// Within a link or a text that keeps its form, what is hidden is only in the way.
		const drops = LEFT_OUT.has(name) || (hides && (!!link || pre !== undefined));
		const single = EMPTY.has(name) || (itself && (/^(svg|math)$/.test(name) || open("svg") + open("math") > 0));
		// A question that opens its answer is often a button in a heading.
		const aside = AROUND.has(name) && !(name === "button" && HEADINGS.some(open));
		if (!dropped && !drops && !(single && hides)) {
			const lines = between(name, lists());
			if (name === "base" && has.has("href")) base = leadsTo(has.get("href")!, address) ?? base;
			else if (name === "a") {
				if (link) endLink();
				const href = has.get("href"), to = href === undefined || href.trim().startsWith("#") || room <= 0 || hides || hidden ? undefined : leadsTo(href, base);
				if (to) { room -= to.href.length; link = { to, text: "", depth: stack.length }; }
			}
			else if (name === "img") { if (link && has.get("alt")) say(has.get("alt")!); }
			else if (name === "td" || name === "th") { if (!hides) say(cells++ ? " | " : " "); }
			else if ((name === "pre" || aside) && link) endLink();
			if (lines) apart(lines);
			if (name === "tr") cells = 0;
		}
		// A link that one sees is held apart: it may begin in one block and end in another.
		if (single || (name === "a" && link && !dropped && !drops)) continue;
		let held = stack.at(-1)?.held ?? NOTHING_HELD;
		if (HOLDS.block.has(name) || HOLDS.cell.has(name)) held = Object.fromEntries(Object.entries(HOLDS).map(([k, names]) => [k, names.has(name) ? stack.length : held[k as Held]])) as Record<Held, number>;
		if (!places.has(name)) places.set(name, []);
		places.get(name)!.push(stack.length);
		stack.push({ name, drops, hides, around: aside, held });
		if (drops) dropped++;
		if (hides) hidden++;
		if (aside) around++;
		if (dropped) continue;
		if (name === "main" || name === "article") apart(2);
		else if (name === "pre") pre ??= "";
		else if (pre === undefined && !link) { if (name === "li") each((w) => w.begin("- ")); else if (/^h[1-6]$/.test(name)) each((w) => w.begin(`${"#".repeat(Number(name[1]))} `)); }
	}
	if (link) endLink();
	while (stack.length) close();
	const best = [main.text, article.text].find((t) => t && t.length * 3 >= body.text.length) ?? (body.text || whole.text);
	return { title, text: best, whole: whole.text, links: [...links] };
}

const LINK = String.raw`\[((?:[^[\]\n]|\[[^[\]\n]*\])*)\]\((?:[^()\s]|\([^()\s]*\))*\)`;
const wide = (s: string): number => [...s].reduce((n, c) => n + (c >= "\u2e80" ? 2 : 1), 0);
/** The same with fewer addresses: on many pages they are half of it. Within a sentence the words of a link stay. A line that
 *  is mostly links keeps the address of the longest, and a headline keeps its own. A long row of short links is a menu. */
export function brief(text: string): string {
	const menu = new RegExp(String.raw`(?:^- \[[^\]\n]{1,30}\]\(\S*\)(?: ?\S)?$\n?){8,}`, "gm"), link = new RegExp(LINK, "g");
	const line = (whole: string): string => {
		const links = [...whole.matchAll(link)].map((m) => ({ all: m[0], size: wide(m[1]!) })), most = links.reduce((a, b) => b.size > a.size ? b : a, { all: "", size: 0 });
		const mostly = links.reduce((n, l) => n + l.size, 0) * 2 >= wide(whole.replace(link, "$1"));
		return whole.replace(link, (all, words: string) => wide(words) >= 24 || (mostly && all === most.all) ? all : words);
	};
	return text.split(/(^```\n[^]*?\n```$)/m).map((piece, i) => i % 2 ? piece : piece
		.replace(menu, (m) => `(${m.match(/^- /gm)!.length} links left out)${/\n*$/.exec(m)![0]}`)
		.split("\n").map(line).join("\n")).join("");
}
