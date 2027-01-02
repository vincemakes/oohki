// Codex, through its app-server: requests, answers and news as lines of JSON, both ways.
import fs from "node:fs";
import path from "node:path";
import pkg from "../../package.json" with { type: "json" };
import type { Ask, Doing, End, Harness, Job, Run, Trouble, Used } from "./harness.ts";
import { find, from, guarded, masked, passedOn, temporary, text, trusted, type Guarded } from "./process.ts";

export const MISSING: Trouble = { code: "missing", message: "Codex is not installed on this computer, or Oohki cannot find it." };
export const SIGNED_OUT: Trouble = { code: "signed_out", message: "Codex is not signed in. The person signs in themselves: open a terminal, type codex, and follow what it says." };
/** Said when it wants to ask the person something that yes and no do not answer. */
const NOBODY = "Nobody can be asked during this run. Choose what is sensible and go on; or end here and say what you need to know, and you will be told and can go on.";

export type Message = Record<string, any>;
/** What comes back for a question, by the person's answer. */
type Reply = (yes: boolean) => object;

/** The app-server, begun and greeted. `hear` gets everything but the answers to `call`. */
export function serve(found: { readonly program: string; readonly path: string }, env: NodeJS.ProcessEnv, { args = [], cwd, more = {}, hear = () => {} }: { readonly args?: readonly string[]; readonly cwd: string; readonly more?: Readonly<Record<string, string>>; readonly hear?: (m: Message) => void }) {
	const waiting = new Map<number, (m: Message) => void>();
	let last = 0;
	const to = guarded(found.program, ["app-server", ...args], { cwd, env: { ...passedOn(env), PATH: found.path, ...more }, hear: (m) => {
		if (m["method"] !== undefined) { hear(m); return; }
		waiting.get(m["id"])?.(m);
		waiting.delete(m["id"]);
	} });
	/** Never answered when it ends before; who asks also waits for its end. */
	const call = (method: string, params: object): Promise<Message> => new Promise((done, failed) => {
		waiting.set(++last, (m) => { if (m["error"]) failed(new Error(text(m["error"].message))); else done(m["result"] ?? {}); });
		to.send({ id: last, method, params });
	});
	/** Whether there is anyone signed in. Who that is, it says too; that is not looked at. */
	const greet = async (): Promise<boolean> => {
		await call("initialize", { clientInfo: { name: "oohki", title: "Oohki", version: pkg.version }, capabilities: { experimentalApi: true } });
		to.send({ method: "initialized" });
		const { account, requiresOpenaiAuth } = await call("account/read", { refreshToken: false });
		return Boolean(account) || !requiresOpenaiAuth;
	};
	return { to, call, greet };
}

/** What each of its requests took. That is said again without anything new, and at the beginning for what was used before. */
export function counting(): (p: Message) => Omit<Used, "steps"> | undefined {
	const counted = new Map<string, number>(), n = (v: unknown): number => typeof v === "number" ? v : 0;
	return (p) => {
		const { total = {}, last: u = {} } = p["tokenUsage"] ?? {};
		if (counted.get(p["threadId"]) === n(total.totalTokens)) return undefined;
		counted.set(p["threadId"], n(total.totalTokens));
		return { read: n(u.inputTokens) - n(u.cachedInputTokens), kept: n(u.cachedInputTokens), written: n(u.outputTokens) };
	};
}

/** `program`: another one than the one that is found. */
export function codex({ env = process.env, program }: { readonly env?: NodeJS.ProcessEnv; readonly program?: string } = {}): Harness {
	const where = async () => program ? { program, path: env["PATH"] ?? "" } : find("codex", env);
	/** It was well at this time, and need not be asked again at once. */
	let well = 0;
	return {
		id: "codex", name: "Codex", byHand: (session) => `codex resume ${session}`,
		// It is told not to trust the folder, so nothing in there runs by itself.
		brings: [],
		trouble: async () => {
			if (Date.now() - well < 60_000) return undefined;
			const found = await where();
			if (!found) return MISSING;
			const { to, greet } = serve(found, env, { cwd: env["HOME"] ?? "/" }), late = setTimeout(() => to.end(), 15_000);
			// What else may be wrong with it turns out when it begins, and is said then.
			const there = await Promise.race([greet().catch(() => true), to.over.then(() => true)]);
			to.close();
			await to.over;
			clearTimeout(late);
			if (!there) return SIGNED_OUT;
			well = Date.now();
			return undefined;
		},
		start: (job, hear) => {
			const asks = new Map<string, { readonly id: unknown; readonly reply: Reply }>(), changes = new Map<string, readonly Message[]>(), count = counting();
			let line: ReturnType<typeof serve> | undefined, over = false, stopping = false, cutting = false, thread = job.session, turn: string | undefined, last: Message | undefined, says = "", refused = "", problem: Trouble | undefined, used: Used = { steps: 0, read: 0, kept: 0, written: 0 }, ended = (): void => {}, closing: NodeJS.Timeout | undefined;
			const gone = new Promise<void>((done) => { ended = done; });
			const say = (heard: Parameters<typeof hear>[0]): void => { if (!over && !cutting) hear(heard); };
			const finish = (end: Omit<End, "used">): void => { if (cutting) { ended(); return; } say({ type: "end", end: { ...end, used } }); over = true; ended(); };
			const interrupt = (): void => { if (turn) line?.call("turn/interrupt", { threadId: thread, turnId: turn }).catch(() => {}); else line?.to.end(); };

			const heard = (m: Message): void => {
				const p: Message = m["params"] ?? {}, item: Message = p["item"] ?? {}, ours = p["threadId"] === thread;
				if (m["id"] !== undefined) {
					const id = String(m["id"]), q = questionOf(id, String(m["method"]), p, changes.get(p["itemId"]) ?? [], job.folder);
					if (!q) line?.to.send({ id: m["id"], error: { code: -32601, message: "not supported" } });
					else if (!q.ask) line?.to.send({ id: m["id"], result: q.reply(false) });
					else { asks.set(id, { id: m["id"], reply: q.reply }); say({ type: "asks", ask: q.ask }); }
				}
				switch (m["method"]) {
					case "item/started":
						if (item["type"] === "fileChange") changes.set(item["id"], item["changes"] ?? []);
						{ const now = doing(item, job.folder); if (now) say({ type: "doing", doing: now }); }
						return;
					case "item/completed":
						changes.delete(item["id"]);
						if (ours && item["type"] === "agentMessage") says = text(item["text"]);
						return;
					case "serverRequest/resolved": if (asks.delete(String(p["requestId"]))) say({ type: "settled", id: String(p["requestId"]) }); return;
					case "thread/tokenUsage/updated": {
						const u = count(p);
						if (u && turn) used = { steps: used.steps + 1, read: used.read + u.read, kept: used.kept + u.kept, written: used.written + u.written };
						return;
					}
					// It may go on by itself.
					case "turn/started": if (ours) { clearTimeout(closing); turn = p["turn"]?.id; if (stopping) interrupt(); } return;
					case "turn/completed":
						if (!ours) return;
						last = p["turn"];
						clearTimeout(closing);
						closing = setTimeout(() => line?.to.close(), 500);
				}
			};
			const talk = async ({ call, greet, to }: ReturnType<typeof serve>): Promise<void> => {
				if (!await greet()) { problem = SIGNED_OUT; to.close(); return; }
				thread = text((await call(thread ? "thread/resume" : "thread/start", { ...(thread ? { threadId: thread } : {}), cwd: job.folder }))["thread"]?.id);
				if (stopping || cutting) { to.end(); return; }
				say({ type: "session", id: thread });
				await call("turn/start", { threadId: thread, input: [{ type: "text", text: `${job.task}${customs(job.folder)}${STAYS}`, text_elements: [] }] });
			};
			const begin = async (): Promise<void> => {
				const found = await where();
				if (stopping || cutting) { finish({ how: "stopped", says: "" }); return; }
				if (!found) { finish({ how: "failed", says: "", problem: MISSING }); return; }
				const own = temporary();
				line = serve(found, env, { args: allowed(job, own.folder), cwd: job.folder, more: { ...own.env, ...job.env }, hear: heard });
				const { to } = line as { readonly to: Guarded };
				if (to.pid !== undefined) say({ type: "process", id: to.pid });
				talk(line).catch((e: unknown) => { refused = e instanceof Error ? e.message : String(e); to.close(); });
				const { code, complained, why } = await to.over;
				own.gone();
				clearTimeout(closing);
				finish(endOf(last, { says, stopping, refused, problem, code, complained, why }));
			};
			say({ type: "doing", doing: { kind: "think", what: "" } });
			begin().catch((e: unknown) => finish({ how: "failed", says: "", problem: { code: "other", message: masked(e instanceof Error ? e.message : String(e)) } }));
			const run: Run = {
				answer: (id, yes) => {
					const asked = asks.get(id);
					if (!asked) return;
					asks.delete(id);
					line?.to.send({ id: asked.id, result: asked.reply(yes) });
				},
				stop: () => {
					if (stopping) return;
					stopping = true;
					interrupt();
					// It has this long to put things down in order.
					setTimeout(() => line?.to.end(), 5_000).unref();
				},
				cut: () => { cutting = true; line?.to.end(); return gone; },
			};
			return run;
		},
	};
}

export const toml = (values: Readonly<Record<string, string>>): string => `{${Object.entries(values).map(([k, v]) => `${JSON.stringify(k)}=${JSON.stringify(v)}`).join(",")}}`;

/** What it may do without asking, by whose ground it is on. Said for this run only, it goes before all settings, and none are
 *  written. That the folder is not trusted has to be said: otherwise it writes into the person's settings that it is, and what
 *  a repository brings for it runs. */
function allowed({ folder, ground, shut, fixed, open, env }: Job, temporary: string): string[] {
	const files = {
		":root": "read",
		...(ground === "theirs" ? {} : { ":tmpdir": "write", [folder]: "write", ...Object.fromEntries(open.map((p) => [p, "write"])) }),
		...(ground === "copy" ? { [path.join(folder, ".git")]: "read" } : {}),
		...Object.fromEntries(fixed.map((p) => [p, "read"])), ...Object.fromEntries(shut.map((p) => [p, "deny"])),
	};
	return [
		`permissions.oohki={filesystem=${toml(files)},network={enabled=false}}`, 'default_permissions="oohki"', 'approval_policy="on-request"', 'approvals_reviewer="user"',
		// So that a command can ask for the internet alone and stay in its sandbox for the rest.
		"features.exec_permission_approvals=true",
		`projects={${JSON.stringify(folder)}={trust_level="untrusted"}}`,
		// Its own rules for what a command is told may leave some of it out.
		// zsh puts what is written with << into /tmp, which is not open, unless it is told of another place.
		`shell_environment_policy.set=${toml({ TMPPREFIX: path.join(temporary, "zsh"), SSL_CERT_FILE: process.env["SSL_CERT_FILE"] ?? trusted().list, ...env })}`,
	].flatMap((s) => ["-c", s]);
}

/** Refused, it only hears that somebody said no. */
const STAYS = "\n\n(From Oohki: no command runs outside your sandbox. One that needs the internet or another folder can ask for just that.)";
/** In a folder it does not trust, it does not look at this by itself. */
const customs = (folder: string): string => fs.existsSync(path.join(folder, "AGENTS.md")) ? "\n\n(From Oohki: AGENTS.md in this folder says how they work here. Read it first.)" : "";

/** Without the shell around it, where that can be told for certain: one word, which may be put together of quoted pieces. */
const WRAPPED = /^\S*\/(?:zsh|bash|sh) -l?c ((?:'[^']*'|"(?:[^"\\$`]|\\["\\$`])*"|[\w.\/-])+)$/, PIECE = /'([^']*)'|"((?:[^"\\$`]|\\["\\$`])*)"/g;
export const bare = (command: string): string => WRAPPED.exec(command)?.[1]!.replace(PIECE, (_, plain?: string, quoted?: string) => plain ?? quoted!.replace(/\\(.)/g, "$1")) ?? command;

function doing(item: Message, folder: string): Doing | undefined {
	switch (item["type"]) {
		case "commandExecution": return { kind: "run", what: bare(text(item["command"])).split("\n")[0]!.slice(0, 200) };
		case "fileChange": return { kind: "change", what: (item["changes"] as Message[] ?? []).map((c) => from(folder, text(c["path"]))).join(", ") };
		case "webSearch": return { kind: "reach", what: text(item["query"]) };
		case "mcpToolCall": return { kind: "other", what: `${text(item["server"])} ${text(item["tool"])}` };
		case "imageView": return { kind: "read", what: from(folder, text(item["path"])) };
		case "collabAgentToolCall": case "subAgentActivity": return { kind: "help", what: "" };
		case "reasoning": case "agentMessage": case "plan": case "contextCompaction": return { kind: "think", what: "" };
		default: return undefined;
	}
}

/** One side of a change. Of a changed file it gives the places, of a new or a gone one all of it. */
export function side(changes: readonly Message[], sign: "+" | "-", folder: string): string | undefined {
	const parts = changes.flatMap((c) => {
		const kind = c["kind"]?.type, diff = text(c["diff"]), lines = kind === "update" ? diff.split("\n").filter((l) => l[0] === " " || l[0] === sign).map((l) => l.slice(1)).join("\n") : (kind === "add") === (sign === "+") ? diff : undefined;
		return lines === undefined ? [] : [changes.length > 1 ? `${from(folder, text(c["path"]))}\n${lines}` : lines];
	});
	return parts.length ? parts.join("\n\n") : undefined;
}

/** Without `ask`: answered without the person. Undefined: nothing that is known. */
export function questionOf(id: string, method: string, p: Message, changes: readonly Message[], folder: string): { readonly ask?: Ask; readonly reply: Reply } | undefined {
	const decision: Reply = (yes) => ({ decision: yes ? "accept" : "decline" });
	switch (method) {
		case "item/commandExecution/requestApproval": {
			const more = p["additionalPermissions"], host = p["networkApprovalContext"]?.host;
			if (host) return { ask: { id, kind: "reach", what: text(host) }, reply: decision };
			// Without a word of what more it needs, it would run outside its sandbox.
			if (!more) return { reply: decision };
			return { ask: { id, kind: "run", what: bare(text(p["command"] ?? p["reason"])), ...(more.network?.enabled ? { net: true } : {}), ...(more.fileSystem ? { input: JSON.stringify(more.fileSystem, null, 2) } : {}) }, reply: decision };
		}
		case "item/fileChange/requestApproval": {
			const before = side(changes, "-", folder), after = side(changes, "+", folder);
			return { ask: { id, kind: "change", what: changes.map((c) => from(folder, text(c["path"]))).join(", ") || text(p["grantRoot"] ?? p["reason"]), ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) }, reply: decision };
		}
		case "item/permissions/requestApproval": {
			const wants = Object.fromEntries(Object.entries(p["permissions"] ?? {}).filter(([, v]) => v !== null));
			return { ask: { id, kind: "other", what: "request_permissions", input: JSON.stringify(wants, null, 2) }, reply: (yes) => ({ permissions: yes ? wants : {}, scope: "turn" }) };
		}
		case "mcpServer/elicitation/request": {
			const reply: Reply = (yes) => ({ action: yes ? "accept" : "decline", content: yes ? {} : null, _meta: null });
			// A yes is an answer where nothing is to be filled in.
			return p["mode"] !== "url" && Object.keys(p["requestedSchema"]?.properties ?? {}).length === 0 ? { ask: { id, kind: "other", what: text(p["serverName"]), input: text(p["message"]) }, reply } : { reply };
		}
		case "item/tool/requestUserInput": return { reply: () => ({ answers: Object.fromEntries((p["questions"] as Message[] ?? []).map((q) => [q["id"], { answers: [NOBODY] }])) }) };
		default: return undefined;
	}
}

export function endOf(last: Message | undefined, { says, stopping, refused, problem, code, complained, why: ended }: { readonly why?: string | undefined; readonly says: string; readonly stopping: boolean; readonly refused: string; readonly problem: Trouble | undefined; readonly code: number | null; readonly complained: string }): Omit<End, "used"> {
	if (last?.["status"] === "completed") return { how: "done", says };
	if (stopping) return { how: "stopped", says: "" };
	if (ended) return { how: "failed", says: "", problem: { code: "ended", message: ended } };
	if (/no rollout found|thread not found/i.test(refused)) return { how: "lost", says: "" };
	const why = last?.["error"]?.codexErrorInfo;
	if (problem || why === "unauthorized") return { how: "failed", says: "", problem: problem ?? SIGNED_OUT };
	// Its own sentence where it has one. What else it prints may be of its insides.
	const sentence = text(last?.["error"]?.message) || refused || /^Error: (.{5,300})$/m.exec(complained)?.[1], said = sentence ? ` It said: ${masked(sentence)}` : "";
	if (!last && !refused) return { how: "failed", says: "", problem: { code: "ended", message: `Codex ended before it was done (${code ?? "it could not be started"}).${said}` } };
	return { how: "failed", says: "", problem: { code: /^(usageLimit|rateLimit|sessionBudget)Exceeded$/.test(text(why)) ? "limit" : "other", message: `Codex could not finish.${said}` } };
}
