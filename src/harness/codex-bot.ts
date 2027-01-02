// Codex in the place of a Bot's model: how it is started, and what goes over the pipe to its app-server and back.
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { textIn, writeWhole } from "../bot/index.ts";
import { bare, codex, counting, endOf, MISSING, questionOf, serve, side, SIGNED_OUT, toml, type Message } from "./codex.ts";
import type { Trouble } from "./harness.ts";
import { nodeOn, temporary, text, trusted, type Guarded } from "./process.ts";
import { lookedFor, OWED, SAID_NO, Talk, USUAL, type Call, type Input, type Model, type Runner, type Said, type Signal, type Skill, type Talking, type Told, type Wish } from "./talk.ts";

/** What it has besides and a Bot has no use for: it needs somebody at a window of Codex's, goes on after the answer, leaves
 *  this conversation, or is there twice, for Oohki has what must outlast an answer or be seen by others. */
const OFF = ["apps", "browser_use", "computer_use", "goals", "hooks", "image_generation", "in_app_browser", "memories", "plugins", "skill_search", "sleep_tool", "tool_suggest", "workspace_dependencies"];

/** What only a Bot on Codex has to know. All else is told to every Bot alike. */
const TOLD = `Oohki's tools are those of the namespace oohki. Nothing you start goes on after your answer, but for what you give to another Bot or hand over with these tools.
No command runs outside your sandbox. What a command needs besides, it asks for with sandbox_permissions "with_additional_permissions": the internet, or an opened folder that it changes something in. A folder that is not open yet you ask for with open_folder.`;
const OUTSIDE = "Not done, and they were not asked: this leaves the sandbox, or is for a place that is not open to you.";
const ONE_BY_ONE = "Not done, and they were not asked: outside your own folder, change one file at a time.";
/** Milliseconds. What more a step needs is asked for right after it is told of. */
const SOON = 100;
/** What begins so long after a command is not beside it: the command was left running. */
const LATER = 1_000;
/** The longest that it waits for a command it has just begun. Only then is it told how to ask for that one again. */
const FIRST_WAIT = 30_000;

const inputOf = ({ line, pictures }: Said): object[] => [...pictures.map((p) => ({ type: "image", url: `data:${p.mediaType};base64,${p.data}` })), { type: "text", text: line, text_elements: [] }];

/** One that changes several files has a step for each. Empty: nothing that is told, or not yet. */
function stepsOf(item: Message): Told[] {
	switch (item["type"]) {
		case "commandExecution": return [{ step: "run", input: { command: bare(text(item["command"])) } }];
		case "fileChange": return (item["changes"] as Message[] ?? []).map((c) => c["kind"]?.type === "add" ? { step: "write_file", input: { path: text(c["path"]), content: text(c["diff"]) } }
			: { step: "edit_file", input: { path: text(c["path"]), edits: [{ oldText: side([c], "-", "") ?? "", newText: side([c], "+", "") ?? "" }] } });
		case "dynamicToolCall": return [{ step: text(item["tool"]), input: item["arguments"] ?? {} }];
		case "mcpToolCall": return [{ step: "use_tool", input: { tool: `${text(item["server"])} ${text(item["tool"])}`, input: item["arguments"] ?? {} } }];
		case "imageView": return [{ step: "read_file", input: { path: text(item["path"]) } }];
		case "webSearch": {
			const { type, url, query } = item["action"] ?? {}, what = text(query ?? item["query"]);
			return type === "openPage" && url ? [{ step: "read_page", input: { url: text(url) } }] : what ? [{ step: "search_web", input: { query: what } }] : [];
		}
		default: return [];
	}
}
function outcomeOf(item: Message): readonly [says: string, isError: boolean] {
	const done = item["status"] === undefined || item["status"] === "completed";
	switch (item["type"]) {
		case "commandExecution": { const code = item["exitCode"], out = text(item["aggregatedOutput"]).trim(); return code ? [`Exit code ${code}\n${out}`.trim(), true] : [out || (done ? "" : "Not done."), !done]; }
		case "dynamicToolCall": return [((item["contentItems"] ?? []) as Message[]).map((c) => text(c["text"])).join("\n"), item["success"] === false];
		case "mcpToolCall": return [item["error"] ? text(item["error"].message) : textIn(item["result"]?.content ?? ""), !done];
		default: return [done ? "Done." : "Not done.", !done];
	}
}

/** What a command asks for besides, by its paths. Undefined: something else, which is to leave the sandbox. */
function wanted(more: Message | null | undefined): { readonly network: boolean; readonly reads: readonly string[]; readonly changes: readonly string[] } | undefined {
	if (!more) return undefined;
	const { read, write, entries } = more["fileSystem"] ?? {}, by = (how: string, plain: unknown): string[] => entries ? (entries as Message[]).flatMap((e) => e["access"] === how ? [text(e["path"]?.path)] : []) : (plain as string[] | null) ?? [];
	if ((entries as Message[] | undefined)?.some((e) => e["path"]?.type !== "path" || !/^(read|write)$/.test(e["access"]))) return undefined;
	return { network: more["network"]?.enabled === true, reads: by("read", read), changes: by("write", write) };
}

/** `program`: another one than the one that is found. */
/** `firstWait`: see `FIRST_WAIT`. */
export function codexBot({ env = process.env, program, firstWait = FIRST_WAIT }: { readonly env?: NodeJS.ProcessEnv; readonly program?: string; readonly firstWait?: number } = {}): Runner {
	const where = lookedFor("codex", env, program);
	return {
		id: "codex", name: "Codex", first: [{ id: USUAL, name: USUAL, efforts: [] }],
		trouble: codex({ env, ...(program ? { program } : {}) }).trouble,
		models: async () => {
			const found = await where();
			if (!found) return undefined;
			const { to, call, greet } = serve(found, env, { cwd: env["HOME"] ?? "/" }), late = setTimeout(() => to.end(), 15_000);
			const told = await Promise.race([greet().then(() => Promise.all([call("model/list", {}), call("config/read", { includeLayers: false })])).then(([list, { config }]) => modelsIn(list["data"], config?.model)), to.over.then(() => undefined)]).catch(() => undefined);
			to.close();
			await to.over;
			clearTimeout(late);
			return told;
		},
		talk: (stretch, place, model, effort, skills) => { const talk = new CodexTalk({ env, where, stretch, place, model, effort, skills }, firstWait); return { adapter: talk, program: talk }; },
	};
}
/** `theirs`: what they have chosen in Codex. */
function modelsIn(told: unknown, theirs: unknown): readonly Model[] | undefined {
	const all = (Array.isArray(told) ? told as Message[] : []).filter((m) => typeof m["model"] === "string" && m["hidden"] !== true), usual = all.find((m) => m["model"] === theirs) ?? all.find((m) => m["isDefault"]) ?? all[0];
	const offer = (m: Message, id: string): Model => ({ id, name: m === usual && id === USUAL && typeof theirs === "string" && m["model"] !== theirs ? theirs : text(m["displayName"] || m["model"]), efforts: (m["supportedReasoningEfforts"] as Message[] ?? []).map((e) => text(e["reasoningEffort"])) });
	return usual ? [offer(usual, USUAL), ...all.map((m) => offer(m, m["model"]))] : undefined;
}

class CodexTalk extends Talk {
	readonly #with: Talking;
	/** Codex gives a thread its name, so that is written down: beside the Bot's folder, where the Bot itself does not get. */
	readonly #file: string;
	#line: ReturnType<typeof serve> | undefined;
	#thread = "";
	#turn: string | undefined;
	#last: Message | undefined;
	/** What each turn is begun with, besides what is said. */
	#runs: { readonly model?: string; readonly effort?: string } = {};
	/** Words that have gone to it already. */
	readonly #sent = new Set<string>();
	/** What was not even asked for, and why. */
	readonly #refused = new Map<string, string>();
	/** Told of a moment ago, and not in the log yet. */
	#fresh: { readonly id: string; readonly told: Told[]; readonly late: NodeJS.Timeout } | undefined;
	/** When its commands began. */
	readonly #began = new Map<string, number>();
	/** They wait for a word from it. */
	#owes = false;
	#late: NodeJS.Timeout | undefined;
	/** When it last read something of theirs. */
	#heard = 0;
	/** Its turn was broken off for that, and goes on in another one. */
	#broken = false;
	readonly #firstWait: number;
	readonly #count = counting();

	constructor(talking: Talking, firstWait: number) {
		super("Codex", talking.place);
		this.#with = talking; this.#firstWait = firstWait;
		this.#file = path.join(path.dirname(talking.place.own), "codex.json");
	}

	protected override forget(): void {
		clearTimeout(this.#fresh?.late); clearTimeout(this.#late);
		this.#line = this.#turn = this.#last = this.#fresh = this.#late = undefined; this.#owes = this.#broken = false;
		for (const m of [this.#sent, this.#refused, this.#began]) m.clear();
		super.forget();
	}

	// ---- what goes to it --------------------------------------------------------

	#call(method: string, params: object): Promise<Message> { return this.#line!.call(method, { threadId: this.#thread, ...params }); }
	/** Read with what comes of the step that is under way. Refused when it was just over: then it begins with it again. */
	protected pass(id: string, said: Said): void {
		if (!this.#turn || this.#sent.has(id)) return;
		this.#sent.add(id);
		this.#call("turn/steer", { expectedTurnId: this.#turn, input: inputOf(said), clientUserMessageId: id }).catch(() => {});
	}
	/** What went to it cannot be fetched back, only answered for. After a stop it has forgotten it by itself. */
	protected callBack(id: string): void { if (!this.stopping && this.#sent.has(id)) this.#tellsBesides(`They took this back before you read it. It does not count: ${JSON.stringify(this.words.get(id)!.line)}`); }
	#tellsBesides(what: string): void { if (this.#turn) this.#call("turn/steer", { expectedTurnId: this.#turn, input: inputOf({ line: `(From Oohki, not from the person.) ${what}`, pictures: [] }) }).catch(() => {}); }
	/** What it has begun it waits for half a minute at most, and then reads what there is. After that it may wait for the same one again, for
	 *  minutes. Broken off there, it loses nothing: the command goes on, and it is told so. */
	aside(): void { this.#owes = true; this.#breakOff(); }
	#breakOff(): void {
		clearTimeout(this.#late);
		if (!this.#owes || !this.#began.size || !this.#turn || this.stopping) return;
		// Has it read a word since, it has been asked since, and that wait was over.
		const at = Math.max(...this.#began.values()), wait = at < this.#heard ? 0 : at + this.#firstWait - Date.now();
		if (wait > 0) { this.#late = setTimeout(() => this.#breakOff(), wait).unref(); return; }
		this.#owes = false; this.#broken = true;
		this.#call("turn/interrupt", { turnId: this.#turn }).catch(() => {});
	}
	protected hush(to: Guarded): void { if (this.#last) to.close(); else if (this.#turn) this.#call("turn/interrupt", { turnId: this.#turn }).catch(() => {}); else to.end(); }

	/** What the thread was made with. With other tools it cannot go on, for it keeps those it had. */
	#made(): { readonly stretch: string; readonly tools: string } { const { id, at } = this.#with.stretch; return { stretch: `${id} ${at}`, tools: createHash("sha256").update(JSON.stringify(this.#tools())).digest("hex") }; }
	#tools(): object {
		const later = this.offered.filter((t) => !t.first).map((t) => t.tool.name);
		// All it says of those that it is to fetch is this line.
		return [{ type: "namespace", name: "oohki", description: `Oohki's tools.${later.length ? ` There when they are wanted: ${later.join(", ")}.` : ""}`, tools: this.offered.map(({ tool, first }) => ({ type: "function", name: tool.name, description: tool.description, inputSchema: tool.parameters, ...(first ? {} : { deferLoading: true }) })) }];
	}
	protected *ways(): Iterable<{ readonly again: boolean }> {
		let kept: { stretch?: string; tools?: string; thread?: string } = {}; try { kept = JSON.parse(fs.readFileSync(this.#file, "utf8")); } catch { /* there was none, or it is broken */ }
		const { stretch, tools } = this.#made();
		if (kept.thread && kept.stretch === stretch && kept.tools === tools) { this.#thread = kept.thread; yield { again: true }; }
		yield { again: false };
	}

	/** Said for this run only, it goes before all settings, and none are written. Everything is shut and what a command needs is opened: were
	 *  the person's home shut by name instead, nothing in it could be asked what it is, and node and git ask that of every folder above. */
	#held(programs: string, aside: string): string[] {
		const { own, shared, shut, web } = this.place, read = (dirs: readonly string[]) => Object.fromEntries(dirs.map((d) => [d, "read"]));
		const files = {
			":minimal": "read", ":workspace_roots": "read", ":tmpdir": "write", ...read(fs.readdirSync("/").filter((n) => !/^(\.|(Users|home|root|Volumes)$)/.test(n)).map((n) => `/${n}`)), ...read(nodeOn(programs)),
			...Object.fromEntries(shut.filter((s) => !/^\/(Users|home|root|Volumes)\//.test(s)).map((s) => [s, "deny"])), ...Object.fromEntries([own, ...shared()].flatMap((d) => [[d, "write"], [path.join(d, ".git"), "write"]])),
		};
		return [
			`permissions.oohki={filesystem=${toml(files)},network={enabled=false}}`, 'default_permissions="oohki"', 'approval_policy="on-request"', 'approvals_reviewer="user"', "features.exec_permission_approvals=true", "suppress_unstable_features_warning=true",
			// What it says itself of permissions is about leaving the sandbox.
			"include_permissions_instructions=false",
			`projects={${JSON.stringify(own)}={trust_level="untrusted"}}`, "project_doc_max_bytes=0", "notify=[]", ...OFF.map((f) => `features.${f}=false`), "agents.enabled=false", "skills.bundled.enabled=false", "tools.experimental_request_user_input.enabled=false",
			// What it opens by an address could carry something out. Then only what was put by for all is searched.
			`web_search="${web() ? "live" : "cached"}"`,
			`shell_environment_policy.set=${toml({ TMPPREFIX: path.join(aside, "zsh"), SSL_CERT_FILE: this.#with.env["SSL_CERT_FILE"] ?? trusted().list })}`,
		].flatMap((s) => ["-c", s]);
	}

	protected async start({ again }: { readonly again: boolean }, prompt: string, said: Said, signal: Signal): Promise<void> {
		const { env, where, place, skills = () => [] } = this.#with, found = await where();
		if (signal?.aborted) throw new Error("stopped");
		if (!found) { this.ends(MISSING); return; }
		const own = temporary(), known = skills(), told = known.length ? shelf(known) : undefined, line = this.#line = serve(found, env, { args: this.#held(found.path, own.folder), cwd: place.own, more: own.env, hear: (m) => { this.#hear(m); this.seen(); } });
		let refused = "", problem: Trouble | undefined;
		this.runs(line.to, ({ code, complained, why }) => {
			told?.gone();
			own.gone();
			const end = endOf(this.#last, { says: "", stopping: this.stopping, refused, problem, code, complained, why });
			this.lost = end.how === "lost";
			return end.problem;
		});
		const begin = async (): Promise<void> => {
			if (!await line.greet()) { problem = SIGNED_OUT; line.to.close(); return; }
			await this.#open(line, again, `${prompt}\n\n${TOLD}`, told?.folder);
			if (this.stopping) { line.to.end(); return; }
			await this.#begin(inputOf(said));
		};
		begin().catch((e: unknown) => { refused = e instanceof Error ? e.message : String(e); line.to.close(); });
	}

	/** Takes up the thread, or begins it. */
	async #open({ call }: ReturnType<typeof serve>, again: boolean, role: string, shelf: string | undefined): Promise<void> {
		const { place: { own: cwd }, model, effort } = this.#with;
		if (shelf) await call("skills/extraRoots/set", { extraRoots: [shelf] });
		const [{ config = {} }, { data = [] }] = await Promise.all([call("config/read", { includeLayers: false, cwd }), call("skills/list", { cwds: [cwd] })]);
		// Theirs are for their own work with it, and what a Bot leaves in its folder nobody has agreed to.
		const quiet = {
			mcp_servers: Object.fromEntries(Object.keys(config.mcp_servers ?? {}).map((n) => [n, { enabled: false }])),
			skills: { bundled: { enabled: false }, config: (data as Message[]).flatMap((d) => d["skills"] as Message[] ?? []).filter((s) => !shelf || !text(s["path"]).startsWith(shelf + path.sep)).map((s) => ({ path: s["path"], enabled: false })) },
		};
		const runs = model === USUAL ? { model: config.model, effort: effort ?? config.model_reasoning_effort } : { model, effort };
		this.#runs = Object.fromEntries(Object.entries(runs).filter(([, v]) => typeof v === "string"));
		const what = { cwd, developerInstructions: role, config: quiet, ...(this.#runs.model ? { model: this.#runs.model } : {}) };
		const { thread } = await call(again ? "thread/resume" : "thread/start", again ? { threadId: this.#thread, excludeTurns: true, ...what } : { ...what, dynamicTools: this.#tools() });
		this.#thread = text(thread?.id);
		if (!again) writeWhole(this.#file, `${JSON.stringify({ ...this.#made(), thread: this.#thread })}\n`, 0o600);
		this.ready = true;
		this.seen();
	}
	#begin(input: readonly object[], id?: string): Promise<Message> { return this.#call("turn/start", { input, ...this.#runs, environments: this.#sees(), ...(id ? { clientUserMessageId: id } : {}) }); }
	/** The folders that it may look into. */
	#sees(): object[] { const { own, shared, opened } = this.place; return [{ environmentId: "local", cwd: own, runtimeWorkspaceRoots: [own, ...shared(), ...opened()] }]; }
	protected override async hold(): Promise<void> { if (this.#turn) await this.#call("turn/settings/update", { turnId: this.#turn, environments: this.#sees() }).catch(() => {}); }

	// ---- what comes from it -----------------------------------------------------

	#hear(m: Message): void {
		const p: Message = m["params"] ?? {}, item: Message = p["item"] ?? {};
		if (m["id"] !== undefined) { this.#asks(m["id"], String(m["method"]), p); return; }
		if (p["threadId"] !== undefined && p["threadId"] !== this.#thread) return;
		switch (m["method"]) {
			case "turn/started":
				this.#turn = p["turn"]?.id;
				for (const [id, said] of this.words) this.pass(id, said);
				break;
			case "item/started": this.#started(item); break;
			case "item/agentMessage/delta": this.says(text(p["delta"])); break;
			case "item/completed": this.#completed(item); break;
			case "serverRequest/resolved": this.settled(String(p["requestId"])); break;
			case "thread/tokenUsage/updated": { const u = this.#count(p); if (u && this.#turn) for (const k of ["read", "kept", "written"] as const) this.spent[k] += u[k]; break; }
			case "account/rateLimits/updated": {
				const { primary, secondary } = p["rateLimits"] ?? {}, full = [primary, secondary].flatMap((w) => w?.usedPercent >= 100 && typeof w.resetsAt === "number" ? [w.resetsAt * 1000] : []);
				this.more = full.length ? Math.max(...full) : undefined;
				break;
			}
			case "turn/completed": this.#over(p["turn"] ?? {}); break;
		}
	}

	#started(item: Message): void {
		this.#flush();
		if (item["type"] === "agentMessage") { if (!this.words.size) this.#owes = false; this.#leave(0); this.says(""); return; }
		const id = text(item["id"]), told = stepsOf(item);
		if (!told.length) return;
		this.#leave(LATER);
		if (item["type"] === "commandExecution") this.#began.set(id, Date.now());
		if (item["type"] === "commandExecution" || item["type"] === "fileChange") this.#fresh = { id, told, late: setTimeout(() => { this.#flush(); this.seen(); }, SOON).unref() };
		else this.#tells(id, told);
	}
	#completed(item: Message): void {
		this.#flush();
		const id = text(item["id"]);
		if (item["type"] === "userMessage") { this.#heard = Date.now(); for (const word of text(item["clientId"]).split(" ")) this.words.delete(word); return; }
		// Of some it says only at the end what they were.
		if (!this.calls.has(id)) this.#tells(id, stepsOf(item));
		this.#began.delete(id);
		const [says, isError] = outcomeOf(item), why = this.#refused.get(id);
		this.came(id, why ?? says, isError || why !== undefined);
	}
	/** It need not ask for it. */
	#flush(): void {
		if (!this.#fresh) return;
		const { id, told, late } = this.#fresh;
		clearTimeout(late);
		this.#fresh = undefined;
		this.#tells(id, told);
	}
	#tells(id: string, [first, ...rest]: readonly Told[]): void {
		if (!first) return;
		const of: Call = { id, ...first, aside: false };
		this.tell(of);
		for (const [i, t] of rest.entries()) this.tell({ id: `${id} ${i + 2}`, ...t, aside: false, of });
		this.known(id);
	}
	/** It does not wait for a command that takes long: it goes on, or answers a word of theirs. So does the log. */
	#leave(after: number): void { for (const [id, at] of this.#began) { const c = this.calls.get(id); if (c && !c.wish && Date.now() - at >= after) { c.left = true; this.#began.delete(id); } } }

	#over(turn: Message): void {
		this.#flush();
		this.#turn = undefined;
		const broken = this.#broken && turn["status"] === "interrupted"; this.#broken = false;
		if (this.stopping) { this.#last = turn; this.#line?.to.close(); return; }
		if (broken) { this.#leave(0); if (!this.words.size) this.besides(OWED); }
		// What it has not read yet it reads now, and answers.
		if ((broken || turn["status"] === "completed") && this.words.size) {
			const ids = [...this.words.keys()];
			for (const id of ids) this.#sent.add(id);
			this.#begin([...this.words.values()].flatMap(inputOf), ids.join(" ")).catch(() => { this.#line?.to.close(); });
			return;
		}
		this.#last = turn;
		this.ends(endOf(turn, { says: "", stopping: false, refused: "", problem: undefined, code: null, complained: "" }).problem);
	}

	// ---- what it asks -------------------------------------------------------------

	#asks(request: unknown, method: string, p: Message): void {
		const reply = (result: object): void => this.#line?.to.send({ id: request, result }), id = String(request), item = text(p["itemId"]), decide = (decision: "accept" | "decline") => (): void => reply({ decision }), allow = decide("accept"), deny = (why = SAID_NO): void => { /* First: with the end of the step it goes on at once. */ if (why !== SAID_NO) this.#tellsBesides(why); decide("decline")(); }, wish: Wish = { id, allow, deny };
		const refuse = (why = OUTSIDE): void => { this.#refused.set(item, why); deny(why); };
		switch (method) {
			case "item/tool/call": {
				const give = (said: string, isError: boolean): void => reply({ contentItems: [{ type: "inputText", text: said }], success: !isError });
				if (this.offered.some((t) => t.tool.name === p["tool"])) this.wishes(text(p["callId"]), { step: text(p["tool"]), input: p["arguments"] ?? {} }, { id, allow: () => {}, deny: () => {}, give }); else give(`There is no tool ${text(p["tool"])}.`, true);
				return;
			}
			case "item/commandExecution/requestApproval": {
				const host = p["networkApprovalContext"]?.host;
				if (host) { this.#flush(); if (this.mayReach(text(host))) allow(); else this.wishes(`${item} ${id}`, { step: "reach", input: { host: text(host) } }, wish); return; }
				const more = wanted(p["additionalPermissions"]), fresh = this.#take(item);
				const changes = more?.changes.filter((f) => !this.place.works(f)) ?? [], input: Input = { command: bare(text(p["command"])), ...(more?.network ? { network: true } : {}), ...(changes.length ? { changes } : {}), ...(p["reason"] ? { why: text(p["reason"]) } : {}) }, told = { step: "run", input };
				if (fresh || !this.calls.has(item)) this.#tells(item, [told]);
				// Without a word of what more it needs it would run outside its sandbox.
				if (!more || ![...more.reads, ...more.changes].every(this.place.reaches)) refuse();
				else if (more.network && !this.place.web() || changes.length) { if (this.owes(told)) allow(); else this.wishes(item, told, wish); } else allow();
				return;
			}
			case "item/fileChange/requestApproval": {
				const told = this.#take(item) ?? [], [first] = told;
				this.#tells(item, told);
				if (!first || !told.every((t) => this.place.reaches(text(t.input["path"])))) refuse();
				else if (told.every((t) => this.place.works(text(t.input["path"])))) allow();
				// It asks once for all of them, and each is for them to see.
				else if (told.length > 1) refuse(ONE_BY_ONE);
				else if (this.owes(first)) allow(); else this.wishes(item, first, wish);
				return;
			}
			default: { const q = questionOf(id, method, p, [], this.place.own); if (q) reply(q.reply(false)); else this.#line?.to.send({ id: request, error: { code: -32601, message: "not supported" } }); }
		}
	}
	/** Asked about before it was in the log: then what it asks for comes there with it. */
	#take(id: string): Told[] | undefined {
		if (this.#fresh?.id !== id) return undefined;
		const { told, late } = this.#fresh;
		clearTimeout(late);
		this.#fresh = undefined;
		return told;
	}
}

/** Its own way to have something read when it is wanted: a line about each, and the rest on demand. By its real path, as Codex says it back. */
function shelf(skills: readonly Skill[]): ReturnType<typeof temporary> {
	const made = temporary(fs.realpathSync(os.tmpdir())), dir = made.folder;
	for (const { name, text } of skills) { fs.mkdirSync(path.join(dir, name)); fs.writeFileSync(path.join(dir, name, "SKILL.md"), text); }
	return made;
}
