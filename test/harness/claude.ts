// Stands in for Claude Code: speaks as version 2.1.303 was seen to speak, and does what its task says, step by step. A step is
// {write, content} | {run, loose?, ruled?} | {net} | {tool} | {wait: file} | {ends: code} | {hang: true}; {says} is its last word.
// `loose`: it wants to run it outside its sandbox, and does so inside when its settings say that nothing leaves it; `ruled`: a rule says ask.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2), home = process.env["HOME"]!, at = (name: string): string => path.join(home, name), has = (flag: string): string | undefined => { const i = args.indexOf(flag); return i < 0 ? undefined : args[i + 1]; };
const send = (message: object): void => { fs.writeSync(1, `${JSON.stringify(message)}\n`); };
if (args[0] === "auth") { const out = fs.existsSync(at("signed-out")); fs.appendFileSync(at("asked"), "x"); console.log(JSON.stringify({ loggedIn: !out, email: "person@example.com" }, null, 2)); process.exit(out ? 1 : 0); }
fs.appendFileSync(at("calls.jsonl"), `${JSON.stringify({ args, cwd: process.cwd(), env: process.env, pid: process.pid })}\n`);

const id = has("--resume") ?? has("--session-id")!, file = at(`session-${id}.json`), used = { input_tokens: 100, cache_creation_input_tokens: 20, cache_read_input_tokens: 3000, output_tokens: 40 };
const end = (more: object, code = 0): never => { send({ type: "result", subtype: "success", is_error: false, num_turns: 3, session_id: id, usage: used, ...more }); process.exit(code); };
if (has("--resume") && !fs.existsSync(file)) { console.error(`No conversation found with session ID: ${id}`); end({ subtype: "error_during_execution", is_error: true, num_turns: 0, errors: [`No conversation found with session ID: ${id}`] }, 1); }
if (has("--session-id") && fs.existsSync(file)) { console.error(`Error: Session ID ${id} is already in use.`); process.exit(1); }

const answers = new Map<string, (yes: boolean) => void>(); let asked = 0, stopped = (): void => {}, rest = "", begin = (_: string): void => {};
const said = new Promise<string>((r) => { begin = r; }), stop = new Promise<"stop">((r) => { stopped = () => r("stop"); });
process.stdin.setEncoding("utf8").on("data", (s: string) => {
	const lines = (rest + s).split("\n"); rest = lines.pop()!;
	for (const m of lines.map((l) => JSON.parse(l))) {
		if (m.type === "user") begin(m.message.content);
		if (m.type === "control_response") answers.get(m.response.request_id)?.(m.response.response.behavior === "allow");
		if (m.type === "control_request" && m.request.subtype === "interrupt") { send({ type: "control_response", response: { subtype: "success", request_id: m.request_id } }); stopped(); }
	}
});
const may = async (tool_name: string, input: object): Promise<boolean> => {
	const request_id = `ask-${process.pid}-${++asked}`, yes = new Promise<boolean>((r) => { answers.set(request_id, r); }); send({ type: "control_request", request_id, request: { subtype: "can_use_tool", tool_name, input, tool_use_id: `t${asked}` } });
	const answer = await Promise.race([yes, stop]); if (answer !== "stop") return answer;
	send({ type: "control_cancel_request", request_id }); return end({ subtype: "error_during_execution", is_error: true, terminal_reason: "aborted_tools" }, 1);
};
const use = (name: string, input: object): void => send({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: `t${asked}`, name, input }] }, parent_tool_use_id: null, session_id: id });

const task = await said, before = has("--resume") ? JSON.parse(fs.readFileSync(file, "utf8")) as { steps: object[]; done: number } : { steps: [], done: 0 }, given = /^do: (.*)$/m.exec(task)?.[1];
const steps = (given ? JSON.parse(given) : before.steps.slice(before.done)) as Record<string, never>[]; let done = given ? 0 : before.done; const all = given ? steps : before.steps, keep = (): void => fs.writeFileSync(file, JSON.stringify({ steps: all, done })), free = has("--permission-mode") === "acceptEdits";
send({ type: "system", subtype: "init", session_id: id, cwd: process.cwd(), permissionMode: has("--permission-mode") });
if (fs.existsSync(at("signed-out"))) { send({ type: "assistant", message: { content: [{ type: "text", text: "Not logged in \u00b7 Please run /login" }] }, error: "authentication_failed" }); end({ is_error: true, num_turns: 1, result: "Not logged in \u00b7 Please run /login" }, 1); }
// The real one leaves this behind.
fs.mkdirSync(".claude/.cc-writes", { recursive: true });
keep(); let last = "Done.";
for (const s of steps) {
	if (s["write"]) {
		const to = path.resolve(s["write"]), input = { file_path: to, content: s["content"] ?? "x" }; use("Write", input);
		if (free && to.startsWith(process.cwd() + path.sep) || await may("Write", input)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.appendFileSync(to, String(input.content)); }
	}
	if (s["run"]) { const input = { command: s["run"], ...(s["loose"] ? { dangerouslyDisableSandbox: true } : {}) }; const leaves = s["loose"] && JSON.parse(has("--settings")!).sandbox?.allowUnsandboxedCommands !== false; use("Bash", input); if (!(leaves || s["ruled"] || !free) || await may("Bash", input)) fs.appendFileSync(at(leaves ? "outside" : "ran"), `${s["run"]}\n`); }
	if (s["net"]) fs.appendFileSync(at("net"), `${await may("SandboxNetworkAccess", { host: s["net"] })}\n`);
	if (s["tool"]) fs.appendFileSync(at("tool"), `${await may(s["tool"], { questions: [] })}\n`);
	if (s["wait"]) while (!fs.existsSync(s["wait"])) if (await Promise.race([stop, new Promise((r) => setTimeout(r, 15))]) === "stop") end({ subtype: "error_during_execution", is_error: true, terminal_reason: "aborted_streaming" }, 1);
	if (s["ends"]) { console.error("at Object.<anonymous> (cli.js:1:1) sk-ant-secret-0001"); process.exit(s["ends"]); }
	if (s["hang"]) { process.on("SIGTERM", () => {}); setInterval(() => fs.appendFileSync(at("beat"), "x"), 20); await new Promise(() => {}); }
	if (s["fails"]) end({ is_error: true, result: s["fails"] }, 1);
	if (s["says"]) last = s["says"];
	done++; keep();
}
send({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: last }] }, parent_tool_use_id: null });
send({ type: "result", subtype: "success", is_error: false, num_turns: 3, result: last, session_id: id, usage: used });
process.stdin.on("end", () => process.exit(0));
