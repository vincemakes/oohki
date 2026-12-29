// A Bot with the tool, and a person with a home folder.
import fs from "node:fs";
import path from "node:path";
import { xcode } from "../../src/xcode/index.ts";
import { Simulators } from "../../src/xcode/simulators.ts";
import { does as doing, newHome, worker } from "../bot/scripted.ts";

export const SECRET = "the tax number is 4711";
/** Oohki's own watch, which only the limits of a whole Oohki ask. */
export async function one({ simulators = new Simulators({ sizes: async () => new Map(), shut: () => {} }) } = {}) {
	const person = fs.realpathSync(newHome()), docs = path.join(person, "Documents"), work = path.join(person, "Work"); for (const d of [docs, work]) fs.mkdirSync(d);
	fs.writeFileSync(path.join(docs, "tax.txt"), SECRET); fs.writeFileSync(path.join(work, "a.txt"), "look"); fs.writeFileSync(path.join(work, "a.xctestrun"), "theirs");
	const s = worker({ person }), counted: unknown[] = [], own = s.bots.filesOf("nest"); await doing(s, [{ tool: "read_file", input: { path: `${work}/a.txt` } }], true);
	const { tool, asks, forProgram, first } = xcode("nest", s.bots, { counts: (o) => { counted.push(o); } }, simulators)[0]!;
	return { person, oohki: fs.realpathSync(s.home), docs, work, own, asks, forProgram, first, counted, simulators, scratch: s.bots.boxOf("nest").scratch, does: async (input: object, signal?: AbortSignal) => { const r = await tool.execute(input as never, { signal } as never); return { text: String(r.content), failed: r.isError }; } };
}
