// The team chat, where the person and all their Bots talk. A Bot is only asked when it is named, and reads only what is new
// since then, up to a size: so watching costs nothing, and a request does not grow with the chat. And what the person says to a
// Bot alone, for who directs it.
import { clock } from "./prompt.ts";

/** Characters: of all that is told with one line, of one thing the person said, and of one that a Bot did. */
const ALL = 4_000, THEIRS = 1_500, OTHERS = 600;

/** One thing that happened there, as a Bot is told of it. `who`: also to whom. `line`: where all of it can be read. */
export interface Heard { readonly id: number; readonly at: number; readonly who: string; readonly text: string; readonly line?: number | undefined; readonly byPerson: boolean; /** Where it is found, when that is not here. */ readonly in?: string }

const entry = (h: Heard, timeZone: string): string => {
	const most = h.byPerson ? THEIRS : OTHERS, rest = h.line === undefined ? "" : `, recall line ${h.line}${h.in ? ` in ${h.in}` : ""} has the rest`;
	// Set in, so that nobody's words can pass for an entry of somebody else's.
	return `- ${clock(h.at, timeZone)}, ${h.who}: ${(h.text.length > most ? `${h.text.slice(0, most)} [cut here${rest}]` : h.text).replace(/\r\n?|[\n\u2028\u2029]/g, "\n  ")}`;
};
/** The newest that fit, in their order; and those that do not. All that is told with one line has the same room. */
function fitting(timeZone: string): (all: readonly Heard[]) => { readonly told: readonly string[]; readonly left: readonly Heard[] } {
	let room = ALL;
	return (all) => {
		const told = new Map<number, string>();
		for (const h of [...all.filter((x) => x.byPerson).reverse(), ...all.filter((x) => !x.byPerson).reverse()]) { const text = entry(h, timeZone); if (text.length > room) continue; room -= text.length; told.set(h.id, text); }
		return { told: all.flatMap((h) => told.get(h.id) ?? []), left: all.filter((h) => !told.has(h.id)) };
	};
}

const HAS_IT = "Whom they said it to has it and answers it. It holds: what you ask of the others and what you say is done has to fit it.";
/** What the person said to Bots alone, for who directs them. One is told while that one is at work, all others with its next line. */
export const saidAlone = (one: Heard, timeZone: string): string => `(From Oohki: they have said to one of your Bots alone, word for word:\n${entry(one, timeZone)}\n${HAS_IT})`;
export function allSaidAlone(all: readonly Heard[], timeZone: string): string {
	if (!all.length) return "";
	const { told, left } = fitting(timeZone)(all);
	return `what they have said to your Bots alone since you last heard of it, word for word:\n${told.join("\n")}${left.length ? `\n(${left.length} left out for their length: use recall with in for ${[...new Set(left.map((h) => h.in))].join(", ")})` : ""}\n${HAS_IT}`;
}

/** What is told with a line that was said there, or with one that comes of such a line. `fresh`: not read yet. `before`: read, but
 *  in an earlier stretch. What the person said comes first when not all of it fits. `more`: there is more that is new than `fresh`. */
export function hearing(fresh: readonly Heard[], before: readonly Heard[], more: boolean, timeZone: string): string {
	const fit = fitting(timeZone), now = fit(fresh), was = fit(before), lines = now.left.flatMap((h) => h.line ?? []);
	return [
		...(was.told.length ? [`What you have read there before, only so that you know of it:\n${was.told.join("\n")}`] : []),
		...(fresh.length ? [`New there since you last read it. It was not said to you:\n${now.told.join("\n")}${now.left.length || more ? `${now.told.length ? "\n" : ""}(${now.left.length}${more ? " and all before them" : ""} left out for their length${lines.length ? `, in lines ${Math.min(...lines)} to ${Math.max(...lines)}: use recall` : ""})` : ""}`] : []),
	].join("\n");
}
