import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** The whole text or nothing of it, whenever the power goes. */
export function writeWhole(file: string, text: string, mode = 0o644): void {
	fs.writeFileSync(`${file}.new`, text, { mode, flush: true });
	fs.renameSync(`${file}.new`, file);
}

/** A copy of a file, at a path within `dir`. `source`: the real path of the file. A Bot may lay links in both places meanwhile: none is followed.
 *  It is whole or not there, and takes the place of one that was there before. */
export function copyInto(dir: string, source: string, at: string): string {
	const steps = at.split(path.sep), name = steps.pop()!, to = steps.reduce((above, step) => {
		const next = path.join(above, step);
		if (!fs.lstatSync(next, { throwIfNoEntry: false })) fs.mkdirSync(next);
		if (!fs.lstatSync(next).isDirectory()) throw new Error(`${next} is not a folder`);
		return next;
	}, dir), file = fs.openSync(source, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
	try {
		if (fs.realpathSync.native(source) !== source || !fs.fstatSync(file).isFile()) throw new Error(`${source} is not there any more`);
		if (fs.realpathSync.native(to) !== path.join(fs.realpathSync.native(dir), ...steps)) throw new Error(`${to} is not a folder of its own`);
		const part = path.join(to, `.${randomUUID()}`);
		try { fs.writeFileSync(part, fs.readFileSync(file), { flag: "wx" }); fs.renameSync(part, path.join(to, name)); } finally { fs.rmSync(part, { force: true }); }
	} finally { fs.closeSync(file); }
	return path.join(to, name);
}

/** A few words of text kept in a file of their own: what the person has opened. */
export class KeptList {
	readonly #file: string;
	constructor(file: string) { this.#file = file; }
	all(): string[] { return fs.existsSync(this.#file) ? JSON.parse(fs.readFileSync(this.#file, "utf8")) as string[] : []; }
	#keep(all: readonly string[]): void { writeWhole(this.#file, `${JSON.stringify(all, null, "\t")}\n`); }
	add(one: string): void { if (!this.all().includes(one)) this.#keep([...this.all(), one]); }
	remove(one: string): boolean {
		const all = this.all(), left = all.filter((x) => x !== one);
		if (left.length < all.length) this.#keep(left);
		return left.length < all.length;
	}
}
