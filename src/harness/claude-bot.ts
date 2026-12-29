// Claude Code in the place of a Bot's model. It is not made into one: the person's own program runs as it is, with its own
// tools, and takes its own steps. Here they are told to the Bot's log as they happen, one after another, and what it may
// not do by itself becomes a card there. Oohki's own tools are offered to it over the same pipe.
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Adapter, ImageContentBlock, Message, ToolResult } from "@vincemakes/kiso-core";
import { brought, NOT_THERE, orCut, picturesIn, siteOf, textIn, type BotTool, type Place, type Problem, type Program, type Word } from "../bot/index.ts";
import { claudeCode, endOf, HELD, MISSING, tidy, troubleIn } from "./claude.ts";
import type { Trouble } from "./harness.ts";
import { find, guarded, nodeOn, passedOn, temporary, text, type Guarded } from "./process.ts";

type Input = Readonly<Record<string, unknown>>;
type Stream = Parameters<Adapter["stream"]>[0];
type Signal = Stream["signal"];

/** A model as the program offers it. `name`: with its version. `efforts`: its words for how hard that one thinks, from the least to the most. */
export interface Model { readonly id: string; readonly name: string; readonly efforts: readonly string[] }
/** The one that the plan comes with. */
export const USUAL = "default";
/** Its short names, until it has said itself what they stand for. */
export const MODELS: readonly Model[] = [USUAL, "opus", "sonnet", "haiku", "fable"].map((id) => ({ id, name: id, efforts: ["low", "medium", "high", "xhigh", "max"] }));

export interface ClaudeBot {
	/** Why it can be given nothing just now, if so. Costs nothing. */
	readonly trouble: () => Promise<Trouble | undefined>;
	/** What it offers now: another version of it has other models. Undefined: it does not say. Costs nothing, for no conversation begins. */
	readonly models: () => Promise<readonly Model[] | undefined>;
	/** `skills`: what there is of Oohki's, when a line begins. */
	readonly talk: (stretch: { readonly id: string; readonly at: number }, place: Place, model: string, effort?: string, skills?: () => readonly Skill[]) => { readonly adapter: Adapter; readonly program: Program };
}

/** How something is done. `text`: all of its SKILL.md. */
export interface Skill { readonly name: string; readonly text: string }

/** What stands in for a Bot's hands: Claude Code has its own. */
const HANDS = new Set(["read_file", "write_file", "edit_file", "run", "read_page", "read_skill"]);
/** Its steps as the page knows them. */
const STEPS = [...HANDS, "search_web", "helper", "reach", "use_tool"];
/** Nothing is different after these, also when they fail. */
const LOOKS = new Set(["read_file", "read_page", "search_web", "read_skill"]);
/** What it works with of its own. All else it has needs somebody at a terminal, goes on after the answer, leaves this
 *  conversation, or is there twice: Oohki has what must outlast an answer or be seen by others. */
const FETCH = "ToolSearch", ITS_OWN = ["Agent", "Bash", "Edit", "NotebookEdit", "Read", "Skill", FETCH, "WebFetch", "WebSearch", "Write"];

/** What only a Bot on Claude Code has to know. All else is told to every Bot alike. */
const TOLD = "Oohki's tools are the ones that begin with mcp__oohki__. Nothing you start goes on after your answer, but for what you give to another Bot or hand over with these tools.";
const NOT_DONE = "Oohki went down before this was done. Look at what is there before you do it again.";
const ASIDE = "It goes on. What it asked for on its way is the next step.";
const NO_WEB = "This address is not opened: only the web is read, not this computer or the network it is in, and no address with a password in it.";
const SAID_NO = "The person said no.";
/** Milliseconds. It asks as soon as it has said what it will do. */
const SOON = 200;
/** Of a result, in the log. Claude Code has it whole. */
const KEPT = 2_000;
const HISTORY = 24_000;

function stepOf(tool: string, input: Input): { readonly step: string; readonly input: Input } {
	const file = text(input["file_path"] ?? input["notebook_path"]);
	switch (tool) {
		case "Bash": return { step: "run", input: { command: text(input["command"]) } };
		case "Read": return { step: "read_file", input: { path: file } };
		case "Write": return { step: "write_file", input: { path: file, content: text(input["content"]) } };
		case "Edit": return { step: "edit_file", input: { path: file, edits: [{ oldText: text(input["old_string"]), newText: text(input["new_string"]) }] } };
		case "NotebookEdit": return { step: "edit_file", input: { path: file, edits: [{ oldText: "", newText: text(input["new_source"]) }] } };
		case "WebFetch": return { step: "read_page", input: { url: text(input["url"]), why: text(input["prompt"]) } };
		case "WebSearch": return { step: "search_web", input: { query: text(input["query"]) } };
		case "Task": case "Agent": return { step: "helper", input: { title: text(input["description"]), task: text(input["prompt"]) } };
		case "Skill": return { step: "read_skill", input: { name: text(input["skill"]).replace(/^oohki:/, "") } };
		case "SandboxNetworkAccess": return { step: "reach", input: { host: text(input["host"]) } };
		default: return tool.startsWith("mcp__oohki__") ? { step: tool.slice(12), input } : { step: "use_tool", input: { tool, input } };
	}
}
const same = (step: string, input: Input): string => JSON.stringify([step, input]);

/** It waits for an answer. `rpc`: it calls one of Oohki's tools; otherwise it asks whether it may. */
interface Wish { readonly request: string; readonly rpc?: string | number; readonly input: Input }
interface Call { readonly id: string; readonly step: string; readonly input: Input; /** Asked for in the middle of something else: by a helper, or by a command on its way. */ readonly aside: boolean; wish?: Wish | undefined; done?: ToolResult | undefined;
	/** In the log it is under way, */ begun?: boolean; /** or its step ended there before it did. */ left?: boolean; /** With whose end this one ends. */ readonly of?: Call | undefined }
/** An empty text: here a new one begins. */
type Item = { readonly text: string } | { readonly call: Call } | { readonly end: Record<string, any> | undefined };

/** A line of theirs is no command to the program, and names no file for it to read unasked: it would, also a shut one. */
const plain = (line: string): string => line.replace(/(^|\s)@(?=\S)/g, "$1\u2060@").replace(/^(?=\s*\/)/, "\u2060");
/** What it is given to read, and to look at. */
const inside = (line: string, pictures: readonly ImageContentBlock[]): string | object[] => pictures.length ? [...pictures.map((p) => ({ type: "image", source: { type: "base64", media_type: p.mediaType, data: p.data } })), { type: "text", text: plain(line) }] : plain(line);

/** `program`: another one than the one that is found. */
export function claudeBot({ env = process.env, program }: { readonly env?: NodeJS.ProcessEnv; readonly program?: string } = {}): ClaudeBot {
	let found: ReturnType<typeof find> | undefined;
	/** Looked for once: a line should not wait for a shell to start. */
	const where = async () => { if (program) return { program, path: env["PATH"] ?? "" }; const at = await (found ??= find("claude", env)); if (!at) found = undefined; return at; };
	return {
		trouble: claudeCode({ env, ...(program ? { program } : {}) }).trouble,
		models: async () => { const at = await where(); return at && offered(at, env); },
		talk: (stretch, place, model, effort, skills) => { const talk = new Talk({ env, where, stretch, place, model, effort, skills }); return { adapter: talk, program: talk }; },
	};
}

async function offered({ program, path: with_ }: { readonly program: string; readonly path: string }, env: NodeJS.ProcessEnv): Promise<readonly Model[] | undefined> {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "oohki-")); let models: readonly Model[] | undefined;
	const to = guarded(program, ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence"], {
		cwd, env: { ...passedOn(env), PATH: with_ }, hear: (m) => { if (m["type"] !== "control_response") return; models = modelsIn(m["response"]?.response?.models); to.close(); },
	}), late = setTimeout(() => to.end(), 15_000);
	to.send({ type: "control_request", request_id: randomUUID(), request: { subtype: "initialize" } });
	await to.over;
	clearTimeout(late);
	fs.rmSync(cwd, { recursive: true, force: true });
	return models;
}
function modelsIn(told: unknown): readonly Model[] | undefined {
	const all = (Array.isArray(told) ? told : []).filter((x): x is Record<string, unknown> => typeof x?.value === "string" && x.value !== "");
	// The usual one it calls by no name. It is one of the others.
	const named = (x: Record<string, unknown>): string => text((x["value"] === USUAL ? all.find((o) => o["value"] !== USUAL && o["resolvedModel"] === x["resolvedModel"])?.["displayName"] ?? x["resolvedModel"] : x["displayName"]) || x["value"]);
	return all.length ? all.map((x) => ({ id: text(x["value"]), name: named(x), efforts: Array.isArray(x["supportedEffortLevels"]) ? x["supportedEffortLevels"].filter((e) => typeof e === "string") : [] })) : undefined;
}

interface Talking { readonly env: NodeJS.ProcessEnv; readonly where: () => ReturnType<typeof find>; readonly place: Place; readonly model: string; readonly effort?: string | undefined; readonly skills?: (() => readonly Skill[]) | undefined }
/** One stretch. The program runs while a line is worked on, and goes on with the same session for the next. */
class Talk implements Adapter, Program {
	readonly #with: Talking;
	/** Its names for the session, always the same for a stretch, so that nothing has to be stored. The first is the one, unless
	 *  what the program keeps under it is broken: then it neither goes on with it nor begins it again. */
	readonly #sessions: readonly string[];
	#session = 0;
	#offered: readonly BotTool[] = [];
	#to: Guarded | undefined;
	/** The one of before has ended. Two of them must not be at one session at once. */
	#gone: Promise<void> = Promise.resolve();
	/** Waits for that, but not longer than the person. */
	#left(signal: Signal): Promise<void> { return orCut(this.#gone, signal, 0, () => { throw new Error("stopped"); }); }
	/** There is such a session. */
	#there = false;
	#ready = false;
	#over = false;
	#stopping = false;
	#items: Item[] = [];
	readonly #calls = new Map<string, Call>();
	/** Wishes for a call that has not been told of yet; and a helper's calls, with the call that is the helper. */
	readonly #early = new Map<string, { readonly tool: string; readonly wish: Wish }>();
	readonly #helpers = new Map<string, string>();
	/** Said yes to before Oohki went down, and not done. */
	readonly #owed = new Set<string>();
	readonly #hosts = new Set<string>();
	#node: readonly string[] = [];
	/** Where it keeps this Bot's conversations, and what of a result was too long to show; */
	readonly #kept: string;
	/** and what this line puts aside for a while. */
	#aside: string | undefined;
	#settings = "";
	#last: Record<string, any> | undefined;
	/** One for each time that it came to an end: with a word that it had not read, it goes on by itself. */
	readonly #spent: Record<string, unknown>[] = [];
	/** Said to it meanwhile and not read yet, by the names they were sent with. */
	readonly #words = new Set<string>();
	#code: Trouble["code"] | undefined;
	/** When there is more of the plan, as the program says when it is used up. */
	#more: number | undefined;
	#trouble: Problem | undefined;
	readonly #answers = new Map<string, () => void>();
	readonly #waiting = new Set<() => void>();

	constructor({ stretch, ...rest }: Talking & { readonly stretch: { readonly id: string; readonly at: number } }) {
		this.#with = rest;
		this.#kept = path.join(rest.env["CLAUDE_CONFIG_DIR"] ?? path.join(rest.env["HOME"] ?? os.homedir(), ".claude"), "projects", rest.place.own.replace(/[^a-zA-Z0-9]/g, "-"));
		this.#sessions = ["", " 2", " 3"].map((n) => {
			const h = createHash("sha256").update(`${stretch.id} ${stretch.at} ${rest.place.own}${n}`).digest("hex");
			return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
		});
	}

	// ---- what the Bot's log sees ----------------------------------------------

	async *stream({ messages, systemPrompt, signal }: Stream): ReturnType<Adapter["stream"]> {
		const seq = 0;
		if (this.#stopping) await this.#left(signal);
		if (this.#to || this.#over) await this.#answer(messages); else await this.#begin(messages, systemPrompt ?? "", signal);
		for (let open = false; ;) {
			const item = await this.#until(() => this.#items.shift(), signal);
			if ("text" in item && item.text) {
				if (!open) yield { seq, type: "text_start" };
				open = true;
				yield { seq, type: "text_delta", text: item.text };
				continue;
			}
			if (open) yield { seq, type: "text_end" };
			open = false;
			if ("call" in item) {
				const { id: callId, step: name, input } = item.call;
				yield { seq, type: "tool_call_start", callId, name };
				yield { seq, type: "tool_call_end", callId, name, input };
				// One at a time: what comes after it may wait for its answer.
				yield { seq, type: "stop", reason: "tool_use" };
				return;
			}
			if ("end" in item) {
				const n = (what: string): number => this.#spent.reduce((sum, u) => sum + (typeof u[what] === "number" ? u[what] : 0), 0);
				if (this.#trouble) throw Object.assign(new Error(this.#trouble.message), { code: "unknown", retryable: false });
				yield { seq, type: "usage", inputTokens: n("input_tokens"), outputTokens: n("output_tokens"), cacheRead: n("cache_read_input_tokens"), cacheWrite: n("cache_creation_input_tokens"), known: true };
				yield { seq, type: "stop", reason: "end_turn" };
				return;
			}
		}
	}

	tools(given: readonly BotTool[]): BotTool[] {
		const page = given.find((t) => t.tool.name === "read_page");
		this.#offered = given.filter((t) => !HANDS.has(t.tool.name));
		return [...this.#offered.map((t): BotTool => ({
			...t,
			// Done only when it is really called: the program may still find by itself that this cannot be.
			asks: async (input, session, call) => /^(done|aside)$/.test(await this.#fate(call)) ? false : await t.asks?.(input, session, call) ?? true,
			tool: { ...t.tool, execute: async (input: any, ctx) => { const c = this.#calls.get(ctx.callId!); return c?.done ?? (c?.left ? { content: ASIDE, isError: false } : t.tool.execute(input, ctx)); } },
		})), ...STEPS.map((name): BotTool => ({
			// What it need not ask for is under way at once. Written down as such, or after a crash nobody would know that it may have happened.
			asks: async (input, session, call) => { const c = this.#calls.get(call), fate = await Promise.race([this.#fate(call), new Promise<"begun">((r) => { setTimeout(r, SOON, "begun").unref(); })]); if (c && fate !== "asks") c.begun = true;
				// It asks for nearly every site. Which of them are for the person to say is the same for all Bots.
				return fate === "asks" && (name !== "read_page" || (await page?.asks?.(input, session, call) ?? true)); },
			tool: { name, description: "Claude Code's own.", parameters: { type: "object", properties: {} }, ...(LOOKS.has(name) ? { idempotent: true } : {}), execute: (input: Input, ctx) => this.#step(name, input, ctx.sessionId!, ctx.callId!, ctx.signal) },
		}))];
	}

	trouble(): Problem | undefined { return this.#trouble; }

	/** It takes this in with what comes of the calls it has under way, or, should it have ended by then, as the next thing. It says
	 *  when. Before it has begun there is nothing to do: it begins with all that was said. */
	hear(line: string, pictures: readonly ImageContentBlock[]): Word {
		const to = this.#over ? undefined : this.#to, uuid = to ? this.#send(line, pictures) : "";
		return { isRead: () => !!to && !this.#words.has(uuid), takeBack: () => this.#takeBack(uuid) };
	}
	#send(line: string, pictures: readonly ImageContentBlock[] = []): string {
		const uuid = randomUUID();
		this.#words.add(uuid);
		this.#to!.send({ type: "user", uuid, message: { role: "user", content: inside(line, pictures) }, priority: "next" });
		return uuid;
	}
	#takeBack(uuid: string): void { if (this.#words.delete(uuid)) this.#to?.send({ type: "control_request", request_id: randomUUID(), request: { subtype: "cancel_async_message", message_uuid: uuid } }); }

	over(cut = false): Promise<void> {
		const to = this.#to;
		if (cut) to?.end();
		if (!to) this.#forget();
		if (!to || this.#stopping) return this.#gone;
		this.#stopping = true;
		// It would go on with these.
		for (const uuid of this.#words) this.#takeBack(uuid);
		// It has this long to put things down in order.
		const late = setTimeout(() => to.end(), 3_000);
		if (this.#last) to.close(); else to.send({ type: "control_request", request_id: randomUUID(), request: { subtype: "interrupt" } });
		return this.#gone = to.over.then(() => { clearTimeout(late); this.#forget(); });
	}

	#forget(): void {
		this.#to = undefined; this.#ready = this.#over = this.#stopping = false; this.#items = []; this.#spent.length = 0; this.#last = undefined; this.#code = undefined;
		for (const m of [this.#calls, this.#early, this.#helpers, this.#owed, this.#hosts, this.#answers, this.#words]) m.clear();
		this.#seen();
	}

	// ---- its steps --------------------------------------------------------------

	/** What becomes of a call: it asks, it is over, or something else has to be answered first, and then its step ends here.
	 *  `gone`: the program is, or it is a call of one before. */
	#fate(id: string, signal?: Signal): Promise<"asks" | "done" | "aside" | "gone"> {
		return this.#until(() => {
			const c = this.#calls.get(id);
			if (!c) return "gone";
			c.done ??= c.of?.done;
			c.left ||= !c.done && !c.wish && this.#items.some((i) => "call" in i && i.call.aside);
			return c.done ? "done" : c.left ? "aside" : c.wish ? "asks" : this.#over ? "gone" : undefined;
		}, signal);
	}

	/** Nothing is done here: it is let go on, and this waits for what it says. */
	async #step(name: string, input: Input, session: string, id: string, signal: Signal): Promise<ToolResult> {
		const c = this.#calls.get(id);
		if (!c) { if (this.#with.place.agreed(session, id)) this.#owed.add(same(name, input)); return { content: NOT_DONE, isError: true }; }
		if (c.wish) { if (c.step === "reach") this.#hosts.add(text(c.input["host"])); this.#allow(c.wish); c.wish = undefined; }
		const how = await this.#fate(id, signal).catch(() => "stopped" as const);
		if (how === "aside") return { content: ASIDE, isError: false };
		return how === "done" ? c.done! : { content: how === "stopped" ? "Stopped." : "Claude Code ended in the middle of this.", isError: true };
	}

	// ---- what goes to it --------------------------------------------------------

	#reply(request: string, response: object): void { this.#to?.send({ type: "control_response", response: { subtype: "success", request_id: request, response } }); }
	#allow({ request, input }: Wish): void { this.#reply(request, { behavior: "allow", updatedInput: input }); }
	#deny(request: string, message: string): void { this.#reply(request, { behavior: "deny", message }); }

	/** What came of the last call. A card that was said no to never got as far as `#step`. */
	async #answer(messages: readonly Message[]): Promise<void> {
		// Behind it may be what the person said meanwhile. That was told as it was said.
		const last = messages.findLast((m) => m.role !== "user"), c = last?.role === "tool" ? this.#calls.get(last.callId) : undefined;
		if (!c?.wish || last?.role !== "tool") return;
		const { request, rpc } = c.wish;
		c.wish = undefined;
		if (rpc === undefined) { this.#deny(request, textIn(last.content).includes(NOT_THERE) ? NOT_THERE : SAID_NO); return; }
		await this.#hold();
		this.#reply(request, { mcp_response: { jsonrpc: "2.0", id: rpc, result: { content: [{ type: "text", text: textIn(last.content) }], isError: last.isError } } });
	}

	/** Its commands may read what is open now. */
	async #hold(): Promise<void> {
		const now = this.#held();
		if (now === this.#settings || !this.#to) return;
		this.#settings = now;
		const id = randomUUID();
		await new Promise<void>((done) => {
			const late = setTimeout(done, 3_000);
			this.#answers.set(id, () => { clearTimeout(late); done(); });
			this.#to!.send({ type: "control_request", request_id: id, request: { subtype: "apply_flag_settings", settings: JSON.parse(now) } });
		});
	}
	#held(): string {
		const { own, shared, shut, opened } = this.#with.place, together = shared();
		return JSON.stringify({ autoMemoryEnabled: false, disableBundledSkills: true, permissions: { additionalDirectories: together }, sandbox: { ...HELD, filesystem: { denyRead: [...["/Users", "/home", "/Volumes"].filter((d) => fs.existsSync(d)), ...shut], allowRead: [own, this.#kept, ...together, ...opened(), ...this.#node], allowWrite: together } } });
	}

	/** Starts it with what it has not heard yet. */
	async #begin(messages: readonly Message[], prompt: string, signal: Signal): Promise<void> {
		this.#trouble = undefined;
		await this.#left(signal);
		// What was said since it last answered; or, when it was in the middle, the line that it was on when Oohki went down.
		const after = messages.findLastIndex((m) => m.role !== "user") + 1, cut = after === messages.length || isWord(messages.at(-1)!), from = cut ? messages.findLastIndex((m) => m.role === "user" && !isWord(m)) : after, line = messages.slice(from);
		const known = this.#there || messages.slice(0, cut ? messages.length : from).some((m) => m.role === "assistant");
		for (; this.#session < this.#sessions.length; this.#session++) for (const again of [known, !known]) {
			// It may know the line though the log has no word of its: then it was cut off before it could say one.
			const now = cut || (again && !known && line.length === 1) ? cutOff(line) : said(line);
			await this.#start(again, prompt, inside(again ? now : earlier(messages.slice(0, from)) + now, line.flatMap((m) => m.role === "user" ? picturesIn(m.content) : [])), signal);
			await this.#until(() => this.#ready || this.#over || undefined, signal);
			// Which of the two it is, the program knows.
			if (this.#ready || !this.#lost) { this.#there ||= this.#ready; return; }
			this.#forget();
			this.#trouble = undefined;
		}
		this.#session = 0;
		this.#over = true;
		this.#trouble = { code: "ended", message: "Claude Code does not find this conversation, and does not begin it either." };
		this.#items.push({ end: undefined });
	}
	/** The session was not there, or was there already. */
	#lost = false;

	async #start(again: boolean, prompt: string, line: ReturnType<typeof inside>, signal: Signal): Promise<void> {
		const { env, where, place, model, effort, skills = () => [] } = this.#with, found = await where();
		if (signal?.aborted) throw new Error("stopped");
		if (!found) { this.#trouble = MISSING; this.#over = true; this.#items.push({ end: undefined }); return; }
		// In a file, for everybody on this computer sees how a program was started.
		const told = fs.mkdtempSync(path.join(os.tmpdir(), "oohki-")), role = path.join(told, "role.md"), own = temporary(), known = skills();
		fs.writeFileSync(role, `${prompt}\n\n${TOLD}`, { mode: 0o600 });
		// Its own way to have something read when it is wanted: a line about each, and the rest on demand.
		if (known.length) for (const [file, text] of [[".claude-plugin/plugin.json", JSON.stringify({ name: "oohki", version: "1.0.0", description: "How things are done here, agreed to by the person" })], ...known.map((s) => [`skills/${s.name}/SKILL.md`, s.text])] as [string, string][]) { fs.mkdirSync(path.dirname(path.join(told, file)), { recursive: true }); fs.writeFileSync(path.join(told, file), text); }
		this.#aside = own.folder;
		this.#node = nodeOn(found.path); this.#settings = this.#held(); this.#lost = false;
		const to = this.#to = guarded(found.program, [
			"-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--replay-user-messages", "--permission-prompt-tool", "stdio",
			"--permission-mode", "acceptEdits", "--setting-sources", "", "--settings", this.#settings, "--tools", ITS_OWN.join(","), ...(known.length ? ["--plugin-dir", told] : []),
			"--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: { oohki: { type: "sdk", name: "oohki" } } }), "--allowedTools", "mcp__oohki,Skill",
			"--append-system-prompt-file", role, ...(model === USUAL ? [] : ["--model", model]), ...(effort === undefined ? [] : ["--effort", effort]), again ? "--resume" : "--session-id", this.#sessions[this.#session]!,
		// One of Oohki's tools may wait for the person as long as they like.
		], { cwd: place.own, env: { ...passedOn(env), ...own.env, PATH: found.path, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1", MCP_TOOL_TIMEOUT: "2000000000" }, hear: (m) => this.#hear(m) });
		this.#gone = to.over.then(({ code, complained, why }) => {
			fs.rmSync(told, { recursive: true, force: true });
			own.gone();
			tidy(place.own);
			const end = endOf(this.#last, { stopping: this.#stopping, trouble: this.#code, code, complained, why });
			this.#lost = end.how === "lost" || /Session ID \S+ is already in use/.test(complained);
			if (this.#to === to) this.#ends(end.problem);
		});
		to.send({ type: "user", message: { role: "user", content: line } });
	}

	#ends(problem: Trouble | undefined): void {
		if (this.#over) return;
		this.#over = true;
		if (problem) this.#trouble = { code: problem.code, message: problem.message, ...(problem.code === "limit" && this.#more !== undefined ? { again: this.#more } : {}) };
		this.#items.push({ end: this.#last });
		this.#seen();
	}

	// ---- what comes from it -----------------------------------------------------

	#hear(m: Record<string, any>): void {
		const helper = typeof m["parent_tool_use_id"] === "string", blocks = (Array.isArray(m["message"]?.content) ? m["message"].content : []) as Record<string, any>[];
		switch (m["type"]) {
			case "system": if (m["subtype"] === "init") this.#ready = true; break;
			case "rate_limit_event": { const { status, resetsAt, errorCode } = m["rate_limit_info"] ?? {}; this.#more = status === "rejected" && typeof resetsAt === "number" && !errorCode ? resetsAt * 1000 : undefined; break; }
			case "stream_event": {
				const e = m["event"];
				if (helper) return;
				if (e.type === "content_block_delta" && e.delta?.type === "text_delta" && e.delta.text) this.#items.push({ text: e.delta.text });
				else if (e.type === "content_block_start" && e.content_block?.type === "text") this.#items.push({ text: "" });
				break;
			}
			case "assistant":
				if (m["error"]) this.#code = troubleIn(m["error"]);
				// That it has what is said of a tool fetched is no step of its work.
				for (const b of blocks) if (b["type"] === "tool_use" && b["name"] !== FETCH) {
					if (helper) this.#helpers.set(b["id"], m["parent_tool_use_id"]); else this.#tell({ id: b["id"], ...stepOf(b["name"], b["input"] ?? {}), aside: false });
					const early = this.#early.get(b["id"]);
					if (early) { this.#early.delete(b["id"]); this.#wishes(b["id"], early.tool, early.wish); }
				}
				break;
			case "user":
				if (m["isReplay"]) this.#words.delete(String(m["uuid"]));
				for (const b of blocks) if (b["type"] === "tool_result") {
					const c = this.#calls.get(b["tool_use_id"]), says = textIn(b["content"]).replace(/<system-reminder>[^]*?<\/system-reminder>/g, "").trim();
					if (!c) continue;
					// Its command was ended for all that runs: that comes with the result, and it cannot know it from the result.
					const lost = c.step === "run" ? this.#to?.lost() : undefined;
					if (lost) this.#send(`(From Oohki, not from the person.) ${lost}`);
					c.done = { content: `${says.length > KEPT ? `${says.slice(0, KEPT)}\n[cut here]` : says}${lost ? `\n${lost}` : ""}`, isError: b["is_error"] === true };
					c.wish = undefined;
				}
				break;
			case "control_request": this.#request(String(m["request_id"]), m["request"] ?? {}); break;
			case "control_response": this.#answers.get(m["response"]?.request_id)?.(); break;
			case "control_cancel_request": for (const c of this.#calls.values()) if (c.wish?.request === String(m["request_id"])) c.wish = undefined; break;
			case "result": {
				this.#spent.push(m["usage"] ?? {});
				const { how, problem } = endOf(m, { stopping: this.#stopping, trouble: this.#code, code: null, complained: "" });
				// What it has not read yet it reads now, and answers.
				if (!this.#stopping && !problem && this.#words.size) break;
				this.#last = m;
				if (this.#stopping) { this.#to?.close(); break; }
				// That there is no such session is seen when it ends.
				if (how !== "lost") this.#ends(problem);
				break;
			}
			default: return;
		}
		this.#seen();
	}

	#request(id: string, r: Record<string, any>): void {
		if (r["subtype"] === "can_use_tool") {
			const tool = String(r["tool_name"]), input = (r["input"] ?? {}) as Input, ruled = r["decision_reason_type"] === "rule", wish: Wish = { request: id, input }, told = stepOf(tool, input);
			// Its sandbox holds a command, whoever says yes to it, and none leaves it. It asks when it cannot read one; only a rule of the person's house is a reason.
			// What a company's own settings keep out of the sandbox looks the same here and is not asked for either (ADR 0007).
			const said = tool === "Bash" && !ruled ? true : this.#verdict(tool, input);
			if (typeof said === "string") this.#deny(id, said);
			else if (said || this.#owed.delete(same(told.step, told.input))) this.#allow(wish);
			else this.#wishes(String(r["tool_use_id"] ?? id), tool, wish);
			return;
		}
		if (r["subtype"] !== "mcp_message") { this.#to?.send({ type: "control_response", response: { subtype: "error", request_id: id, error: "not supported" } }); return; }
		const { method, params, id: rpc } = r["message"] ?? {}, back = (result: object): void => this.#reply(id, { mcp_response: { jsonrpc: "2.0", id: rpc ?? 0, result } });
		if (method === "tools/call") this.#wishes(String(params?._meta?.["claudecode/toolUseId"] ?? id), `mcp__oohki__${params?.name}`, { request: id, rpc, input: params?.arguments ?? {} });
		else if (method === "initialize") back({ protocolVersion: params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "oohki", version: "1" } });
		else if (method === "tools/list") back({ tools: this.#offered.map(({ tool, first }) => ({ name: tool.name, description: tool.description, inputSchema: tool.parameters, ...(first ? { _meta: { "anthropic/alwaysLoad": true } } : {}) })) });
		else back({});
	}

	/** Yes, why not, or undefined: that is for the person to say. The folders are open or shut to it as they are to every Bot. */
	#verdict(tool: string, input: Input): true | string | undefined {
		const file = input["file_path"] ?? input["notebook_path"] ?? input["path"], { reaches } = this.#with.place;
		if (file !== undefined && !reaches(text(file)) && !this.#isOwn(text(file), tool === "Read")) return `${text(file)} is not in your folder and not in an opened one. Ask with mcp__oohki__open_folder.`;
		if (tool === "WebFetch" && siteOf(text(input["url"])) === undefined) return NO_WEB;
		if (tool === "Read" || tool === "WebSearch" || tool === FETCH || (tool === "SandboxNetworkAccess" && this.#mayReach(text(input["host"])))) return true;
		return undefined;
	}
	/** What the program itself has put down for this Bot, by its real path. */
	#isOwn(file: string, reads: boolean): boolean {
		let real: string; try { real = fs.realpathSync(reads ? file : path.dirname(file)); } catch { return false; }
		return [this.#aside, ...(reads ? [this.#kept] : [])].some((d) => d !== undefined && `${real}/`.startsWith(`${fs.existsSync(d) ? fs.realpathSync(d) : d}/`));
	}

	#mayReach(host: string): boolean { const site = siteOf(`https://${host}`); return this.#hosts.has(host) || site !== undefined && (this.#with.place.web() || this.#with.place.sites().includes(site)); }

	/** It waits. Whose call this is may not have been said yet. */
	#wishes(id: string, tool: string, wish: Wish): void {
		const c = this.#calls.get(id);
		if (c && !c.left && !c.begun) c.wish = wish;
		else if (c) this.#tell({ ...c, id: `${id}-${this.#calls.size}`, aside: true, left: false, wish, of: c }, c);
		else if (tool === "SandboxNetworkAccess") { const of = [...this.#calls.values()].findLast((x) => !x.done && x.step !== "reach"); this.#tell({ id, ...stepOf(tool, wish.input), aside: true, wish, of }, of); }
		else if (this.#helpers.has(id)) this.#tell({ id, ...stepOf(tool, wish.input), aside: true, wish }, this.#calls.get(this.#helpers.get(id)!));
		else {
			this.#early.set(id, { tool, wish });
			// Should nothing ever say whose it is, it is asked all the same.
			setTimeout(() => { if (this.#early.delete(id)) { this.#helpers.set(id, ""); this.#wishes(id, tool, wish); this.#seen(); } }, 2_000).unref();
		}
	}

	/** `amid`: in the middle of what this is asked for. */
	#tell(call: Call, amid?: Call): void {
		this.#calls.set(call.id, call);
		// Whatever is waited for goes on only when this is answered: it comes next, or right after what it belongs to.
		if (call.aside) this.#items.splice(this.#items.findIndex((i) => "call" in i && i.call === amid) + 1, 0, { call }); else this.#items.push({ call });
	}

	// ---- waiting ------------------------------------------------------------------

	#seen(): void { const all = [...this.#waiting]; this.#waiting.clear(); for (const w of all) w(); }
	async #until<T>(look: () => T | undefined, signal?: Signal): Promise<T> {
		for (;;) {
			if (signal?.aborted) throw new Error("stopped");
			const found = look();
			if (found !== undefined) return found;
			await new Promise<void>((next) => { this.#waiting.add(next); signal?.addEventListener("abort", () => next(), { once: true }); });
		}
	}
}

/** Said while it was at work, and no line of its own. */
const isWord = (m: Message): boolean => m.role === "user" && brought(m.content).length > 0;

/** For a line that was begun, and broken off with Oohki. A word that came last is still to be answered. */
function cutOff([line, ...rest]: readonly Message[]): string {
	const word = rest.at(-1), open = word?.role === "user" ? `\n\n${textIn(word.content)}` : "", since = open ? rest.slice(0, -1) : rest;
	const came = new Map(since.flatMap((m) => m.role === "tool" ? [[m.callId, textIn(m.content)] as const] : []));
	const steps = since.flatMap((m) => m.role === "user" ? brought(m.content).map(({ said }) => `- they said: ${JSON.stringify(said)}`) : m.role === "assistant" ? m.blocks.flatMap((b) => b.type === "tool_use" ? [`- ${b.name} ${JSON.stringify(b.input).slice(0, 300)}: ${came.get(b.callId)?.slice(0, 300) ?? "not known"}`] : []) : []);
	return `(From Oohki, not from the person: this was cut off in the middle, because the computer or Oohki went down. Nobody stopped you or said no. Their last line was: "${line?.role === "user" ? textIn(line.content) : ""}"${steps.length ? `\nWhat came of your steps since then:\n${steps.join("\n")}` : ""}\nLook at what is there already before you do anything again, then go on to the end.)${open}`;
}

const all = (messages: readonly Message[]): string => messages.flatMap((m) => m.role === "user" ? [`They: ${textIn(m.content)}`] : m.role === "assistant" ? m.blocks.flatMap((b) => b.type === "text" && b.text.trim() ? [`You: ${b.text.trim()}`] : []) : []).join("\n");

/** What is said now. What came before it and was never answered may have been heard, or not. */
const said = (line: readonly Message[]): string => `${line.length > 1 ? `(From Oohki: this came before and was broken off. You may have heard it, and done some of it.\n${all(line.slice(0, -1))}\n)\n\n` : ""}${line.slice(-1).map((m) => m.role === "user" ? textIn(m.content) : "").join("")}`;

/** For a session that does not know it: what was said in this stretch before. */
function earlier(messages: readonly Message[]): string {
	const lines = all(messages);
	return lines ? `(From Oohki: this was said before, in this same conversation.\n${lines.length > HISTORY ? `[the beginning is left out]${lines.slice(-HISTORY)}` : lines}\n)\n\n` : "";
}
