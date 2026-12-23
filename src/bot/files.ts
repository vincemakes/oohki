import fs from "node:fs";

/** The whole text or nothing of it, whenever the power goes. */
export function writeWhole(file: string, text: string, mode = 0o644): void {
	fs.writeFileSync(`${file}.new`, text, { mode, flush: true });
	fs.renameSync(`${file}.new`, file);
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
