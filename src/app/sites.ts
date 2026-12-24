// The sites that Bots have made and that need a server. A Bot that has tried one has said how it is started; that is kept, so that
// the person can open it with a click, days later too.
import fs from "node:fs";
import { writeWhole } from "../bot/index.ts";

/** `folder`: where its server runs, by its real path. `bot`: in whose box it is started, with `command`. `path`: where it begins. */
export interface Site { readonly folder: string; readonly bot: string; readonly command: string; readonly path: string; readonly title: string }
/** The site whose server runs in this folder. */
export type SiteOf = (folder: string) => Site | undefined;

export class Sites {
	readonly #file: string;
	readonly #all: Map<string, Site>;
	constructor(file: string) { this.#file = file; this.#all = new Map((fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as Site[] : []).map((s) => [s.folder, s])); }

	of(folder: string): Site | undefined { return this.#all.get(folder); }
	/** As it was last tried. But it begins at its front page, once somebody was there. */
	keep(tried: Site): void {
		const was = this.#all.get(tried.folder), now = was?.path === "/" && tried.path !== "/" ? { ...tried, path: was.path, title: was.title } : tried;
		if (JSON.stringify(was) === JSON.stringify(now)) return;
		this.#all.set(now.folder, now);
		writeWhole(this.#file, `${JSON.stringify([...this.#all.values()], null, "\t")}\n`);
	}
}
