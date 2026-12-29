// How something is done, for all Bots: a folder for each, with a SKILL.md that says so. A Bot sees a line about each and reads
// the rest when it is about to do it. A Bot may put one there, but only with the person's yes to all of its text, since that is
// read as theirs from then on.
import fs from "node:fs";
import path from "node:path";
import createSkillsExtension, { type SkillsCatalog } from "@vincemakes/kiso-skills-ext";
import { defineTool, type ToolResult } from "@vincemakes/kiso-core";
import { writeWhole, type BotTool } from "../bot/index.ts";
import type { PageSkills } from "./api.ts";

/** Characters: of the line about one; of all these lines, since Claude Code cuts what is said of a tool, before 2.1.296 after 2,048;
 *  and of what a Bot may write, which somebody has to read on a card. */
const LINE = 160, LINES = 1_700, HOW = 8_000;
const NAME = /^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/;

const yes = (content: string): ToolResult => ({ content, isError: false }), no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
const string = (description: string) => ({ type: "string", description });
const cut = (text: string, most: number): string => text.length > most ? `${text.slice(0, most - 1).toWellFormed()}…` : text;
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const written = (name: string, when: string, how: string): string => `---\nname: ${name}\ndescription: >\n  ${oneLine(when)}\n---\n\n${how.trim()}\n`;
interface Given { readonly name: string; readonly when: string; readonly how: string }

export class Skills {
	/** Where they are. The person may put some there. */
	readonly folder: string;
	/** Where they are when they were removed or written anew. */
	readonly #gone: string;
	readonly #changed: () => void;
	readonly #watchers = new Set<() => void>();
	#there: SkillsCatalog = { entries: [], broken: [], body: () => ({ error: "" }) };
	/** `changed`: there are others now, so the Bots' tools say something else. */
	constructor(home: string, changed: () => void) { this.folder = path.join(home, "skills"); this.#gone = path.join(home, "skills-removed"); this.#changed = changed; }

	watch(w: () => void): () => void { this.#watchers.add(w); return () => { this.#watchers.delete(w); }; }

	get page(): PageSkills { return { there: this.#there.entries.map(({ name, description }) => ({ name, when: description })), broken: this.#there.broken }; }

	/** See what is there. */
	async look(): Promise<void> {
		const before = JSON.stringify(this.page);
		this.#there = (await createSkillsExtension({ roots: [this.folder] })).catalog!;
		if (JSON.stringify(this.page) === before) return;
		this.#changed();
		for (const w of this.#watchers) w();
	}

	/** All of them, whole. */
	get all(): { readonly name: string; readonly text: string }[] { return this.#there.entries.flatMap(({ name, description }) => { const is = this.#there.body(name); return "body" in is ? [{ name, text: written(name, description, is.body) }] : []; }); }
	/** What it says, or why it cannot be read. */
	read(name: string): string | undefined { const is = this.#there.body(name); return "body" in is ? is.body : undefined; }

	async remove(name: string): Promise<boolean> {
		const is = this.#there.entries.find((e) => e.name === name);
		if (!is) return false;
		this.#aside(is.dir);
		await this.look();
		return true;
	}
	#aside(dir: string): void {
		fs.mkdirSync(this.#gone, { recursive: true, mode: 0o700 });
		let n = 1;
		while (fs.existsSync(path.join(this.#gone, `${dir}-${n}`))) n++;
		fs.renameSync(path.join(this.folder, dir), path.join(this.#gone, `${dir}-${n}`));
	}

	/** Whether one is there already under this name. */
	has(name: string): boolean { return this.#there.entries.some((e) => e.name === name) || NAME.test(name) && fs.existsSync(path.join(this.folder, name)); }

	#wrong({ name, when, how }: Given): string | undefined {
		return !NAME.test(name) ? "Not kept. Its name is a few small letters, with hyphens between the words: weekly-report." : !oneLine(when) || oneLine(when).length > LINE ? `Not kept. Say in one line of at most ${LINE} characters when it is wanted.`
			: !how.trim() || how.length > HOW ? `Not kept. How it is done takes at most ${HOW} characters: the person reads all of it.` : undefined;
	}
	async #keep({ name, when, how }: Given): Promise<void> {
		// Where one is a link, the link is moved and what it leads to stays as it is.
		const is = this.#there.entries.find((e) => e.name === name), dir = path.join(this.folder, is?.dir ?? name);
		if (fs.existsSync(dir)) this.#aside(path.basename(dir));
		fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
		writeWhole(path.join(dir, "SKILL.md"), written(name, when, how), 0o600);
		await this.look();
	}

	tools(): BotTool[] {
		const { entries } = this.#there, lines: string[] = [], rest: string[] = [];
		for (const e of entries) { const line = `- ${e.name}: ${cut(oneLine(e.description), LINE)}`; if ([...lines, line].join("\n").length <= LINES) lines.push(line); else rest.push(e.name); }
		const read: BotTool = {
			tool: defineTool<{ name: string }>({
				name: "read_skill", description: `How some things are done here, agreed to by the person. Read one before you do what it is for:\n${lines.join("\n")}${rest.length ? `\n${cut(`Also: ${rest.join(", ")}`, 200)}` : ""}`,
				parameters: { type: "object", required: ["name"], additionalProperties: false, properties: { name: { type: "string" } } },
				idempotent: true, effects: { concurrency: "shared" },
				execute: async ({ name }) => { const is = this.#there.body(name); return "body" in is ? yes(is.body) : no(`There is no "${cut(name, 60)}" to read (${is.error}). There is: ${this.#there.entries.map((e) => e.name).join(", ")}.`); },
			}),
			asks: () => false,
		};
		const keep: BotTool = {
			tool: defineTool<Given>({
				name: "keep_skill", description: "Keep how something is done, for later and for the person's other Bots: when it took corrections or several tries and will be wanted again. What they said that always holds is for remember. They see all of it and are asked first.",
				parameters: { type: "object", required: ["name", "when", "how"], additionalProperties: false, properties: { name: string("Like weekly-report. One that is there is replaced."), when: string("One line: when it is wanted."), how: string("Markdown. What to do, in what order, and what went wrong before.") } },
				execute: async (given) => { const wrong = this.#wrong(given); if (wrong) return no(wrong); await this.#keep(given); return yes(`Kept as ${given.name}.`); },
			}),
			// What would be refused anyway is not worth a card.
			asks: (given) => this.#wrong(given as unknown as Given) === undefined,
		};
		return [...(entries.length ? [read] : []), keep];
	}
}
