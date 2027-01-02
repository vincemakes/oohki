// Stands in for Codex as a Bot's model: speaks as the app-server of version 0.169.0 was seen to speak with a stand-in for the model, and does
// what a line tells it to, `do: [step, …]`, or says what it heard. A step is {text} | {write, content} | {edit: [path, …]} | {run, loose?, net?, changes?,
// reads?, host?, takes?, goes?} | {ours, input} | {search} | {fetch} | {looks} | {server} | {atOnce: [step, …]} | {limit: words, resets?}, once, | {fails, code} | {dies: code}; {says, slowly?} is
// its last word. `loose`: it wants to leave the sandbox. `net`, `changes`, `reads`: what it asks for besides. `goes`: it does not wait for its end. `lives`: broken off, it goes on.
// A word said to it meanwhile is read when what is under way is done, and forgotten when it is stopped. `deaf`: after this step none is read, as if it had just ended.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

type Step = Record<string, any>;
const args = process.argv.slice(2), home = process.env["HOME"]!, at = (name: string): string => path.join(home, name);
const send = (message: object): void => { fs.writeSync(1, `${JSON.stringify(message)}\n`); }, note = (name: string, what: unknown): void => fs.appendFileSync(at(name), `${JSON.stringify(what)}\n`);
note("calls.jsonl", { args, cwd: process.cwd(), env: process.env, pid: process.pid });

const answers = new Map<number, (result: any) => void>(), words: { id: string | null; text: string }[] = [];
let asked = 0, rest = "", thread = "", turn = "", deaf = false, shelf: string | undefined, stop = (): void => {}, stopped: Promise<never>;
const skillsIn = (dir: string): object[] => fs.existsSync(dir) ? fs.readdirSync(dir).map((name) => ({ name, path: path.join(dir, name, "SKILL.md"), enabled: true })) : [];
process.stdin.setEncoding("utf8").on("data", (s: string) => { const lines = (rest + s).split("\n"); rest = lines.pop()!; for (const l of lines) heard(JSON.parse(l)); }).on("end", () => process.exit(0));

const textOf = (input: Step[]): string => { if (input.some((i) => i["type"] === "image")) note("seen", input); return input.map((i) => i["text"] ?? "").join(""); };
function heard({ id, method, params: p = {}, result }: any): void {
	const reply = (result: object): void => send({ id, result }), refuse = (message: string): void => send({ id, error: { code: -32600, message } });
	switch (method) {
		case undefined: send({ method: "serverRequest/resolved", params: { threadId: thread, requestId: id } }); note("answers", result); answers.get(id)?.(result); return;
		case "initialize": return reply({ userAgent: "oohki/0.169.0", codexHome: at(".codex") });
		case "account/read": return reply(fs.existsSync(at("signed-out")) ? { account: null, requiresOpenaiAuth: true } : { account: { type: "chatgpt", email: "person@example.com", planType: "plus" }, requiresOpenaiAuth: true });
		case "config/read": return reply({ config: { model: "gpt-6.1-terra", model_reasoning_effort: "low", mcp_servers: { mail: { command: "mail" } } }, origins: {} });
		case "skills/extraRoots/set": shelf = p.extraRoots[0]; return reply({});
		case "skills/list": return reply({ data: [{ cwd: p.cwds[0], errors: [], skills: [...skillsIn(at(".codex/skills")), ...(shelf ? skillsIn(shelf) : [])] }] });
		case "model/list": {
			const one = (model: string, displayName: string, more: object = {}) => ({ id: model, model, displayName, hidden: false, isDefault: false, defaultReasoningEffort: "medium", supportedReasoningEfforts: ["low", "medium", "high"].map((reasoningEffort) => ({ reasoningEffort, description: "x" })), ...more });
			return reply({ data: [one("gpt-6.1-sol", "GPT-6.1-Sol", { isDefault: true }), one("gpt-6.1-terra", "GPT-6.1-Terra"), one("inner", "Inner", { hidden: true })], nextCursor: null });
		}
		case "thread/start": case "thread/resume": {
			const file = (t: string): string => at(`session-${t}`);
			if (method === "thread/resume" && !fs.existsSync(file(p.threadId))) return refuse(`no rollout found for thread id ${p.threadId}`);
			thread = p.threadId ?? randomUUID(); fs.appendFileSync(file(thread), ""); note("threads", { method, ...p, shelf: shelf ? skillsIn(shelf) : [] });
			return reply({ thread: { id: thread } });
		}
		case "turn/start": turn = randomUUID(); note("turns", { ...p, input: undefined }); reply({ turn: { id: turn } }); send({ method: "turn/started", params: { threadId: thread, turn: { id: turn } } }); note("came", textOf(p.input)); void work({ id: p.clientUserMessageId ?? null, text: textOf(p.input) }); return;
		case "turn/steer": if (!turn || p.expectedTurnId !== turn) return refuse("no active turn to steer"); words.push({ id: p.clientUserMessageId ?? null, text: textOf(p.input) }); note("came", textOf(p.input)); return reply({ turnId: turn });
		case "turn/settings/update": note("turns", p); return reply({ status: "applied" });
		case "turn/interrupt": reply({}); words.length = 0; stop(); return;
		default: return refuse(`unknown method ${method}`);
	}
}
const ask = async (method: string, params: object): Promise<any> => { const id = asked++, answer = new Promise((r) => { answers.set(id, r); }); send({ id, method, params: { threadId: thread, turnId: turn, ...params } }); return Promise.race([answer, stopped]); };
const item = (when: "started" | "completed", item: object): void => send({ method: `item/${when}`, params: { threadId: thread, turnId: turn, item } });
const until = async (f: string): Promise<void> => { while (!fs.existsSync(f)) await Promise.race([stopped, new Promise((r) => setTimeout(r, 10))]); };
const speak = (text: string): void => { const id = randomUUID(); item("started", { type: "agentMessage", id, text: "" }); for (const delta of text.match(/[^]{1,7}/g) ?? []) send({ method: "item/agentMessage/delta", params: { threadId: thread, turnId: turn, itemId: id, delta } }); item("completed", { type: "agentMessage", id, text }); };
const isMine = (p: string): boolean => p.startsWith(process.cwd() + path.sep);

async function does(s: Step): Promise<void> {
	const id = `call_${randomUUID()}`;
	if (s["run"]) {
		const command = `/bin/zsh -c '${s["run"]}'`, it = { type: "commandExecution", id, command, status: "inProgress", commandActions: [] }; item("started", it);
		const files = [...(s["reads"] ?? []).map((p: string) => ["read", p]), ...(s["changes"] ?? []).map((p: string) => ["write", p])].map(([access, p]) => ({ access, path: { type: "path", path: p } })), more = s["net"] || files.length ? { network: s["net"] ? { enabled: true } : null, fileSystem: files.length ? { read: null, write: null, entries: files } : null } : undefined;
		const a = more || s["loose"] ? await ask("item/commandExecution/requestApproval", { itemId: id, command, reason: s["why"] ?? null, ...(more ? { additionalPermissions: more } : {}) }) : s["host"] ? await ask("item/commandExecution/requestApproval", { itemId: id, networkApprovalContext: { host: s["host"], protocol: "https" } }) : undefined;
		if (a && a.decision !== "accept") { item("completed", { ...it, status: "declined", exitCode: null, aggregatedOutput: null }); return; }
		note("ran", s["run"]); if (s["goes"]) { await new Promise((r) => setTimeout(r, s["goes"])); return; }
		if (s["takes"]) try { await until(s["takes"]); } catch (e) { if (s["lives"]) { const look = setInterval(() => { if (!fs.existsSync(s["takes"])) return; clearInterval(look); item("completed", { ...it, status: "completed", exitCode: 0, aggregatedOutput: "ok\n" }); }, 10); } throw e; }
		item("completed", { ...it, status: "completed", exitCode: s["code"] ?? 0, aggregatedOutput: "ok\n" });
	} else if (s["write"] || s["edit"]) {
		const all = ([s["edit"] ?? s["write"]].flat() as string[]).map((p) => path.resolve(p)), it = { type: "fileChange", id, status: "inProgress", changes: all.map((p) => s["write"] ? { path: p, kind: { type: "add" }, diff: s["content"] ?? "x" } : { path: p, kind: { type: "update", move_path: null }, diff: "@@ -1 +1 @@\n-old\n+new\n" }) }; item("started", it);
		const may = all.every(isMine) || (await ask("item/fileChange/requestApproval", { itemId: id, reason: null })).decision === "accept"; if (may) for (const p of all) fs.writeFileSync(p, s["content"] ?? "new\n"); item("completed", { ...it, status: may ? "completed" : "declined" });
	} else if (s["ours"]) {
		const it = { type: "dynamicToolCall", id, namespace: "oohki", tool: s["ours"], arguments: s["input"] ?? {} }; item("started", { ...it, status: "inProgress" });
		const r = await ask("item/tool/call", { callId: id, namespace: "oohki", tool: s["ours"], arguments: s["input"] ?? {} }); item("completed", { ...it, status: "completed", ...r });
	} else if (s["search"] || s["fetch"]) { item("started", { type: "webSearch", id, query: "", action: null }); item("completed", { type: "webSearch", id, query: s["search"] ?? "", action: s["search"] ? { type: "search", query: s["search"] } : { type: "openPage", url: s["fetch"] } }); }
	else if (s["looks"]) { const it = { type: "imageView", id, path: s["looks"] }; item("started", it); item("completed", it); }
	else if (s["server"]) note("answers", await ask("mcpServer/elicitation/request", { serverName: s["server"], mode: "form", message: "Send it?", requestedSchema: { type: "object", properties: {} } }));
}

// What was said before is not to be done again; what was cut off is, but not when it is told that what is done is done.
const stepsIn = (text: string): Step[] => text.includes("show as done is done.") ? [] : [...text.replace(/^\(From Oohki: [^]*?\n\)\n\n/, "").matchAll(/^do: (\[.*\])"?$/gm)].flatMap((m) => JSON.parse(m[1]!) as Step[]);
const reads = ({ id, text }: { id: string | null; text: string }, amid: boolean): void => { const it = { type: "userMessage", id: randomUUID(), clientId: id, content: [] }; item("started", it); item("completed", it); note("heard", { id: thread, line: text, ...(amid ? { amid } : {}) }); };
const over = (status: string, error: object | null = null): void => { const id = turn; turn = ""; deaf = false; words.length = 0; send({ method: "turn/completed", params: { threadId: thread, turn: { id, items: [], status, error } } }); };
let steps = 0; const usage = (): void => { const u = (n: number) => ({ totalTokens: 350 * n, inputTokens: 310 * n, cachedInputTokens: 300 * n, outputTokens: 4 * n, reasoningOutputTokens: 0 }); send({ method: "thread/tokenUsage/updated", params: { threadId: thread, turnId: turn, tokenUsage: { total: u(++steps), last: u(1) } } }); };
async function work(first: { id: string | null; text: string }): Promise<void> {
	stopped = new Promise((_, no) => { stop = () => no(new Error("stopped")); }); stopped.catch(() => {}); reads(first, false); let last = `I heard: ${first.text.slice(0, 1_500)}`, slow = 0; const todo = stepsIn(first.text);
	// Somebody else's turn on the same pipe is not this one's.
	send({ method: "turn/completed", params: { threadId: "other", turn: { id: "o", status: "completed", error: null } } });
	const meanwhile = (): boolean => { if (deaf) return false; const all = words.splice(0), ours = (w: { text: string }): boolean => w.text.startsWith("(From Oohki, not"); for (const w of all) { reads(w, true); if (!ours(w) && !all.some((o) => ours(o) && o.text.includes(JSON.stringify(w.text)))) { const own = stepsIn(w.text); todo.unshift(...(own.length ? own : [{ text: `Yes: ${w.text.split("\n")[0]}` }])); } } return all.length > 0; };
	try {
		for (let s = todo.shift(); s || meanwhile(); s = todo.shift()) {
			if (!s) continue;
			if (s["text"]) speak(s["text"]);
			else if (s["says"]) { last = s["says"]; slow = s["slowly"] ?? 0; }
			else if (s["limit"] && fs.existsSync(at("limited"))) continue;
			else if (s["limit"]) { fs.writeFileSync(at("limited"), ""); if (s["resets"]) send({ method: "account/rateLimits/updated", params: { rateLimits: { primary: { usedPercent: 100, resetsAt: s["resets"] }, secondary: { usedPercent: 40, resetsAt: s["resets"] + 9_999 } } } }); over("failed", { message: s["limit"], codexErrorInfo: "usageLimitExceeded" }); return; }
			else if (s["fails"]) { over("failed", { message: s["fails"], codexErrorInfo: s["code"] ?? "other" }); return; }
			else if (s["dies"]) process.exit(s["dies"]);
			else { await Promise.all(((s["atOnce"] ?? [s]) as Step[]).map(does)); usage(); if (s["deaf"]) deaf = true; else meanwhile(); }
		}
		speak(last); usage(); await new Promise((r) => setTimeout(r, slow)); over("completed");
	} catch { over("interrupted"); }
}
