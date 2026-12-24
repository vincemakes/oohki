// Stands in for Codex: speaks as the app-server of version 0.169.0 was seen to speak, and does what its task says, step by step.
// A step is {write, content} | {edit, diff} | {run, loose?, net?} | {tool} | {asks} | {wait: file} | {ends: code} | {hang: true} | {fails, code}; {says} is its last word.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2), home = process.env["HOME"]!, at = (name: string): string => path.join(home, name), set = args.flatMap((a, i) => args[i - 1] === "-c" ? [a] : []);
const send = (message: object): void => { fs.writeSync(1, `${JSON.stringify(message)}\n`); };
fs.appendFileSync(at("calls.jsonl"), `${JSON.stringify({ args, cwd: process.cwd(), env: process.env, pid: process.pid })}\n`);
if (args[0] !== "app-server") process.exit(2);
if (fs.existsSync(at("broken"))) { console.error("Error: error loading config: unknown variant `x`\n   at config.rs:1:1"); process.exit(1); }

/** What the profile says of a path: the closest entry counts. */
const profile = [...(set.find((s) => s.startsWith("permissions."))?.matchAll(/"((?:[^"\\]|\\.)*)"="(read|write|deny)"/g) ?? [])].map((m) => [JSON.parse(`"${m[1]}"`) as string, m[2]!] as const);
const access = (p: string): string => profile.filter(([dir]) => dir === ":root" || p === dir || p.startsWith(dir + path.sep)).sort((a, b) => (b[0] === ":root" ? 0 : b[0].length) - (a[0] === ":root" ? 0 : a[0].length))[0]?.[1] ?? "read";

const answers = new Map<number, (result: any) => void>(), used = { steps: 0 }; let asked = 0, rest = "", thread = "", turn = "", stopped = (): void => {}; const stop = new Promise<"stop">((r) => { stopped = () => r("stop"); });
const over = (status: string, error: object | null = null): void => { send({ method: "turn/completed", params: { threadId: thread, turn: { id: turn, items: [], itemsView: "summary", status, error } } }); };
const usage = (n: number): void => { const u = (n: number) => ({ totalTokens: 3160 * n, inputTokens: 3120 * n, cachedInputTokens: 3000 * n, cacheWriteInputTokens: 0, outputTokens: 40 * n, reasoningOutputTokens: 0 }); send({ method: "thread/tokenUsage/updated", params: { threadId: thread, turnId: turn, tokenUsage: { total: u(n), last: u(1), modelContextWindow: 1 } } }); };
process.stdin.setEncoding("utf8").on("data", (s: string) => { const lines = (rest + s).split("\n"); rest = lines.pop()!; for (const l of lines) heard(JSON.parse(l)); }).on("end", () => process.exit(0));

function heard(m: any): void {
	const reply = (result: object): void => send({ id: m.id, result }), refuse = (message: string): void => send({ id: m.id, error: { code: -32600, message } });
	if (m.method === undefined) { send({ method: "serverRequest/resolved", params: { threadId: thread, requestId: m.id } }); answers.get(m.id)?.(m.result ?? { refused: m.error }); return; }
	if (m.method === "initialize") reply({ userAgent: "oohki/0.169.0", codexHome: at(".codex") });
	if (m.method === "account/read") { fs.appendFileSync(at("asked"), "x"); reply(fs.existsSync(at("signed-out")) ? { account: null, userId: null, requiresOpenaiAuth: true } : { account: { type: "chatgpt", email: "person@example.com", planType: "plus" }, userId: "u", requiresOpenaiAuth: true }); }
	if (m.method === "thread/start" || m.method === "thread/resume") {
		if (m.method === "thread/resume" && !fs.existsSync(at(`session-${m.params.threadId}.json`))) return refuse(`no rollout found for thread id ${m.params.threadId}`);
		thread = m.params.threadId ?? randomUUID();
		// The real one writes this into the person's own settings, unless something was said about the folder.
		if (!set.some((s) => s.startsWith("projects=") && s.includes(JSON.stringify(m.params.cwd)))) { fs.mkdirSync(at(".codex"), { recursive: true }); fs.appendFileSync(at(".codex/config.toml"), `[projects.${JSON.stringify(m.params.cwd)}]\ntrust_level = "trusted"\n`); }
		reply({ thread: { id: thread } }); if (m.method === "thread/resume") { used.steps = 5; usage(5); }
	}
	if (m.method === "turn/start") { turn = randomUUID(); reply({ turn: { id: turn } }); send({ method: "turn/started", params: { threadId: thread, turn: { id: turn } } }); void work(m.params.input[0].text); }
	if (m.method === "turn/interrupt") { reply({}); stopped(); }
}
/** Undefined: it was stopped meanwhile. */
const ask = async (method: string, params: object): Promise<any> => { const id = asked++, answer = new Promise((r) => { answers.set(id, r); }); send({ id, method, params: { threadId: thread, turnId: turn, ...params } }); return Promise.race([answer, stop.then(() => { send({ method: "serverRequest/resolved", params: { threadId: thread, requestId: id } }); return undefined; })]); };
const item = (when: string, item: object): void => send({ method: `item/${when}`, params: { threadId: thread, turnId: turn, item } });

async function work(task: string): Promise<void> {
	fs.writeFileSync(at("task"), task); const file = at(`session-${thread}.json`), before = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as { steps: object[]; done: number } : { steps: [], done: 0 }, given = /^do: (.*)$/m.exec(task)?.[1];
	const all = (given ? JSON.parse(given) : before.steps) as Record<string, any>[]; let done = given ? 0 : before.done, last = "Done."; const keep = (): void => fs.writeFileSync(file, JSON.stringify({ steps: all, done })); keep();
	// A helper of its own has its own thread, and its end is not the end.
	send({ method: "turn/completed", params: { threadId: "helper", turn: { id: "h", status: "completed", error: null } } });
	for (const s of all.slice(done)) {
		const id = `call_${done}`;
		if (s["write"] || s["edit"]) {
			const to = path.resolve(s["write"] ?? s["edit"]), change = { type: "fileChange", id, changes: [{ path: to, kind: s["write"] ? { type: "add" } : { type: "update", move_path: null }, diff: s["diff"] ?? s["content"] ?? "x" }], status: "inProgress" }; item("started", change);
			const may = access(to) === "write" || await ask("item/fileChange/requestApproval", { itemId: id, reason: null }).then((a) => a?.decision === "accept"); if (may && access(to) !== "deny") { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.appendFileSync(to, s["content"] ?? "x"); } item("completed", { ...change, status: may ? "completed" : "declined" });
		}
		if (s["run"]) {
			// As Codex does it: in double quotes when there are single ones in it.
			const command = `/bin/zsh -lc ${s["run"].includes("'") ? `"${s["run"].replace(/["\\$`]/g, "\\$&")}"` : `'${s["run"]}'`}`; item("started", { type: "commandExecution", id, command, commandActions: [{ type: "unknown", command: s["run"] }] });
			const may = !s["loose"] && !s["net"] || await ask("item/commandExecution/requestApproval", { kind: "command", itemId: id, command, ...(s["net"] ? { additionalPermissions: { network: { enabled: true }, fileSystem: null } } : {}) }).then((a) => a?.decision === "accept"); if (may) fs.appendFileSync(at("ran"), `${s["run"]}\n`);
		}
		if (s["tool"]) fs.appendFileSync(at("tool"), `${JSON.stringify(await ask("mcpServer/elicitation/request", { serverName: s["tool"], mode: "form", message: "Allow it to send?", requestedSchema: { type: "object", properties: s["form"] ?? {} } }))}\n`);
		if (s["asks"]) fs.appendFileSync(at("tool"), `${JSON.stringify(await ask(s["asks"], { questions: [{ id: "q1", question: "Which?" }] }))}\n`);
		if (s["wait"]) while (!fs.existsSync(s["wait"])) if (await Promise.race([stop, new Promise((r) => setTimeout(r, 15))]) === "stop") break;
		if (s["ends"]) { console.error("thread 'main' panicked at core/src/x.rs:1:1 sk-secret-0001"); process.exit(s["ends"]); }
		if (s["hang"]) { process.on("SIGTERM", () => {}); process.stdin.removeAllListeners("end"); setInterval(() => fs.appendFileSync(at("beat"), "x"), 20); return; }
		if (s["fails"]) { over("failed", { message: s["fails"], codexErrorInfo: s["code"] ?? "other", additionalDetails: null }); return; }
		if (await Promise.race([stop, new Promise((r) => setTimeout(r, 0))]) === "stop") { over("interrupted"); return; }
		if (s["says"]) last = s["says"];
		done++; keep();
	}
	usage(++used.steps); usage(used.steps); item("completed", { type: "agentMessage", id: "m", text: last }); over("completed");
}
