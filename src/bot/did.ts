// What a Bot did for a line, in words: for the Bot itself when it looks a line up, and for whoever goes on with one that was not
// finished and was not there, such as a new stretch or another program. Read from the log by code, not told by a model.

/** Nothing is different after these, also when they fail. */
export const LOOKS: ReadonlySet<string> = new Set(["read_file", "read_page", "search_web", "read_skill"]);

/** Both ends of a long text: what went wrong is often said last. */
export function ends(text: string, most: number, between = (left: number): string => `\n[${left} characters are left out here]\n`): string {
	const half = Math.floor(most / 2);
	return text.length > most ? `${text.slice(0, half)}${between(text.length - 2 * half)}${text.slice(-half)}` : text;
}
