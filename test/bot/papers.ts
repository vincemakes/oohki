// Documents that nobody has: each has the parts that a real one has, and no more.
import { deflateRawSync } from "node:zlib";

/** A zip as an office program writes one. */
export function zip(files: Readonly<Record<string, string>>): Buffer {
	const parts: Buffer[] = [], list: Buffer[] = []; let at = 0;
	for (const [name, text] of Object.entries(files)) {
		const called = Buffer.from(name), packed = deflateRawSync(text), size = Buffer.byteLength(text), head = Buffer.alloc(30), entry = Buffer.alloc(46);
		head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(size, 22); head.writeUInt16LE(called.length, 26);
		entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(size, 24); entry.writeUInt16LE(called.length, 28); entry.writeUInt32LE(at, 42);
		parts.push(head, called, packed); list.push(entry, called); at += 30 + called.length + packed.length;
	}
	const all = Buffer.concat(list), end = Buffer.alloc(22), n = Object.keys(files).length;
	end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(at, 16);
	return Buffer.concat([...parts, all, end]);
}

const p = (...runs: string[]): string => `<w:p><w:pPr/>${runs.map((r) => `<w:r><w:t xml:space="preserve">${r}</w:t></w:r>`).join("")}</w:p>`;
export const LETTER = zip({ "word/document.xml": `<?xml version="1.0"?><w:document><w:body>${p("Offer")}${p("The boat costs ", "1,200 euro &amp; a sail.")}<w:p/><w:p><w:del w:id="1"><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:t>One</w:t><w:tab/><w:t>two</w:t><w:br/><w:t>three</w:t></w:r></w:p><w:tbl><w:tr><w:tc>${p("Oars")}</w:tc><w:tc>${p("40")}</w:tc></w:tr><w:tr><w:tc>${p("Sail")}${p("white")}</w:tc><w:tc>${p("310")}</w:tc></w:tr></w:tbl>${p("Bis bald, \u5408\u540c")}</w:body></w:document>` });

const c = (at: string, kind: string, inside: string): string => `<c r="${at}"${kind}>${inside}</c>`;
/** `old`: its days are counted as an old Mac did. */
export const table = (old = false): Buffer => zip({
	"xl/workbook.xml": `<workbook>${old ? "<workbookPr date1904=\"1\"/>" : ""}<sheets><sheet name="Costs" sheetId="1" r:id="rId1"/><sheet name="People &amp; days" sheetId="2" r:id="rId2"/></sheets></workbook>`,
	"xl/_rels/workbook.xml.rels": "<Relationships><Relationship Id=\"rId2\" Target=\"/xl/worksheets/sheet2.xml\"/><Relationship Id=\"rId1\" Target=\"worksheets/sheet1.xml\"/></Relationships>",
	"xl/styles.xml": "<styleSheet><numFmts count=\"2\"><numFmt numFmtId=\"164\" formatCode=\"dd/mm/yyyy\\ hh:mm\"/><numFmt numFmtId=\"165\" formatCode=\"[Red]#,##0.00&quot; day&quot;\"/></numFmts><cellStyleXfs><xf numFmtId=\"14\"/></cellStyleXfs><cellXfs><xf numFmtId=\"0\"/><xf numFmtId=\"14\"/><xf numFmtId=\"164\"/><xf numFmtId=\"165\"/></cellXfs></styleSheet>",
	"xl/sharedStrings.xml": "<sst><si><t>Day</t></si><si><r><rPr/><t>Fer</t></r><r><t xml:space=\"preserve\">ry </t></r><rPh sb=\"0\" eb=\"1\"><t>feri</t></rPh></si></sst>",
	"xl/worksheets/sheet1.xml": `<worksheet><cols><col min="1" max="1"/></cols><sheetData><row r="1">${c("A1", " t=\"s\"", "<v>0</v>")}${c("C1", " t=\"inlineStr\"", "<is><t>Euro\nnet</t></is>")}</row><row r="2">${c("A2", " s=\"1\"", "<v>46385</v>")}<c r="B2" s="3"/>${c("C2", " s=\"3\"", "<f>SUM(C3:C4)</f><v>1123.5</v>")}${c("AB2", " t=\"b\"", "<v>1</v>")}</row><row r="3"/><row r="7">${c("A7", " s=\"2\"", "<v>46385.75</v>")}${c("B7", " t=\"s\"", "<v>1</v>")}</row></sheetData></worksheet>`,
	"xl/worksheets/sheet2.xml": `<worksheet><sheetData><row r="1">${c("A1", " t=\"str\"", "<v>Ann</v>")}${c("B1", "", "<v>3</v>")}</row></sheetData></worksheet>`,
});

const slide = (...lines: string[]): string => `<p:sld>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join("")}</p:sld>`;
export const TALK = zip({ "ppt/slides/slide10.xml": slide("The end"), "ppt/slides/slide2.xml": slide("Boats", "and sails"), "ppt/slides/slide1.xml": slide("Hello"), "ppt/slides/_rels/slide1.xml.rels": "<x/>" });

/** A page for each text. One that is empty has no words on it, like a scanned one. */
export function pdf(...pages: readonly string[]): Buffer {
	const all = [`<< /Type /Catalog /Pages 2 0 R >>`, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", ...pages.flatMap((text, i) => {
		const draws = text ? `BT /F1 14 Tf 60 700 Td (${text}) Tj ET` : "60 60 200 200 re f"; return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${draws.length} >>\nstream\n${draws}\nendstream`];
	})];
	let body = "%PDF-1.4\n"; const at = all.map((o, i) => { const here = body.length; body += `${i + 1} 0 obj\n${o}\nendobj\n`; return here; }), end = body.length;
	return Buffer.from(`${body}xref\n0 ${all.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer << /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${end}\n%%EOF\n`, "latin1");
}
