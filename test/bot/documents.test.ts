// What a document says, as text: what a Bot reads when a file was sent that no model can read as it is.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canBox } from "../../src/bot/box.ts";
import { textOf } from "../../src/bot/documents.ts";
import { LETTER, pdf, table, TALK, zip } from "./papers.ts";
import { newHome } from "./scripted.ts";

const read = (name: string, bytes: Uint8Array): Promise<string | undefined> => textOf(name, bytes, { shut: [os.homedir()], person: os.homedir(), scratch: path.join(fs.realpathSync(newHome()), "scratch") });

test("a letter: its lines, a row of a table in one of them, and not what was struck out", async () => {
	assert.equal(await read("Offer.DOCX", LETTER), "Offer\nThe boat costs 1,200 euro & a sail.\nOne\ttwo\nthree\nOars\t40\nSail white\t310\nBis bald, \u5408\u540c");
});

test("a table: every sheet by its name, each cell in its column, and a day as a day", async () => {
	const costs = (day: string): string => `[sheet Costs: the number of the row, then its cells]\n1\tDay\t\tEuro net\n2\t${day}\t\t1123.5${"\t".repeat(25)}TRUE\n7\t${day} 18:00\tFerry \n\n[sheet People & days: the number of the row, then its cells]\n1\tAnn\t3`;
	assert.equal(await read("costs.xlsx", table()), costs("2026-12-29")); assert.equal(await read("costs.xlsx", table(true)), costs("2030-12-30"));
});

test("slides: in their order", async () => { assert.equal(await read("talk.pptx", TALK), "[slide 1]\nHello\n\n[slide 2]\nBoats\nand sails\n\n[slide 3]\nThe end"); });

test("a PDF: page by page, whatever it is called; and of one that is only pictures there is none", { skip: !canBox }, async () => {
	const [two, none] = await Promise.all([read("offer", pdf("The boat costs 1,200 euro.", "", "Bye.")), read("scan.pdf", pdf("", ""))]);
	assert.match(two!, /^\[page 1\]\nThe boat costs 1,200 euro\.\s+\[page 2\]\s+\[page 3\]\nBye\.\s*$/); assert.equal(none, undefined);
});

test("what is something else, broken or made to break its reader has no text, and nothing comes of it", async () => {
	const sheet = (row: string): Buffer => zip({ "xl/workbook.xml": "<sheet name=\"A\" r:id=\"a\"/>", "xl/_rels/workbook.xml.rels": "<Relationship Id=\"a\" Target=\"a.xml\"/>", "xl/a.xml": row });
	const bomb = zip({ "word/document.xml": `<w:t>x</w:t>${" ".repeat(50 << 20)}` }), all: [string, Buffer][] = [["a.zip", LETTER], ["a.csv", Buffer.from("a,b")], ["a.docx", Buffer.from("PK\x03\x04 and no more")], ["a.xlsx", LETTER], ["a.docx", LETTER.subarray(0, 300)], ["a.docx", bomb], ["a.pdf", Buffer.from("%PDF-1.4 and no more")], ["empty.pdf", Buffer.alloc(0)], ["a.xlsx", sheet("<row r=\"1\"><c r=\"ZZZZZZZ1\"><v>1</v></c></row>")]];
	assert.deepEqual(await Promise.all(all.map(([name, bytes]) => read(name, bytes))), all.map(() => undefined));
});
