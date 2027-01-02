// Claude Code in the place of a Bot's model: how it is started, and what goes over the pipe to it and back.
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pkg from "../../package.json" with { type: "json" };
import { siteOf, textIn } from "../bot/index.ts";
import { claudeCode, endOf, HELD, MISSING, tidy, troubleIn } from "./claude.ts";
import type { Trouble } from "./harness.ts";
import { guarded, nodeOn, passedOn, temporary, text, trusted, type Guarded } from "./process.ts";
import { lookedFor, OWED, Talk, USUAL, type Call, type Input, type Model, type Runner, type Said, type Signal, type Talking, type Told, type Wish } from "./talk.ts";

/** Its short names, until it has said itself what they stand for. */
const MODELS: readonly Model[] = [USUAL, "opus", "sonnet", "haiku", "fable"].map((id) => ({ id, name: id, efforts: ["low", "medium", "high", "xhigh", "max"] }));

/** What it works with of its own. All else it has needs somebody at a terminal, goes on after the answer, leaves this
 *  conversation, or is there twice: Oohki has what must outlast an answer or be seen by others. */
const FETCH = "ToolSearch", ITS_OWN = ["Agent", "Bash", "Edit", "NotebookEdit", "Read", "Skill", FETCH, "WebFetch", "WebSearch", "Write"];

/** What only a Bot on Claude Code has to know. All else is told to every Bot alike. */
const TOLD = "Oohki's tools are the ones that begin with mcp__oohki__. Nothing you start goes on after your answer, but for what you give to another Bot or hand over with these tools.";
/** A rule for it to ask. By itself it has helpers go on beside its work, and a command when it likes: then it has them under way when it
 *  answers, and what they wait for goes on without anybody having asked for it. */
const ASKED = ["Agent", "Bash(run_in_background:true)"], IN_FRONT = "Not done. Leave run_in_background out: what takes long goes on by itself when the person waits for a word from you.";
/** Milliseconds. What it lets a command take, and the most; and after how long it tells of one that it began. */
const LIMIT = 120_000, MOST = 600_000, TOLD_AFTER = 3_000;
const NO_WEB = "This address is not opened: only the web is read, not this computer or the network it is in, and no address with a password in it.";

function stepOf(tool: string, input: Input): Told {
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

/** A line of theirs is no command to the program, and names no file for it to read unasked: it would, also a shut one. */
const plain = (line: string): string => line.replace(/(^|\s)@(?=\S)/g, "$1\u2060@").replace(/^(?=\s*\/)/, "\u2060");
/** The end of what a command printed. */
function lastOf(file: string, most = 8_000): string {
	try {
		const at = fs.openSync(file, "r");
		try { const { size } = fs.fstatSync(at), end = Buffer.alloc(Math.min(size, most)); fs.readSync(at, end, 0, end.length, size - end.length); return end.toString("utf8").trim(); } finally { fs.closeSync(at); }
	} catch { return ""; }
}
/** What it is given to read, and to look at. */
const inside = ({ line, pictures }: Said): string | object[] => pictures.length ? [...pictures.map((p) => ({ type: "image", source: { type: "base64", media_type: p.mediaType, data: p.data } })), { type: "text", text: plain(line) }] : plain(line);

/** `program`: another one than the one that is found. */
export function claudeBot({ env = process.env, program }: { readonly env?: NodeJS.ProcessEnv; readonly program?: string } = {}): Runner {
	const where = lookedFor("claude", env, program);
	return {
		id: "claude", name: "Claude Code", first: MODELS,
		trouble: claudeCode({ env, ...(program ? { program } : {}) }).trouble,
		models: async () => { const at = await where(); return at && offered(at, env); },
		talk: (stretch, place, model, effort, skills) => { const talk = new ClaudeTalk({ env, where, stretch, place, model, effort, skills }); return { adapter: talk, program: talk }; },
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

class ClaudeTalk extends Talk {
	readonly #with: Talking;
	/** Its names for the session, always the same for a stretch, so that nothing has to be stored. The first is the one, unless
	 *  what the program keeps under it is broken: then it neither goes on with it nor begins it again. */
	readonly #sessions: readonly string[];
	#session = 0;
	#node: readonly string[] = [];
	/** Where it keeps this Bot's conversations, and what of a result was too long to show; */
	readonly #kept: string;
	/** and what this line puts aside for a while. */
	#aside: string | undefined;
	#settings = "";
	/** How it ended. */
	#last: Record<string, any> | undefined;
	#code: Trouble["code"] | undefined;
	readonly #answers = new Map<string, () => void>();
	/** How long a command may take, by its call; and until when that is. */
	readonly #limits = new Map<string, number>();
	readonly #until = new Map<string, number>();
	/** What it has under way, commands and helpers, each with the call it came from; and of these, by the call, what goes on without it. */
	readonly #tasks = new Map<string, string>();
	readonly #going = new Map<string, NodeJS.Timeout | undefined>();
	/** One of them has ended, and it has not been told yet. */
	#news = false;
	/** It has said all there is to say and waits for one of them. That is a step, for whoever looks wants to know what it waits for. */
	#rest: Call | undefined;

	constructor(talking: Talking) {
		super("Claude Code", talking.place);
		this.#with = talking;
		const { env, stretch, place } = talking;
		this.#kept = path.join(env["CLAUDE_CONFIG_DIR"] ?? path.join(env["HOME"] ?? os.homedir(), ".claude"), "projects", place.own.replace(/[^a-zA-Z0-9]/g, "-"));
		this.#sessions = ["", " 2", " 3"].map((n) => {
			const h = createHash("sha256").update(`${stretch.id} ${stretch.at} ${place.own}${n}`).digest("hex");
			return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
		});
	}

	protected override forget(): void {
		this.#last = this.#code = this.#rest = undefined; this.#news = false;
		for (const late of this.#going.values()) clearTimeout(late);
		for (const m of [this.#answers, this.#limits, this.#until, this.#tasks, this.#going]) m.clear();
		super.forget();
	}

	// ---- what goes to it --------------------------------------------------------

	protected pass(uuid: string, said: Said): void { this.to!.send({ type: "user", uuid, message: { role: "user", content: inside(said) }, priority: "next" }); }
	#order(request: object, id: string = randomUUID()): void { this.to?.send({ type: "control_request", request_id: id, request }); }
	protected callBack(uuid: string): void { this.#order({ subtype: "cancel_async_message", message_uuid: uuid }); }
	/** At rest there is nothing that it would put down and say so. */
	protected hush(to: Guarded): void { if (!this.#last) this.#order({ subtype: "interrupt" }); if (this.#last || this.#rest) to.close(); }
	aside(): void {
		for (const c of this.calls.values()) if ((c.step === "run" || c.step === "helper") && !(c.aside || c.of || c.wish || c.done || c.left)) this.#order({ subtype: "background_tasks", tool_use_id: c.id });
		if (!this.words.size) this.besides(OWED);
	}
	#reply(request: string, response: object): void { this.to?.send({ type: "control_response", response: { subtype: "success", request_id: request, response } }); }

	/** Told while it runs. */
	protected override async hold(): Promise<void> {
		const now = this.#held();
		if (now === this.#settings || !this.to) return;
		this.#settings = now;
		const id = randomUUID();
		await new Promise<void>((done) => {
			const late = setTimeout(done, 3_000);
			this.#answers.set(id, () => { clearTimeout(late); done(); });
			this.#order({ subtype: "apply_flag_settings", settings: JSON.parse(now) }, id);
		});
	}
	#held(): string {
		const { own, shared, shut, opened } = this.place, together = shared();
		return JSON.stringify({ autoMemoryEnabled: false, disableBundledSkills: true, permissions: { additionalDirectories: together, ask: ASKED }, sandbox: { ...HELD, filesystem: { denyRead: [...["/Users", "/home", "/Volumes"].filter((d) => fs.existsSync(d)), ...shut], allowRead: [own, this.#kept, ...together, ...opened(), ...this.#node], allowWrite: together } } });
	}

	protected *ways(known: boolean): Iterable<{ readonly again: boolean }> {
		for (; this.#session < this.#sessions.length; this.#session++) for (const again of [known, !known]) yield { again };
		this.#session = 0;
	}

	protected async start({ again }: { readonly again: boolean }, prompt: string, line: Said, signal: Signal): Promise<void> {
		const { env, where, place, model, effort, skills = () => [] } = this.#with, found = await where();
		if (signal?.aborted) throw new Error("stopped");
		if (!found) { this.ends(MISSING); return; }
		// In a file, for everybody on this computer sees how a program was started.
		const aside = temporary(os.tmpdir()), told = aside.folder, role = path.join(told, "role.md"), own = temporary(), known = skills();
		fs.writeFileSync(role, `${prompt}\n\n${TOLD}`, { mode: 0o600 });
		// Its own way to have something read when it is wanted: a line about each, and the rest on demand.
		if (known.length) for (const [file, text] of [[".claude-plugin/plugin.json", JSON.stringify({ name: "oohki", version: pkg.version, description: "How things are done here, agreed to by the person" })], ...known.map((s) => [`skills/${s.name}/SKILL.md`, s.text])] as [string, string][]) { fs.mkdirSync(path.dirname(path.join(told, file)), { recursive: true }); fs.writeFileSync(path.join(told, file), text); }
		this.#aside = own.folder;
		this.#node = nodeOn(found.path); this.#settings = this.#held();
		const to = guarded(found.program, [
			"-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--replay-user-messages", "--permission-prompt-tool", "stdio",
			"--permission-mode", "acceptEdits", "--setting-sources", "", "--settings", this.#settings, "--tools", ITS_OWN.join(","), ...(known.length ? ["--plugin-dir", told] : []),
			"--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: { oohki: { type: "sdk", name: "oohki" } } }), "--allowedTools", "mcp__oohki,Skill",
			"--append-system-prompt-file", role, ...(model === USUAL ? [] : ["--model", model]), ...(effort === undefined ? [] : ["--effort", effort]), again ? "--resume" : "--session-id", this.#sessions[this.#session]!,
		// One of Oohki's tools may wait for the person as long as they like.
		], { cwd: place.own, env: { ...passedOn(env), ...own.env, PATH: found.path, CLAUDE_ENV_FILE: trusted().said, MCP_TOOL_TIMEOUT: "2000000000" }, hear: (m) => this.#hear(m) });
		this.runs(to, ({ code, complained, why }) => {
			aside.gone();
			own.gone();
			tidy(place.own);
			const { how, problem } = endOf(this.#last, { stopping: this.stopping, trouble: this.#code, code, complained, why });
			this.lost = how === "lost" || /Session ID \S+ is already in use/.test(complained);
			return problem;
		});
		to.send({ type: "user", message: { role: "user", content: inside(line) } });
	}

	// ---- what comes from it -----------------------------------------------------

	#hear(m: Record<string, any>): void {
		const helper = typeof m["parent_tool_use_id"] === "string", blocks = (Array.isArray(m["message"]?.content) ? m["message"].content : []) as Record<string, any>[];
		switch (m["type"]) {
			case "system": if (m["subtype"] === "init") this.ready = true; else this.#task(m); break;
			case "rate_limit_event": { const { status, resetsAt, errorCode } = m["rate_limit_info"] ?? {}; this.more = status === "rejected" && typeof resetsAt === "number" && !errorCode ? resetsAt * 1000 : undefined; break; }
			case "stream_event": {
				const e = m["event"];
				if (helper) return;
				if (e.type === "message_start") { this.#news = false; if (this.#rest) this.#rest.left = true; this.#rest = undefined; }
				if (e.type === "content_block_delta" && e.delta?.type === "text_delta" && e.delta.text) this.says(e.delta.text);
				else if (e.type === "content_block_start" && e.content_block?.type === "text") this.says("");
				break;
			}
			case "assistant":
				if (m["error"]) this.#code = troubleIn(m["error"]);
				// That it has what is said of a tool fetched is no step of its work.
				for (const b of blocks) if (b["type"] === "tool_use" && b["name"] !== FETCH) {
					if (helper) this.helpers.set(b["id"], m["parent_tool_use_id"]); else this.tell({ id: b["id"], ...stepOf(b["name"], b["input"] ?? {}), aside: false });
					if (b["name"] === "Bash") this.#limits.set(b["id"], Math.min(Number(b["input"]?.timeout) || LIMIT, MOST));
					this.known(b["id"]);
				}
				break;
			case "user":
				if (m["isReplay"]) this.words.delete(String(m["uuid"]));
				for (const b of blocks) if (b["type"] === "tool_result") {
					const id = b["tool_use_id"], says = textIn(b["content"]).replace(/<system-reminder>[^]*?<\/system-reminder>/g, "").trim();
					// What goes on has not come to anything yet.
					if (!this.#going.has(id)) this.came(id, says, b["is_error"] === true);
					else if (!this.calls.get(id)?.left) this.came(id, `${says.replace(/\s*Command did not complete within [^]*$/, "")}\nStopped: it took longer than it may.`.trim(), true);
				}
				break;
			case "control_request": this.#request(String(m["request_id"]), m["request"] ?? {}); break;
			case "control_response": this.#answers.get(m["response"]?.request_id)?.(); break;
			case "control_cancel_request": this.settled(String(m["request_id"])); break;
			case "result": {
				const u = m["usage"] ?? {}, n = (what: string): number => typeof u[what] === "number" ? u[what] : 0;
				this.spent.read += n("input_tokens"); this.spent.kept += n("cache_read_input_tokens"); this.spent.made += n("cache_creation_input_tokens"); this.spent.written += n("output_tokens");
				const { how, problem } = endOf(m, { stopping: this.stopping, trouble: this.#code, code: null, complained: "" });
				// What it has not read yet it reads now, and answers.
				// What has just ended it is told of now, and it goes on by itself; and what still goes on ends with it if it ends.
				const going = [...this.#going.keys()].map((id) => this.calls.get(id)).find((c) => c && !c.done);
				if (!this.stopping && !problem && (this.words.size || this.#news || going)) {
					if (going && !this.words.size && !this.#news) this.tell(this.#rest = { id: `rest ${this.calls.size}`, step: going.step, input: going.input, aside: false, of: going });
					break;
				}
				this.#last = m;
				if (this.stopping) { this.to?.close(); break; }
				// That there is no such session is seen when it ends.
				if (how !== "lost") this.ends(problem);
				break;
			}
			default: return;
		}
		this.seen();
	}

	/** A command or a helper has begun, goes on without it, or has ended. */
	#task(m: Record<string, any>): void {
		const task = text(m["task_id"]), id = this.#tasks.get(task) ?? text(m["tool_use_id"]), call = this.calls.get(id);
		if (m["subtype"] === "task_started") { this.#tasks.set(task, id); const limit = this.#limits.get(id); if (limit !== undefined) this.#until.set(id, Date.now() + limit - TOLD_AFTER); }
		if (m["subtype"] === "task_notification" && this.#going.has(id)) {
			clearTimeout(this.#going.get(id));
			this.#news = true;
			if (call && !call.done) this.came(id, (call.step === "run" ? lastOf(text(m["output_file"])) : "") || text(m["summary"]), m["status"] !== "completed");
		} else if ((m["is_backgrounded"] ?? m["patch"]?.is_backgrounded) === true && !this.#going.has(id)) {
			// It would let it go on for half an hour. A command keeps the time it was given, and has none left if that is why it is told of here.
			const until = this.#until.get(id), rest = until === undefined ? undefined : until - Date.now(), left = rest !== undefined && rest < 500 ? 0 : rest;
			this.#going.set(id, left === undefined ? undefined : setTimeout(() => this.#order({ subtype: "stop_task", task_id: task }), left).unref());
			if (call && left !== 0) call.left = true;
		}
	}

	#request(id: string, r: Record<string, any>): void {
		if (r["subtype"] === "can_use_tool") {
			const deny = (message: string): void => this.#reply(id, { behavior: "deny", message });
			const tool = String(r["tool_name"]), input = (r["input"] ?? {}) as Input;
			if (tool === "Agent") { this.#reply(id, { behavior: "allow", updatedInput: { ...input, run_in_background: false } }); return; }
			// Not changed for it here: a rule of their house for that command would not be seen then.
			if (tool === "Bash" && input["run_in_background"]) { deny(IN_FRONT); return; }
			const ruled = r["decision_reason_type"] === "rule", told = stepOf(tool, input), wish: Wish = { id, allow: () => this.#reply(id, { behavior: "allow", updatedInput: input }), deny };
			// Its sandbox holds a command, whoever says yes to it, and none leaves it. It asks when it cannot read one; only a rule of the person's house is a reason.
			// What a company's own settings keep out of the sandbox looks the same here and is not asked for either (ADR 0007).
			const said = tool === "Bash" && !ruled ? true : this.#verdict(tool, input);
			if (typeof said === "string") deny(said);
			else if (said || this.owes(told)) wish.allow();
			else this.wishes(String(r["tool_use_id"] ?? id), told, wish);
			return;
		}
		if (r["subtype"] !== "mcp_message") { this.to?.send({ type: "control_response", response: { subtype: "error", request_id: id, error: "not supported" } }); return; }
		const { method, params, id: rpc } = r["message"] ?? {}, back = (result: object): void => this.#reply(id, { mcp_response: { jsonrpc: "2.0", id: rpc ?? 0, result } });
		if (method === "tools/call") this.wishes(String(params?._meta?.["claudecode/toolUseId"] ?? id), { step: String(params?.name), input: params?.arguments ?? {} }, { id, allow: () => {}, deny: () => {}, give: (said, isError) => back({ content: [{ type: "text", text: said }], isError }) });
		else if (method === "initialize") back({ protocolVersion: params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "oohki", version: pkg.version } });
		else if (method === "tools/list") back({ tools: this.offered.map(({ tool, first }) => ({ name: tool.name, description: tool.description, inputSchema: tool.parameters, ...(first ? { _meta: { "anthropic/alwaysLoad": true } } : {}) })) });
		else back({});
	}

	/** Yes, why not, or undefined: that is for the person to say. The folders are open or shut to it as they are to every Bot. */
	#verdict(tool: string, input: Input): true | string | undefined {
		const file = input["file_path"] ?? input["notebook_path"] ?? input["path"], { reaches } = this.place;
		if (file !== undefined && !reaches(text(file)) && !this.#isOwn(text(file), tool === "Read")) return `${text(file)} is not in your folder and not in an opened one. Ask with mcp__oohki__open_folder.`;
		if (tool === "WebFetch" && siteOf(text(input["url"])) === undefined) return NO_WEB;
		if (tool === "Read" || tool === "WebSearch" || tool === FETCH || (tool === "SandboxNetworkAccess" && this.mayReach(text(input["host"])))) return true;
		return undefined;
	}
	/** What the program itself has put down for this Bot, by its real path. */
	#isOwn(file: string, reads: boolean): boolean {
		let real: string; try { real = fs.realpathSync(reads ? file : path.dirname(file)); } catch { return false; }
		return [this.#aside, ...(reads ? [this.#kept] : [])].some((d) => d !== undefined && `${real}/`.startsWith(`${fs.existsSync(d) ? fs.realpathSync(d) : d}/`));
	}
}
