// Claude Code, through its headless mode: `claude -p`, with lines of JSON in and out.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Ask, Doing, End, Ground, Harness, Job, Run, Trouble, Used } from "./harness.ts";
import { find, from, guarded, masked, passedOn, printed, temporary, text, trusted, type Guarded } from "./process.ts";

export const MISSING: Trouble = { code: "missing", message: "Claude Code is not installed on this computer, or Oohki cannot find it." };
const SIGNED_OUT: Trouble = { code: "signed_out", message: "Claude Code is not signed in. The person signs in themselves: open a terminal, type claude, and follow what it says." };
/** Said when it wants to ask the person something that yes and no do not answer. */
const NOBODY = "Nobody can be asked during this run. Choose what is sensible and go on; or end here and say what you need to know, and you will be told and can go on.";

/** `program`: another one than the one that is found. */
export function claudeCode({ env = process.env, program }: { readonly env?: NodeJS.ProcessEnv; readonly program?: string } = {}): Harness {
	const where = async () => program ? { program, path: env["PATH"] ?? "" } : find("claude", env);
	/** It was well at this time, and need not be asked again at once. */
	let well = 0;
	return {
		id: "claude", name: "Claude Code", byHand: (session) => `claude --resume ${session}`, brings: [".claude", ".mcp.json"],
		trouble: async () => {
			if (Date.now() - well < 60_000) return undefined;
			const found = await where();
			if (!found) return MISSING;
			// It says who is signed in too. That is not looked at.
			const said = await printed(found.program, ["auth", "status"], { ...passedOn(env), PATH: found.path }, 15_000);
			if (said !== undefined && /"loggedIn"\s*:\s*false/.test(said)) return SIGNED_OUT;
			well = Date.now();
			return undefined;
		},
		start: (job, hear) => {
			const session = job.session ?? randomUUID(), asks = new Map<string, Readonly<Record<string, unknown>>>();
			let to: Guarded | undefined, over = false, stopping = false, cutting = false, trouble: Trouble["code"] | undefined, last: Record<string, any> | undefined, used: Used = { steps: 0, read: 0, kept: 0, written: 0 }, ended = (): void => {}, closing: NodeJS.Timeout | undefined;
			const gone = new Promise<void>((done) => { ended = done; });
			const say = (heard: Parameters<typeof hear>[0]): void => { if (!over && !cutting) hear(heard); };
			const finish = (end: Omit<End, "used">): void => { if (cutting) { ended(); return; } say({ type: "end", end: { ...end, used } }); over = true; ended(); };
			const reply = (id: string, response: object): void => to?.send({ type: "control_response", response: { subtype: "success", request_id: id, response } });

			const heard = (m: Record<string, any>): void => {
				// A helper it had left at work has come back, and it goes on.
				if (m["type"] === "assistant" || m["type"] === "system" && m["subtype"] === "init") clearTimeout(closing);
				if (m["type"] === "assistant") {
					if (m["error"]) trouble = troubleIn(m["error"]);
					for (const b of m["message"]?.content ?? []) if (b.type === "tool_use") say({ type: "doing", doing: doing(b.name, b.input ?? {}, job.folder) });
				}
				if (m["type"] === "user") say({ type: "doing", doing: { kind: "think", what: "" } });
				if (m["type"] === "control_request") {
					const { subtype, tool_name: tool, input } = m["request"], id = String(m["request_id"]);
					if (subtype !== "can_use_tool") to?.send({ type: "control_response", response: { subtype: "error", request_id: id, error: "not supported" } });
					else if (tool === "AskUserQuestion" || tool === "ExitPlanMode") reply(id, { behavior: "deny", message: NOBODY });
					else { asks.set(id, input ?? {}); say({ type: "asks", ask: askOf(id, String(tool), input ?? {}, job.folder) }); }
				}
				if (m["type"] === "control_cancel_request" && asks.delete(String(m["request_id"]))) say({ type: "settled", id: String(m["request_id"]) });
				if (m["type"] === "result") {
					const u = m["usage"] ?? {}, n = (v: unknown): number => typeof v === "number" ? v : 0;
					used = { steps: used.steps + n(m["num_turns"]), read: used.read + n(u.input_tokens) + n(u.cache_creation_input_tokens), kept: used.kept + n(u.cache_read_input_tokens), written: used.written + n(u.output_tokens) };
					last = m;
					// It ends when it is told that nothing more comes; but then it can ask for nothing more either.
					clearTimeout(closing);
					closing = setTimeout(() => to?.close(), 1_000);
				}
			};
			const begin = async (): Promise<void> => {
				const found = await where();
				if (stopping || cutting) { finish({ how: "stopped", says: "" }); return; }
				if (!found) { finish({ how: "failed", says: "", problem: MISSING }); return; }
				const own = temporary();
				to = guarded(found.program, [
					"-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--permission-prompt-tool", "stdio",
					...(job.session ? ["--resume", session] : ["--session-id", session]), ...allowed(job),
				], { cwd: job.folder, env: { ...passedOn(env), ...own.env, CLAUDE_ENV_FILE: trusted().said, PATH: found.path, ...job.env }, hear: heard });
				if (to.pid !== undefined) say({ type: "process", id: to.pid });
				to.send({ type: "user", message: { role: "user", content: job.task } });
				const { code, complained, why } = await to.over;
				own.gone();
				clearTimeout(closing);
				tidy(job.folder);
				finish(endOf(last, { stopping, trouble, code, complained, why }));
			};
			say({ type: "session", id: session });
			say({ type: "doing", doing: { kind: "think", what: "" } });
			begin().catch((e: unknown) => finish({ how: "failed", says: "", problem: { code: "other", message: masked(e instanceof Error ? e.message : String(e)) } }));
			const run: Run = {
				answer: (id, yes) => {
					const input = asks.get(id);
					if (!input) return;
					asks.delete(id);
					reply(id, yes ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "The person said no." });
				},
				stop: () => {
					if (stopping) return;
					stopping = true;
					to?.send({ type: "control_request", request_id: randomUUID(), request: { subtype: "interrupt" } });
					// It has this long to put things down in order.
					setTimeout(() => to?.end(), 5_000).unref();
				},
				cut: () => { cutting = true; to?.end(); return gone; },
			};
			return run;
		},
	};
}

/** Its own word for what went wrong with its service. */
export const troubleIn = (error: unknown): Trouble["code"] => error === "authentication_failed" ? "signed_out" : /^(rate_limit|billing_error)$/.test(String(error)) ? "limit" : "other";

/** It leaves an empty folder for itself wherever it was. Only what is empty goes. */
export function tidy(folder: string): void {
	try { fs.rmdirSync(path.join(folder, ".claude/.cc-writes")); fs.rmdirSync(path.join(folder, ".claude")); } catch { /* None, or there is more in it, and then it is somebody's. */ }
}

/** Its rules read some characters of a path as a pattern. */
const rule = (tool: string, p: string): string[] => { const plain = p.replace(/[*?[\]\\!]/g, "\\$&"); return [`${tool}(/${plain})`, `${tool}(/${plain}/**)`]; };

/** Its sandbox for commands, or no commands. It may not run one outside, whatever it is told and whoever says yes. */
export const HELD = { enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false };

/** What it may do without asking, by whose ground it is on. Its own sandbox for commands is off unless it is told otherwise.
 *  Where settings come from matters: rules in them can allow what we would have it ask for, and hooks in them run at once. */
function allowed({ ground, shut, fixed }: Job): string[] {
	const settings = {
		sandbox: { ...HELD, ...(ground === "theirs" ? { autoAllowBashIfSandboxed: false } : {}), filesystem: { denyWrite: fixed } },
		permissions: { deny: [...shut.flatMap((p) => rule("Read", p)), ...fixed.flatMap((p) => rule("Edit", p))] },
	};
	const mode = { copy: ["acceptEdits"], own: ["acceptEdits", "--setting-sources", "user"], theirs: ["manual", "--setting-sources", ""] } satisfies Record<Ground, string[]>;
	return ["--settings", JSON.stringify(settings), "--permission-mode", ...mode[ground]];
}

function doing(tool: string, input: Readonly<Record<string, unknown>>, folder: string): Doing {
	const file = from(folder, text(input["file_path"] ?? input["notebook_path"]));
	switch (tool) {
		case "Bash": return { kind: "run", what: text(input["command"]).split("\n")[0]!.slice(0, 200) };
		case "Edit": case "Write": case "NotebookEdit": return { kind: "change", what: file };
		case "Read": return { kind: "read", what: file };
		case "Glob": case "Grep": return { kind: "read", what: text(input["pattern"]) };
		case "WebFetch": case "WebSearch": return { kind: "reach", what: text(input["url"] ?? input["query"]) };
		case "Task": case "Agent": return { kind: "help", what: text(input["description"]) };
		default: return { kind: "other", what: tool };
	}
}

function askOf(id: string, tool: string, input: Readonly<Record<string, unknown>>, folder: string): Ask {
	const file = from(folder, text(input["file_path"] ?? input["notebook_path"]));
	switch (tool) {
		case "Bash": return { id, kind: "run", what: text(input["command"]) };
		case "Write": return { id, kind: "change", what: file, after: text(input["content"]) };
		case "Edit": return { id, kind: "change", what: file, before: text(input["old_string"]), after: text(input["new_string"]) };
		case "NotebookEdit": return { id, kind: "change", what: file, after: text(input["new_source"]) };
		case "SandboxNetworkAccess": return { id, kind: "reach", what: text(input["host"]) };
		case "WebFetch": return { id, kind: "reach", what: text(input["url"]) };
		default: return { id, kind: "other", what: tool, input: JSON.stringify(input, null, 2) };
	}
}

/** `why`: it was ended for this. */
export function endOf(last: Record<string, any> | undefined, { stopping, trouble, code, complained, why }: { readonly why?: string | undefined; readonly stopping: boolean; readonly trouble: Trouble["code"] | undefined; readonly code: number | null; readonly complained: string }): Omit<End, "used"> {
	const says = text(last?.["result"]), errors = [last?.["errors"] ?? [], complained].flat().map(text).join("\n");
	if (last && last["subtype"] === "success" && !last["is_error"]) return { how: "done", says };
	if (stopping) return { how: "stopped", says: "" };
	if (why) return { how: "failed", says: "", problem: { code: "ended", message: why } };
	if (/No conversation found with session ID/.test(errors)) return { how: "lost", says: "" };
	if (trouble === "signed_out") return { how: "failed", says: "", problem: SIGNED_OUT };
	// Its own sentence where it has one. What else it prints may be of its insides.
	const sentence = says || /^Error: (.{5,300})$/m.exec(errors)?.[1];
	if (!last) return { how: "failed", says: "", problem: { code: "ended", message: `Claude Code ended before it was done (${code ?? "it could not be started"}).${sentence ? ` It said: ${masked(sentence)}` : ""}` } };
	return { how: "failed", says: "", problem: { code: trouble ?? "other", message: `Claude Code could not finish.${sentence ? ` It said: ${masked(sentence)}` : ` (${text(last["subtype"])})`}` } };
}
