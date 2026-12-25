// A Bot's hands: files and commands. In its own folder, and in that of a goal it is in on, it does as it likes. The person's
// folders are shut until they open one, and then it may look; to change something there, or to use the internet, it has a yes each time.
import fs from "node:fs";
import path from "node:path";
import { defineTool, type Tool, type ToolContext, type ToolResult } from "@vincemakes/kiso-core";
import { diskPath, editFileTool, readFileTool, writeFileTool, type WorkspaceToolsOptions } from "@vincemakes/kiso-tools-node";
import { canBox, hasXcode, runBoxed, type Ran } from "./box.ts";
import { KeptList } from "./files.ts";
import { runTests, SIMULATOR, TEST, type Tests } from "./simulator.ts";
import type { BotTool } from "./tools.ts";
import { CUT_OFF } from "./turns.ts";

const yes = (content: string): ToolResult => ({ content, isError: false });
const no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
export const within = (dir: string, p: string): boolean => p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);

const isFile = (full: string): boolean => { try { return fs.statSync(full).isFile(); } catch { return false; } };
const isFolder = (full: string): boolean => { try { return fs.statSync(full).isDirectory(); } catch { return false; } };

/** A folder that a Bot has together with others, and what the person calls it. */
export interface Shared { readonly dir: string; readonly name: string }

/** Which folders a Bot can reach. */
export class Reach {
	readonly own: string;
	readonly person: string;
	readonly #oohki: string;
	readonly #opened: KeptList;
	readonly #shared: () => readonly Shared[];
	readonly #lent: () => readonly string[];

	/** `lent`: folders that are open to it as long as something else lasts. */
	constructor({ dir, oohki, person, shared = () => [], lent = () => [] }: { readonly dir: string; readonly oohki: string; readonly person: string; readonly shared?: () => readonly Shared[]; readonly lent?: () => readonly string[] }) {
		fs.mkdirSync(path.join(dir, "files"), { recursive: true });
		const files = path.join(fs.realpathSync.native(dir), "files");
		this.own = fs.realpathSync.native(files);
		if (this.own !== files) throw new Error(`${files} leads to ${this.own}. A Bot's own folder has to be a real one: it may do there as it likes.`);
		this.person = fs.realpathSync.native(person);
		this.#oohki = fs.realpathSync.native(oohki);
		this.#opened = new KeptList(path.join(dir, "opened.json"));
		this.#shared = shared;
		this.#lent = lent;
	}

	/** Where it works as it likes: its own folder first. */
	mine(): string[] { return [this.own, ...this.#shared().map((s) => s.dir)]; }
	/** Opened to this Bot by a yes of its own, and until the person closes it. */
	opened(): string[] { return this.#opened.all(); }
	/** All that it may look into and not change. */
	look(): string[] { return [...new Set([...this.opened(), ...this.#lent()])]; }
	open(p: string): void { this.#opened.add(this.full(p)); }
	/** `p`: as it is kept, or as it is shown. */
	close(p: string): boolean { return this.#opened.remove(this.opened().find((d) => d === p || this.shown(d) === p) ?? p); }

	/** Where a name leads once every link is followed, spelled as the disk spells it: to a Mac, ~/library is ~/Library. */
	full(p: string): string { return diskPath(path.resolve(this.own, p.replace(/^~(?=\/|$)/, this.person))).replace(/^\/System\/Volumes\/Data(?=\/)/, ""); }
	/** The folder that makes it reachable, if one does. */
	root(p: string): string | undefined { const full = this.full(p); return [...this.mine(), ...this.look()].find((d) => within(d, full)); }
	/** As the person would write it. */
	shown(p: string): string {
		const full = this.full(p), shared = this.#shared().find((s) => within(s.dir, full));
		return shared ? path.join(shared.name, path.relative(shared.dir, full)) : within(this.own, full) ? path.relative(this.own, full) || "." : within(this.person, full) ? path.join("~", path.relative(this.person, full)) : full;
	}
	/** The folder a path is about: the one it is, or the one it is in. */
	folder(p: string): string { const full = this.full(p); return isFolder(full) ? full : path.dirname(full); }
	/** Shut whatever is opened. */
	get shut(): string[] { return [this.person, this.#oohki]; }

	/** Whether it is written as something in a folder where Bots work. A link there may lead elsewhere by the time it is used. */
	isMine(p: string): boolean { const at = path.resolve(this.own, p.replace(/^~(?=\/|$)/, this.person)); return this.mine().some((d) => within(d, at) || within(d, this.full(p))); }
	/** Why this can never be opened. */
	never(p: string): string | undefined {
		const full = this.full(p);
		if (!isFolder(full)) return "There is no such folder.";
		if (within(this.#oohki, full)) return "This is Oohki's own. It is never opened.";
		if (within(full, this.person) || within(full, this.#oohki)) return "This is never opened as a whole. Ask for the one folder in it that you need.";
		if (within(this.person, full) && /^(Library|\..*)$/.test(path.relative(this.person, full).split(path.sep)[0]!)) return "This holds settings, mail and keys. It is never opened.";
		return undefined;
	}
}

const LISTED = 200;
function list(dir: string): string {
	const all = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== ".DS_Store").sort((a, b) => a.name.localeCompare(b.name));
	const lines = all.slice(0, LISTED).map((e) => e.isDirectory() ? `${e.name}/` : e.isFile() ? `${e.name}  ${fs.statSync(path.join(dir, e.name)).size} bytes` : e.name);
	return [...lines, ...(all.length > LISTED ? [`${all.length - LISTED} more left out`] : []), ...(all.length ? [] : ["It is empty."])].join("\n");
}

/** As far as its beginning tells. A picture read as text costs much and says nothing. */
function isText(full: string): boolean {
	if (!fs.statSync(full).isFile()) return false;
	const file = fs.openSync(full, "r"), start = Buffer.alloc(4_096);
	try { return !start.subarray(0, fs.readSync(file, start, 0, start.length, 0)).includes(0); } finally { fs.closeSync(file); }
}

const string = (description: string) => ({ type: "string", description });
const PATH = string("In your folder, or a full path, also from ~.");

/** What a command prints when the box holds it back. */
const MET = /Operation not permitted|\bEPERM\b|resolve host|ENOTFOUND|EAI_AGAIN|nodename nor servname/i;

/** What a command has come to. */
function told({ output, end, loose }: Ran, seconds: number, limits = ""): ToolResult {
	if (end === 0) return yes([output || "Done. It printed nothing.", limits].filter(Boolean).join("\n"));
	const why = end === "time" ? `Stopped: it took longer than ${seconds} second${seconds === 1 ? "" : "s"}.` : end === "stopped" ? CUT_OFF : end === "broken" ? "It was cut off." : `exit ${end}`, rest = loose ? "Something it started may still be running, held to what this command was allowed." : "";
	return { content: [why, rest, output, limits].filter(Boolean).join("\n"), isError: true };
}

/** `scratch`: see `runBoxed`. `agreed`: whether the person said yes to this very call. */
export function handTools(reach: Reach, scratch: string, agreed: (session: string, call: string) => boolean, web: () => boolean = () => false): BotTool[] {
	/** Which version of a file the model has seen, by stretch and file. What it has not seen it cannot write over. */
	const seen = new Map<string, string>(), key = (session: string | undefined, full: string): string => `${session} ${full}`;
	const observedRevision = (session: string | undefined, full: string): string | undefined => seen.get(key(session, full));
	const shutOff = (p: string): ToolResult => no(reach.never(reach.folder(p)) ?? `${p} is shut to you. Read in that folder with read_file first: the person is asked to open it.`);

	/** kiso's own tool, let loose on the one folder that the path is in. */
	const inFolder = (make: (o: WorkspaceToolsOptions) => Tool<any>, description: string): Tool<any> => {
		const model = make({ workspaceRoot: reach.own, observedRevision }), { path: _, ...properties } = (model.parameters as { properties: Record<string, unknown> }).properties;
		return {
			...model, description, parameters: { ...model.parameters, properties: { path: PATH, ...properties } },
			execute: async (input: { path: string }, ctx: ToolContext) => {
				const full = reach.full(input.path), root = reach.root(input.path);
				if (!root) return shutOff(input.path);
				if (model.name === "read_file" && fs.existsSync(full)) {
					if (fs.statSync(full).isDirectory()) return yes(list(full));
					if (!isText(full)) return no("It is not text. A command may get something out of it.");
				}
				const result = await make({ workspaceRoot: root, observedRevision }).execute({ ...input, path: path.relative(root, full) }, ctx);
				const [, text, revision] = /^([^]*?)\n?\[?(rev:\w+)\]?\s*$/.exec(String(result.content)) ?? [];
				if (revision === undefined) return result;
				if (!result.isError) seen.set(key(ctx.sessionId, full), revision);
				return { ...result, content: text! };
			},
		};
	};
	/** The folder that has to be opened before this can be read, if it can be. */
	const opens = (p: string): string | undefined => { const folder = reach.folder(p); return reach.root(p) || reach.never(folder) ? undefined : folder; };
	const open = (p: string): void => { const folder = opens(p); if (folder !== undefined) reach.open(folder); };
	const read = inFolder(readFileTool, "Read a file, or see what is in a folder. Of a long file, the first 200 lines and how to go on. The first time in a folder of theirs, they are asked to open it: begin with the folder that holds all you need.");
	/** Theirs, and it would happen. What is refused anyway is not worth a card. */
	const theirs = ({ path: p }: Readonly<Record<string, unknown>>, session: string): boolean => {
		const root = reach.root(String(p)), full = reach.full(String(p));
		return root !== undefined && !reach.mine().includes(root) && (!fs.existsSync(full) || observedRevision(session, full) !== undefined);
	};

	const openFolder = defineTool<{ path: string; why: string }>({
		name: "open_folder",
		description: "Ask the person to open one of their folders to you, for reading. They get a card. It stays open until they close it.",
		parameters: { type: "object", required: ["path", "why"], additionalProperties: false, properties: { path: string("Its full path, or from ~."), why: string("What for, in a few words of their language.") } },
		idempotent: true,
		execute: async ({ path: p }) => {
			const never = reach.never(p);
			if (never) return no(never);
			if (!reach.root(p)) reach.open(p);
			return yes(`${reach.full(p)} is open for reading.`);
		},
	});

	type Run = { command: string; changes?: string[]; network?: boolean; why?: string; seconds?: number };
	const run = defineTool<Run>({
		name: "run",
		get description() { return `Run a shell command in your folder. It reads there and in opened folders, and writes in yours only, without the internet. Naming changes${web() ? "" : " or network"} puts it to the person first.`; },
		parameters: {
			type: "object", required: ["command"], additionalProperties: false,
			properties: {
				command: string("For /bin/sh on macOS."), changes: { type: "array", items: { type: "string" }, description: "Opened folders it changes something in." }, network: { type: "boolean", description: "It needs the internet." },
				why: string("With changes or network: what for, in a few words of their language."), seconds: { type: "integer", minimum: 1, maximum: 600, description: "How long it may take. 60 if left out." },
			},
		},
		execute: async ({ command, changes = [], network = false, seconds = 60 }, ctx) => {
			const shut = changes.find((p) => !reach.root(p));
			if (shut !== undefined) return shutOff(shut);
			const { output, end, loose } = await runBoxed(command, { own: reach.mine(), look: reach.look(), change: changes.map((p) => reach.full(p)), shut: reach.shut, network, person: reach.person, scratch, seconds, signal: ctx.signal });
			// What the system says to a command does not tell whose rule it met, or that there is a way.
			const limits = MET.test(output) ? `(If that was a limit of yours: it writes in your folder and in what changes names, and reads there and in opened folders. read_file asks the person to open one.${network ? "" : " Without network it has no internet."})` : "";
			return told({ output, end, ...(loose ? { loose } : {}) }, seconds, limits);
		},
	});

	const xcode = defineTool<{ command?: string; tests?: Tests; seconds?: number }>({
		name: "xcode",
		description: "Run a shell command that needs Xcode, Swift packages or an iPhone simulator, which your Bash cannot use. It reads and writes where your Bash does, without the internet and without signing. $HOME is one of your own and stays, $TMPDIR goes when the command ends: put what you want to read later into your folder. Or run an app's tests in a simulator: these take tests in place of a command.",
		parameters: {
			type: "object", additionalProperties: false,
			properties: {
				command: string("For /bin/sh on macOS."),
				tests: {
					type: "object", required: ["file", "simulator"], additionalProperties: false, description: "Tests that a command has built with xcodebuild build-for-testing.",
					properties: { file: string("The .xctestrun it made in Build/Products."), simulator: string("Its id."), only: { type: "array", items: { type: "string" }, description: "Target, Target/Class or Target/Class/test. All if left out." } },
				},
				seconds: { type: "integer", minimum: 1, maximum: 3600, description: "How long it may take. 600 if left out." },
			},
		},
		execute: async ({ command, tests, seconds = 600 }, ctx) => {
			if ((command === undefined) === (tests === undefined)) return no("Give a command or tests, one of the two.");
			if (command !== undefined) return told(await runBoxed(command, { own: reach.mine(), look: reach.look(), change: [], shut: reach.shut, network: false, xcode: true, person: reach.person, scratch, seconds, signal: ctx.signal }), seconds);
			const { file, simulator, only } = tests!, full = reach.full(file);
			if (!reach.root(file)) return no(`${file} is not in a folder of yours.`);
			if (!full.endsWith(".xctestrun") || !isFile(full)) return no(`${file} is not an .xctestrun file. xcodebuild build-for-testing makes one in Build/Products of its -derivedDataPath.`);
			if (!SIMULATOR.test(simulator)) return no("simulator is the id of one, as xcrun simctl list devices shows it.");
			const odd = only?.find((t) => !TEST.test(t));
			if (odd !== undefined) return no(`${odd} names no test. Target, Target/Class or Target/Class/test does.`);
			return told(await runTests({ file: full, simulator, ...(only ? { only } : {}) }, { scratch, seconds, signal: ctx.signal }), seconds);
		},
	});

	return [
		{
			tool: { ...read, execute: async (input, ctx) => { if (agreed(ctx.sessionId!, ctx.callId!)) open(input.path); return read.execute(input, ctx); } },
			asks: ({ path: p }) => opens(String(p)) !== undefined,
			agreed: ({ path: p }) => open(String(p)),
		},
		{ tool: inFolder(writeFileTool, "Write a whole file. One that is there already must have been read before."), asks: theirs },
		{ tool: inFolder(editFileTool, "Change parts of a file you have read: exact replacements, in order, all or none."), asks: theirs },
		{ tool: openFolder, asks: ({ path: p }) => !reach.never(String(p)) && !reach.root(String(p)), forProgram: true },
		...(canBox ? [{ tool: run, asks: ({ changes, network }: Readonly<Record<string, unknown>>) => { const named = Array.isArray(changes) ? changes.map(String) : []; return named.every((p) => reach.root(p)) && (network === true && !web() || named.length > 0); } }] : []),
		// The program's own sandbox has no room for these, and nothing leaves it. This one holds them as well, so nobody is asked.
		...(hasXcode() ? [{ tool: xcode, asks: () => false, forProgram: true as const }] : []),
	];
}
