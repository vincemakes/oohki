// What a Bot did for a line, in words: for the Bot itself when it looks a line up, and for whoever goes on with one that was not
// finished and was not there, such as a new stretch or another program. Read from the log by code, not told by a model.
import type { Step, Turn } from "./turns.ts";

/** Nothing is different after these, also when they fail. */
export const LOOKS: ReadonlySet<string> = new Set(["read_file", "read_page", "search_web", "read_skill"]);

/** Both ends of a long text: what went wrong is often said last. */
export function ends(text: string, most: number, between = (left: number): string => `\n[${left} characters are left out here]\n`): string {
	const half = Math.floor(most / 2);
	return text.length > most ? `${text.slice(0, half)}${between(text.length - 2 * half)}${text.slice(-half)}` : text;
}

/** What came of it. Of a step that was not let through, or cut off with Oohki, the result is Oohki's own words, and says it. */
const HOW: Readonly<Record<Step["state"], string>> = { failed: "failed. ", stopped: "stopped, perhaps in the middle. ", running: "under way. ", waiting: "waits for their yes. ", refused: "", unknown: "", done: "" };
/** One step and what came of it. Why it was done is not part of what was done. `most`: in one line, of what it was given and of what it gave back. */
export function inWords({ tool, input: { why: _, ...input }, state, result = "" }: Step, most?: { readonly given: number; readonly gave: number }): string {
	const given = JSON.stringify(input), dots = (): string => " \u2026 ", line = result.replace(/\s+/g, " ").trim();
	return `- ${tool} ${most ? ends(given, most.given, dots) : given}: ${HOW[state]}${!most ? result : state === "refused" || state === "unknown" ? line : ends(line, most.gave, dots)}`.trimEnd();
}

/** What it does in its own folders, often hundreds of times: what came of that is there to be seen. */
const WORK: ReadonlySet<string> = new Set(["run", "write_file", "edit_file"]);
/** About 2,000 tokens. In a week of real use what comes first fitted in, but for a few lines of 1,384. */
export const ROOM = 6_000;
const EACH = { given: 200, gave: 150 };
/** What was done for a line so far, for who goes on with it and was not there. First comes what cannot be seen in a folder: what was
 *  put to the person, and what was done with Oohki's own tools, such as a task that was given. Then the newest of the rest, each at
 *  its place. What changed nothing is not told. `ours`: whether it is one of those tools, and whether it only looks. */
export function whatWasDone({ id, steps, meanwhile = [] }: Pick<Turn, "id" | "steps" | "meanwhile">, ours: (tool: string) => { readonly looks?: true | undefined } | undefined, room = ROOM): string {
	const all = steps.filter((s) => !LOOKS.has(s.tool) && !ours(s.tool)?.looks), told = new Map<Step, string>();
	const first = (s: Step): boolean => !!s.agreed || s.state === "refused" || !WORK.has(s.tool) && !!ours(s.tool);
	for (const s of [...all.filter(first).reverse(), ...all.filter((x) => !first(x)).reverse()]) { const line = inWords(s, EACH); if ((room -= line.length + 1) < 0) break; told.set(s, line); }
	const said = (at: number): string[] => meanwhile.filter((m) => m.steps === at).map((m) => `- they said: ${JSON.stringify(m.said)}`), left = all.length - told.size;
	return [...steps.flatMap((s, i) => [...said(i), ...told.has(s) ? [told.get(s)!] : []]), ...said(steps.length), ...(left ? [`(${left} more ${left > 1 ? "are" : "is"} left out: recall line ${id} shows them.)`] : [])].join("\n");
}
