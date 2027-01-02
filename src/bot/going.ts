// Commands that go on without their Bot. Who writes to one waits for a word from it, and not for what it has under way.
import { randomUUID } from "node:crypto";
import type { Adapter, ToolContext, ToolResult } from "@vincemakes/kiso-core";
import { textIn } from "./turns.ts";

const LEFT = "It goes on without you: they wait for a word from you, so say that first. After it, the command wait gets you what comes of this.";
const NOTHING = "Nothing of yours goes on. What was under way when Oohki went down has ended with it: look at what is there.";

/** The shell's own word for it, and what for. */
export const isWait = (command: string): boolean => /^\s*wait\s*(#.*)?$/.test(command);
const waitFor = (command: string): string => `wait # ${command.trim().split("\n")[0]!.slice(0, 80)}`;

interface One { readonly command: string; readonly over: Promise<ToolResult>; readonly stop: () => void }

/** All by the stretch they belong to. */
export class Going {
	/** How what a Bot waits for now lets go of it, and whether that is something it had left before. */
	readonly #held = new Map<string, Map<() => void, boolean>>();
	readonly #left = new Map<string, Set<One>>();

	/** What a command comes to, or that it goes on. */
	async run(session: string, command: string, signal: ToolContext["signal"], begin: (signal: AbortSignal) => Promise<ToolResult>): Promise<ToolResult> {
		const end = new AbortController(), stop = (): void => end.abort();
		if (signal?.aborted) stop(); else signal?.addEventListener("abort", stop, { once: true });
		const one: One = { command, over: begin(end.signal), stop }, came = await this.#orLeft(session, one.over, false);
		if (came) return came;
		// Should it fail before anybody asks for it, that is told to who does.
		one.over.catch(() => {});
		this.#left.set(session, (this.#left.get(session) ?? new Set()).add(one));
		return { content: LEFT, isError: false };
	}
	/** What came of all it has left. */
	async wait(session: string): Promise<ToolResult> {
		const left = this.#left.get(session), all = [...left ?? []];
		if (!all.length) return { content: NOTHING, isError: true, errorKind: "precondition" };
		const came = await this.#orLeft(session, Promise.all(all.map((o) => o.over)), true);
		if (!came) return { content: LEFT, isError: false };
		for (const o of all) left!.delete(o);
		return came.length === 1 ? came[0]! : { content: came.map((r, i) => `$ ${all[i]!.command}\n${textIn(r.content)}`).join("\n\n"), isError: came.some((r) => r.isError) };
	}
	async #orLeft<T>(session: string, over: Promise<T>, again: boolean): Promise<T | undefined> {
		const held = this.#held.get(session) ?? new Map<() => void, boolean>();
		this.#held.set(session, held);
		let go = (): void => {};
		const left = new Promise<undefined>((r) => { go = () => r(undefined); });
		held.set(go, again);
		try { return await Promise.race([over, left]); } finally { held.delete(go); }
	}

	/** The Bot is let go of. `again`: only of what it had left before, which costs nothing. */
	leave(session: string, again = false): void { for (const [go, had] of this.#held.get(session) ?? []) if (had || !again) go(); }
	/** Its work is over, and nothing of it goes on. */
	end(session: string): void { for (const o of this.#left.get(session) ?? []) o.stop(); this.#left.delete(session); this.#held.delete(session); }

	/** An answer ends the work. While something goes on, who has nothing more to say waits for that first. */
	heeded(session: string, adapter: Adapter): Adapter {
		const left = (): One | undefined => this.#left.get(session)?.values().next().value;
		return { async *stream(options) {
			for await (const e of adapter.stream(options)) {
				const one = e.type === "stop" && e.reason === "end_turn" ? left() : undefined;
				if (!one) { yield e; continue; }
				const callId = `wait-${randomUUID()}`, name = "run";
				yield { seq: 0, type: "tool_call_start", callId, name };
				yield { seq: 0, type: "tool_call_end", callId, name, input: { command: waitFor(one.command) } };
				yield { seq: 0, type: "stop", reason: "tool_use" };
			}
		} };
	}
}
