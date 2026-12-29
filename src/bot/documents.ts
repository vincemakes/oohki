// What a document says, as text. A PDF, a letter or a table is nothing that a model can read as it lies there, and an ordinary Mac has
// no program that a Bot could use for it. So it is read once, when it is sent, and every Bot finds the text beside it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { canBox, runBoxed, type Boxed } from "./box.ts";

/** Of these the text is taken. */
export const READ = /\.(pdf|docx|pptx|xlsx)$/i;
/** Much more than a book. What is larger once it is unpacked is no document. */
const MOST = 40 << 20;

/** The text of it. Undefined: it is of no kind that is read here, or has no words in it, as a scanned page has none. `box`: what the reading of a PDF is held to. */
export async function textOf(name: string, bytes: Uint8Array, box: Pick<Boxed, "shut" | "person" | "scratch">): Promise<string | undefined> {
	try {
		const start = Buffer.from(bytes.subarray(0, 1_024)).toString("latin1"), of = OFFICE[path.extname(name).toLowerCase()];
		const text = start.includes("%PDF-") ? await pdf(bytes, box) : of && start.startsWith("PK") ? of(unpacked(bytes)) : "";
		return text.replace(/^\[[^\n]*\]$/gm, "").trim() ? text : undefined;
	} catch { return undefined; }
}

/** The Mac's own reader, page by page, so that a Bot can say where something stands. */
const PAGES = `ObjC.import("PDFKit"); function run([file]) { const pdf = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(file)), pages = []; for (let i = 0; !pdf.isNil() && i < pdf.pageCount; i++) pages.push("[page " + (i + 1) + "]\\n" + (ObjC.unwrap(pdf.pageAtIndex(i).string) || "")); return pages.join("\\n\\n"); }`;
async function pdf(bytes: Uint8Array, box: Pick<Boxed, "shut" | "person" | "scratch">): Promise<string> {
	if (!canBox) return "";
	const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "oohki-read-")), at = (name: string): string => path.join(dir, name);
	try {
		fs.writeFileSync(at("it.pdf"), bytes); fs.writeFileSync(at("pages.js"), PAGES); fs.mkdirSync(box.scratch, { recursive: true });
		// Whoever made it may have made it to break its reader, so that is held like a command of a Bot.
		const { end } = await runBoxed("/usr/bin/osascript -l JavaScript pages.js it.pdf > it.txt", { ...box, own: [dir], look: [], change: [], network: false, seconds: 30 });
		return end === 0 && fs.statSync(at("it.txt")).size <= MOST ? fs.readFileSync(at("it.txt"), "utf8") : "";
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

type Parts = (name: string) => string;
/** The files in a zip, by name: that is what these documents are. One that is not there is empty. All of them together are held to `MOST`. */
function unpacked(bytes: Uint8Array): Parts & { readonly names: readonly string[] } {
	const all = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = all.lastIndexOf("PK\x05\x06", undefined, "latin1"), parts = new Map<string, () => string>(); let left = MOST;
	for (let i = 0, at = all.readUInt32LE(end + 16); i < all.readUInt16LE(end + 10); i++) {
		const [how, size, name, more, said, from] = [all.readUInt16LE(at + 10), all.readUInt32LE(at + 20), all.readUInt16LE(at + 28), all.readUInt16LE(at + 30), all.readUInt16LE(at + 32), all.readUInt32LE(at + 42)] as const;
		parts.set(all.toString("utf8", at + 46, at + 46 + name), () => { const its = from + 30 + all.readUInt16LE(from + 26) + all.readUInt16LE(from + 28), packed = all.subarray(its, its + size); const it = how === 0 ? packed : inflateRawSync(packed, { maxOutputLength: left }); left -= it.length; return it.toString("utf8"); });
		at += 46 + name + more + said;
	}
	return Object.assign((name: string) => parts.get(name)?.() ?? "", { names: [...parts.keys()] });
}

const MEANS: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
const plain = (xml: string): string => xml.replace(/<[^>]*>/g, "").replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, n?: string, x?: string, name?: string) => name ? MEANS[name] ?? all : String.fromCodePoint(n ? Number(n) : parseInt(x!, 16)));
const every = (xml: string, tag: string): readonly { readonly has: (name: string) => string; readonly inside: string }[] => [...xml.matchAll(new RegExp(`<${tag}(\\s[^>]*?)?(?:/>|>([^]*?)</${tag}>)`, "g"))].map((m) => ({ has: (name) => plain(new RegExp(`\\s${name}="([^"]*)"`).exec(m[1] ?? "")?.[1] ?? ""), inside: m[2] ?? "" }));
/** What a part leads to, by the name it has for it. */
const leads = (xml: string): ReadonlyMap<string, string> => new Map(every(xml, "Relationship").map((r) => [r.has("Id"), r.has("Target")]));
const byNumber = (names: readonly string[], what: RegExp): readonly string[] => names.flatMap((n) => what.exec(n) ?? []).filter((n) => what.test(n)).sort((a, b) => Number(/\d+/.exec(a)) - Number(/\d+/.exec(b)));

/** A table has no more columns, and no day after the year 9999. */
const COLUMNS = 16_384, DAYS = 2_958_466;
const OFFICE: Readonly<Record<string, (part: ReturnType<typeof unpacked>) => string>> = {
	// A row of a table is one line, and what was taken out in a reviewed text is not there.
	".docx": (part) => plain(part("word/document.xml").replace(/<w:(del|instrText)\b[^>]*>[^]*?<\/w:\1>/g, "").replace(/<w:tr\b[^]*?<\/w:tr>/g, (row) => row.replace(/<\/w:p>(?=\s*<\/w:tc>)/g, "").replace(/<\/w:p>/g, " ").replace(/<\/w:tc>(?!\s*<\/w:tr>)/g, "\t").replace(/<\/w:tr>$/, "\n")).replace(/<w:tab\/>/g, "\t").replace(/<w:br\b[^>]*>|<\/w:p>/g, "\n")).trim(),
	".pptx": (part) => byNumber(part.names, /^ppt\/slides\/slide\d+\.xml$/).map((name, i) => `[slide ${i + 1}]\n${plain(part(name).replace(/<\/a:p>|<a:br\/>/g, "\n")).trim()}`).join("\n\n"),
	".xlsx": (part) => {
		const book = part("xl/workbook.xml"), at = leads(part("xl/_rels/workbook.xml.rels")), styles = part("xl/styles.xml"), words = every(part("xl/sharedStrings.xml"), "si").map((s) => said(s.inside));
		// A day is a number of days, and only the look of its cell says so.
		const looks = new Map(every(styles, "numFmt").map((f) => [f.has("numFmtId"), f.has("formatCode")])), isDay = every(every(styles, "cellXfs")[0]?.inside ?? "", "xf").map((x) => { const id = x.has("numFmtId"); return /[dy]/i.test((looks.get(id) ?? "").replace(/"[^"]*"|\\.|\[[^\]]*\]/g, "")) || Number(id) >= 14 && Number(id) <= 17 || id === "22"; });
		const first = Date.UTC(1899, 11, 30) + (/date1904="(1|true)"/.test(book) ? 1_462 : 0) * 86_400_000, day = (n: number): string => { const at = new Date(first + Math.round(n * 86_400) * 1_000).toISOString(); return n % 1 ? at.slice(0, 16).replace("T", " ") : at.slice(0, 10); };
		return every(book, "sheet").map((sheet) => {
			const target = at.get(sheet.has("r:id")) ?? "", rows = every(part(target.startsWith("/") ? target.slice(1) : `xl/${target}`), "row").map((row) => {
				const cells: string[] = [];
				for (const c of every(row.inside, "c")) {
					const kind = c.has("t"), value = plain(every(c.inside, "v")[0]?.inside ?? ""), place = [.../^[A-Z]*/.exec(c.has("r"))![0]].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0);
					if (place > COLUMNS) continue;
					cells[(place || cells.length + 1) - 1] = (kind === "s" ? words[Number(value)] ?? "" : kind === "inlineStr" ? said(c.inside) : kind === "b" ? value === "1" ? "TRUE" : "FALSE" : !kind && isDay[Number(c.has("s"))] && Number(value) > 0 && Number(value) < DAYS ? day(Number(value)) : value).replace(/\s+/g, " ");
				}
				return cells.some(Boolean) ? `${row.has("r")}\t${Array.from(cells, (x) => x ?? "").join("\t")}` : "";
			});
			return `[sheet ${sheet.has("name")}: the number of the row, then its cells]\n${rows.filter(Boolean).join("\n")}`;
		}).join("\n\n");
	},
};
/** A text in a table is in pieces when a word in it looks different. How it is spoken stands beside it in some languages. */
const said = (xml: string): string => every(xml.replace(/<rPh\b[^]*?<\/rPh>/g, ""), "t").map((t) => plain(t.inside)).join("");
