// Stands in for Claude Code as a Bot's model: speaks as version 2.1.303 was seen to speak with its output streamed and a server
// of tools on the same pipe. It does what a line tells it to, `do: [step, …]`, or says what it heard. A step is {text} | {read} |
// {write, content} | {skill} | {run, loose?, odd?, ruled?, net?, takes?, stays?} | {ours, input} | {search} | {fetch} | {tool} | {helper: [step, …]} |
// {atOnce: [step, …]} | {wait: file} | {limit: words, resets?}, once, | {dies: code}; {says, slowly?} is its last word. {site, at} is to fetch too: an
// address in two parts is one that the person did not write. `odd`: a command that it cannot read, so it asks; `ruled`: a rule says ask.
// A command that `takes` a file and a helper can go on without it: when it is told to, or after `most` milliseconds. What comes of them then it
// is told with the next step, or by itself: so did 2.1.358. `later`: it wants that from the start.
// `stays`: from then on it does not end when it is told to.
// `loose`: a command that it wants to run outside its sandbox. Told not to in its settings, it runs it inside like any other.
// Said to it meanwhile, a line is read when the calls under way are done, or, if it ended before that or was stopped, as the next thing: so
// did 2.1.204 and 2.1.358, with a stand-in for the model. `deaf`: after this step it is not read, as if it had come a moment later. It does what that says, or says yes to it, and goes on.
import fs from "node:fs";
import path from "node:path";

type Step = Record<string, any>;
const address = (s: Step): string | undefined => s["site"] ? `https://${s["site"]}${s["at"]}` : s["fetch"];
const args = process.argv.slice(2), home = process.env["HOME"]!, at = (name: string): string => path.join(home, name), has = (flag: string): string | undefined => { const i = args.indexOf(flag); return i < 0 ? undefined : args[i + 1]; };
const send = (message: object): void => { fs.writeSync(1, `${JSON.stringify(message)}\n`); }, note = (name: string, what: unknown): void => fs.appendFileSync(at(name), `${JSON.stringify(what)}\n`);
if (args[0] === "auth") { console.log(JSON.stringify({ loggedIn: !fs.existsSync(at("signed-out")) })); process.exit(0); }
// Without a conversation it is only asked what it offers.
if (!has("--session-id") && !has("--resume")) {
	const hard = { supportsEffort: true, supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] }, one = (value: string, resolvedModel: string, displayName: string, more: object = hard) => ({ value, resolvedModel, displayName, description: "x", ...more });
	const models = fs.existsSync(at("models.json")) ? JSON.parse(fs.readFileSync(at("models.json"), "utf8")) : [one("default", "claude-opus-5-5", "Default (recommended)"), one("opus", "claude-opus-5-5", "Opus 5.5"), one("sonnet", "claude-sonnet-5-5", "Sonnet 5.5"), one("fable", "claude-fable-5-1", "Fable 5.1"), one("claude-haiku-4-5", "claude-haiku-4-5", "Haiku 4.5", {})];
	process.stdin.setEncoding("utf8").on("end", () => process.exit(0)).on("data", (s: string) => { const m = JSON.parse(s); note("asked", m.request); send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: { models } } }); });
	await new Promise(() => {});
}
note("calls.jsonl", { args, cwd: process.cwd(), env: process.env, pid: process.pid, role: fs.readFileSync(has("--append-system-prompt-file")!, "utf8") }); note("settings.jsonl", JSON.parse(has("--settings")!));

const id = has("--resume") ?? has("--session-id")!, file = at(`session-${id}`);
const result = (more: object): void => send({ type: "result", subtype: "success", is_error: false, num_turns: 1, session_id: id, usage: { input_tokens: 10, cache_read_input_tokens: 300, cache_creation_input_tokens: 2, output_tokens: 4 }, ...more });
// What it keeps may be there and hold no conversation: then it is neither found nor free.
if (has("--resume") && (!fs.existsSync(file) || fs.readFileSync(file, "utf8") === "broken")) { const m = `No conversation found with session ID: ${id}`; console.error(m); result({ subtype: "error_during_execution", is_error: true, errors: [m] }); process.exit(1); }
if (has("--session-id") && fs.existsSync(file)) { console.error(`Error: Session ID ${id} is already in use.`); process.exit(1); }

const answers = new Map<string, (answer: any) => void>(); let count = 0, rest = "", stop = (): void => {}, came = (): void => {}; const words: { uuid: string; text: string }[] = [];
const stopped = new Promise<never>((_, no) => { stop = () => no(new Error("stopped")); }); stopped.catch(() => {});
process.stdin.setEncoding("utf8").on("end", () => process.exit(0)).on("data", (s: string) => {
	const lines = (rest + s).split("\n"); rest = lines.pop()!;
	for (const m of lines.map((l) => JSON.parse(l))) {
		if (m.type === "user") { const c = m.message.content; words.push({ uuid: m.uuid ?? "the first", text: typeof c === "string" ? c : c.map((b: Step) => b["text"] ?? "").join("") }); if (typeof c !== "string") note("seen", c); note("came", m.message.content); came(); }
		if (m.type === "control_response") answers.get(m.response.request_id)?.(m.response.response);
		if (m.request?.subtype === "background_tasks" || m.request?.subtype === "stop_task") {
			note("orders", m.request); const one = m.request.tool_use_id ? under.get(m.request.tool_use_id) : [...under.values()].find((u) => u.id === m.request.task_id); (m.request.tool_use_id ? one?.leave : one?.kill)?.();
			send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: m.request.tool_use_id ? { backgrounded: !!one } : {} } });
		} else if (m.request?.subtype === "cancel_async_message") { const at = words.findIndex((w) => w.uuid === m.request.message_uuid); if (at >= 0) words.splice(at, 1); note("taken back", at >= 0); }
		else if (m.type === "control_request") { send({ type: "control_response", response: { subtype: "success", request_id: m.request_id } }); if (m.request.subtype === "interrupt") stop(); else note("settings.jsonl", m.request.settings); }
	}
});
const asks = (request: object): Promise<any> => { const request_id = `r-${process.pid}-${++count}`, answer = new Promise((r) => { answers.set(request_id, r); }); send({ type: "control_request", request_id, request }); return Promise.race([answer, stopped]); };
const rpc = async (method: string, params: object): Promise<any> => (await asks({ subtype: "mcp_message", server_name: "oohki", message: { jsonrpc: "2.0", id: ++count, method, params } })).mcp_response.result;

const under = new Map<string, { id: string; leave: () => void; kill: () => void }>(), news: string[] = [];
async function goes(tool: string, what: string, task_type: string, work: Promise<string>, limit?: number): Promise<string> {
	const id = `t${++count}`, file = at(`${id}.output`), tell = (subtype: string, more: object): void => send({ type: "system", subtype, task_id: id, ...more }); let leave = (): void => {}, kill = (): void => {}, late = false;
	const left = new Promise<undefined>((r) => { leave = () => r(undefined); }), over = Promise.race([work.then((text) => ({ status: "completed", text })), new Promise<{ status: string; text: string }>((r) => { kill = () => r({ status: "stopped", text: "" }); })]); over.catch(() => {});
	under.set(tool, { id, leave, kill }); tell("task_started", { tool_use_id: tool, description: what, is_backgrounded: false, task_type }); if (limit) setTimeout(() => { late = true; leave(); }, limit);
	const first = await Promise.race([over, left]); if (first) { under.delete(tool); tell("task_notification", { tool_use_id: tool, status: "completed", output_file: "", summary: what }); return first.text; }
	tell("task_updated", { patch: { is_backgrounded: true } }); void over.then(({ status, text }) => { under.delete(tool); fs.writeFileSync(file, text); tell("task_updated", { patch: { status } }); tell("task_notification", { tool_use_id: tool, status, output_file: file, summary: what }); news.push(`${what} ${status}`); came(); }, () => {});
	return late ? `so far\nCommand did not complete within its ${limit}ms timeout and was moved to the background (ID: ${id}).` : `Command was manually backgrounded by user with ID: ${id}.`;
}
const ruled = (rule: string): boolean => JSON.parse(has("--settings")!).permissions?.ask?.includes(rule) === true;
const leaves = (s: Step): boolean => s["loose"] === true && JSON.parse(has("--settings")!).sandbox?.allowUnsandboxedCommands !== false;
const within = (p: string): boolean => p.startsWith(process.cwd() + path.sep), said: { text: string; failed: boolean }[] = [];
const shape = (s: Step): [string, object] => s["read"] ? ["Read", { file_path: s["read"] }] : s["write"] ? ["Write", { file_path: path.resolve(s["write"]), content: s["content"] ?? "x" }] : s["run"] ? ["Bash", { command: s["run"], description: "x", ...(s["most"] ? { timeout: s["most"] } : {}), ...(s["later"] ? { run_in_background: true } : {}), ...(s["loose"] ? { dangerouslyDisableSandbox: true } : {}) }]
	: s["ours"] ? [`mcp__oohki__${s["ours"]}`, s["input"] ?? {}] : s["skill"] ? ["Skill", { skill: `oohki:${s["skill"]}` }] : s["search"] ? ["WebSearch", { query: s["search"] }] : address(s) ? ["WebFetch", { url: address(s), prompt: "What is it?" }] : s["helper"] ? ["Agent", { description: "help", prompt: "do it" }] : [s["tool"], s["input"] ?? {}];
const use = (s: Step, parent: string | null): string => { const [name, input] = shape(s), tool = `toolu_${process.pid}_${++count}`; send({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: tool, name, input }] }, parent_tool_use_id: parent, session_id: id }); return tool; };
const may = async (tool_name: string, input: object, tool_use_id: string, why = "other"): Promise<string | undefined> => { const a = await asks({ subtype: "can_use_tool", tool_name, input, tool_use_id, decision_reason_type: why }); note("answers", [tool_name, a.behavior]); return a.behavior === "allow" ? undefined : a.message; };
async function does(s: Step, tool: string, parent: string | null): Promise<void> {
	const [name, input] = shape(s); let text = "ok", failed = false;
	const no = name === "Read" ? !within(s["read"]) : name === "Write" ? !within((input as Step)["file_path"]) : name === "Bash" ? leaves(s) || s["odd"] === true || s["ruled"] === true : name === "WebFetch" ? !address(s)!.startsWith("https://docs.python.org/") : name === "WebSearch" || s["asks"] === true;
	const front = s["later"] && ruled("Bash(run_in_background:true)") || s["helper"] && ruled("Agent") ? await asks({ subtype: "can_use_tool", tool_name: name, input, tool_use_id: tool, decision_reason_type: "rule", decision_reason_rule_source: "flagSettings" }) : undefined; if (front) note("front", front.behavior === "allow" ? front.updatedInput.run_in_background : front.message);
	const refused = front?.behavior === "deny" ? front.message : no ? await may(name, input, tool, s["ruled"] ? "rule" : s["odd"] ? "subcommandResults" : undefined) : undefined;
	if (refused !== undefined) { text = refused; failed = true; }
	else if (s["read"]) text = fs.readFileSync(s["read"], "utf8");
	else if (s["write"]) fs.appendFileSync((input as Step)["file_path"], (input as Step)["content"]);
	else if (s["run"]) { note(leaves(s) ? "outside" : "ran", s["run"]); if (s["net"]) text = await may("SandboxNetworkAccess", { host: s["net"] }, `other-${++count}`) === undefined ? "reached" : "blocked"; if (s["stays"]) { stop = () => {}; process.on("SIGTERM", () => {}); process.stdin.removeAllListeners("end"); setInterval(() => {}, 1_000); } if (s["takes"]) text = await goes(tool, s["run"], "local_bash", until(s["takes"]).then(() => "ok"), s["most"]); }
	else if (s["skill"]) { const f = path.join(has("--plugin-dir") ?? "/none", "skills", s["skill"], "SKILL.md"); failed = !fs.existsSync(f); text = failed ? `Unknown skill: oohki:${s["skill"]}` : `Launching skill: oohki:${s["skill"]}`; if (!failed) note("skills", { text: fs.readFileSync(f, "utf8"), plugin: JSON.parse(fs.readFileSync(path.join(has("--plugin-dir")!, ".claude-plugin/plugin.json"), "utf8")).name }); }
	else if (address(s)) note("fetched", address(s));
	else if (s["ours"]) { const r = await rpc("tools/call", { name: s["ours"], arguments: input, _meta: { "claudecode/toolUseId": tool } }); text = r.content[0].text; failed = r.isError; }
	else if (s["helper"]) text = await goes(tool, "help", "local_agent", (async () => { for (const x of s["helper"] as Step[]) {
		// Its helper's call of a tool of ours was heard of before the helper's own message.
		const inner = x["ours"] ? `toolu_${process.pid}_${++count}` : use(x, tool);
		if (!x["ours"]) { await does(x, inner, tool); continue; }
		const answer = rpc("tools/call", { name: x["ours"], arguments: x["input"], _meta: { "claudecode/toolUseId": inner } }); send({ type: "assistant", message: { content: [{ type: "tool_use", id: inner, name: `mcp__oohki__${x["ours"]}`, input: x["input"] }] }, parent_tool_use_id: tool }); said.push({ text: (await answer).content[0].text, failed: false });
	} return "ok"; })());
	send({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: tool, content: `${text}<system-reminder>not for the person</system-reminder>`, is_error: failed }] }, parent_tool_use_id: parent }); said.push({ text, failed });
}
const until = async (f: string): Promise<void> => { while (!fs.existsSync(f)) await Promise.race([stopped, new Promise((r) => setTimeout(r, 10))]); };
const speak = (text: string): void => { const e = (event: object): void => send({ type: "stream_event", event, parent_tool_use_id: null, session_id: id }); e({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }); for (const part of text.match(/[^]{1,7}/g) ?? []) e({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: part } }); e({ type: "content_block_stop", index: 0 }); send({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] }, parent_tool_use_id: null }); };

const read = (): string[] => words.splice(0).map(({ uuid, text }) => { send({ type: "user", uuid, message: { role: "user", content: text }, parent_tool_use_id: null, session_id: id, isReplay: true }); return text; });
const next = async (): Promise<void> => { while (!words.length && !news.length) await new Promise<void>((r) => { came = r; }); };
// What was said before is not to be done again; what was cut off is, but not when it is told that what is done is done.
const stepsIn = (text: string): Step[] => text.includes("show as done is done.") ? [] : [...text.replace(/^\(From Oohki: [^]*?\n\)\n\n/, "").matchAll(/^do: (\[.*\])"?$/gm)].flatMap((m) => JSON.parse(m[1]!) as Step[]);
/** Its model is asked: it sees all there is by now. */
const asked = (): void => { send({ type: "stream_event", event: { type: "message_start" }, parent_tool_use_id: null }); for (const line of news.splice(0)) note("told", line); };
const meanwhile = (): Step[] => read().flatMap((text) => { note("heard", { id, line: text, amid: true }); const own = stepsIn(text); return own.length ? own : [{ text: `Yes: ${text.split("\n")[0]}` }]; });

await next();
await rpc("initialize", { protocolVersion: "2025-06-18" }); note("offered", (await rpc("tools/list", {})).tools);
send({ type: "system", subtype: "init", session_id: id });
if (fs.existsSync(at("signed-out"))) { send({ type: "assistant", message: { content: [{ type: "text", text: "Not logged in" }] }, error: "authentication_failed" }); result({ is_error: true, result: "Not logged in \u00b7 Please run /login" }); process.stdin.resume(); await new Promise(() => {}); }
for (;; await next()) {
	// By itself, for something has come to its end.
	if (!words.length) { const what = news.join(", "); asked(); speak(`It is over: ${what}.`); result({ result: "" }); continue; }
	const given = read().join("\n"); asked(); fs.appendFileSync(file, `${given}\n`); note("heard", { id, line: given }); let last = `I heard: ${given.slice(0, 1_500)}`; let slow = 0; const steps = stepsIn(given); try {
	for (let s = steps.shift(); s; s = steps.shift()) {
		if (s["text"]) speak(s["text"]);
		else if (s["says"]) { last = s["says"]; slow = s["slowly"] ?? 0; }
		else if (s["wait"]) await until(s["wait"]);
		else if (s["limit"] && fs.existsSync(at("limited"))) continue;
		else if (s["limit"]) { fs.writeFileSync(at("limited"), ""); if (s["resets"]) send({ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: s["resets"], rateLimitType: "five_hour" }, session_id: id }); send({ type: "assistant", message: { content: [{ type: "text", text: s["limit"] }] }, error: "rate_limit" }); result({ is_error: true, result: s["limit"] }); await new Promise(() => {}); }
		else if (s["dies"]) process.exit(s["dies"]);
		else { const all = (s["atOnce"] ?? [s]) as Step[], tools = all.map((x) => use(x, null)); for (const [i, x] of all.entries()) await does(x, tools[i]!, null); if (!s["deaf"]) steps.unshift(...meanwhile()); asked(); }
	}
	note("said", said); speak(last); await new Promise((r) => setTimeout(r, slow)); result({ result: last });
} catch { result({ subtype: "error_during_execution", is_error: true }); } }
