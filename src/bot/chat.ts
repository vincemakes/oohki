// The team chat, where the person and all their Bots talk. A Bot is only asked when it is named, and reads only what is new
// since then, up to a size: so watching costs nothing, and a request does not grow with the chat.
import { clock } from "./prompt.ts";

/** Characters: of all that is told with one line, of one thing the person said, and of one that a Bot did. */
const ALL = 4_000, THEIRS = 1_500, OTHERS = 600;

/** One thing that happened there, as a Bot is told of it. `who`: also to whom. `line`: where all of it can be read. */
export interface Heard { readonly id: number; readonly at: number; readonly who: string; readonly text: string; readonly line?: number | undefined; readonly byPerson: boolean }

/** What is told with a line that was said there, or with one that comes of such a line. `fresh`: not read yet. `before`: read, but
 *  in an earlier stretch. What the person said comes first when not all of it fits. `more`: there is more that is new than `fresh`. */
export function hearing(fresh: readonly Heard[], before: readonly Heard[], more: boolean, timeZone: string): string {
	let room = ALL;
	const show = (h: Heard): string => {
		const most = h.byPerson ? THEIRS : OTHERS, rest = h.line === undefined ? "" : `, recall line ${h.line} has the rest`;
		// Set in, so that nobody's words can pass for an entry of somebody else's.
		return `- ${clock(h.at, timeZone)}, ${h.who}: ${(h.text.length > most ? `${h.text.slice(0, most)} [cut here${rest}]` : h.text).replace(/\r\n?|[\n\u2028\u2029]/g, "\n  ")}`;
	};
	/** The newest that fit, in their order; and those that do not. */
	const fit = (all: readonly Heard[]): { readonly told: readonly string[]; readonly left: readonly Heard[] } => {
		const told = new Map<number, string>();
		for (const h of [...all.filter((x) => x.byPerson).reverse(), ...all.filter((x) => !x.byPerson).reverse()]) { const text = show(h); if (text.length > room) continue; room -= text.length; told.set(h.id, text); }
		return { told: all.flatMap((h) => told.get(h.id) ?? []), left: all.filter((h) => !told.has(h.id)) };
	};
	const now = fit(fresh), was = fit(before), lines = now.left.flatMap((h) => h.line ?? []);
	return [
		...(was.told.length ? [`What you have read there before, only so that you know of it:\n${was.told.join("\n")}`] : []),
		...(fresh.length ? [`New there since you last read it. It was not said to you:\n${now.told.join("\n")}${now.left.length || more ? `${now.told.length ? "\n" : ""}(${now.left.length}${more ? " and all before them" : ""} left out for their length${lines.length ? `, in lines ${Math.min(...lines)} to ${Math.max(...lines)}: use recall` : ""})` : ""}`] : []),
	].join("\n");
}
