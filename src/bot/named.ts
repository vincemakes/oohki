// Who is named in a line. It stands by itself, for the page shows who will be asked before the line is sent.

const PARTED = "[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{N}_]";
const JOINED = new RegExp(`${PARTED}$`, "u"), GOES_ON = new RegExp(`^[.-]?${PARTED}`, "u");

/** Those named as `@Name`, in the order they are named. The longest name that fits is meant. In scripts that put no spaces between
 *  words the text may go on right after the name. An address of a mail or a site names nobody. */
export function named<T extends { readonly name: string }>(text: string, bots: readonly T[]): T[] {
	const low = text.toLowerCase(), known = bots.map((bot) => ({ bot, name: bot.name.toLowerCase() })).filter((b) => b.name).sort((a, b) => b.name.length - a.name.length), found = new Set<T>();
	for (let at = low.indexOf("@"); at >= 0; at = low.indexOf("@", at + 1)) {
		if (JOINED.test(low.slice(Math.max(0, at - 2), at))) continue;
		const who = known.find(({ name }) => low.startsWith(name, at + 1) && !(JOINED.test(name) && GOES_ON.test(low.slice(at + 1 + name.length, at + 5 + name.length))));
		if (who) found.add(who.bot);
	}
	return [...found];
}

/** The text without them. */
export const unnamed = (text: string, bots: readonly { readonly name: string }[]): string => bots.reduce((s, b) => s.replaceAll(new RegExp(`@${b.name.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}[\\s,:]*`, "gi"), ""), text);

const BEFORE = new RegExp(`(${PARTED}|[./\\\\-])$`, "u");
/** Whether a name stands in a text, also without the @. Not as a part of another word, of an address or of a path. */
export function mentions(text: string, name: string): boolean {
	const low = text.toLowerCase(), wanted = name.trim().toLowerCase(), alone = JOINED.test(wanted);
	for (let at = wanted ? low.indexOf(wanted) : -1; at >= 0; at = low.indexOf(wanted, at + 1)) if (!(alone && (BEFORE.test(low.slice(Math.max(0, at - 2), at)) || GOES_ON.test(low.slice(at + wanted.length, at + wanted.length + 4))))) return true;
	return false;
}
