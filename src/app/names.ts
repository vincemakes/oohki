// Which words of a text could be the name of a file. The server looks whether there is one, and the page finds the same words again.

/** In plain words, a name has a slash or an ending. What ends the sentence is not a part of it. */
const WORD = /[\p{L}\p{N}\p{M}_.~@%+=&#/-]*[\p{L}\p{N}\p{M}_/-]/gu;
export interface Part { readonly text: string; readonly name: boolean }
export function partsOf(text: string): Part[] {
	const parts: Part[] = []; let end = 0;
	for (const m of text.matchAll(WORD)) {
		if (!/\/|\.[^.]/.test(m[0])) continue;
		if (m.index > end) parts.push({ text: text.slice(end, m.index), name: false });
		parts.push({ text: m[0], name: true });
		end = m.index + m[0].length;
	}
	if (end < text.length) parts.push({ text: text.slice(end), name: false });
	return parts;
}

/** So many are looked for in one text. */
const MOST = 100;
/** As they are written: in code, in a link, and in plain words. */
export function namesIn(text: string): string[] {
	const named = [...text.matchAll(/`([^`\n]+)`|\]\((?:<([^>\n]+)>|([^()\s]+))/g)].map((m) => (m[1] ?? m[2] ?? m[3])!), plain = partsOf(text.replace(/`[^`\n]+`|\]\([^)\n]*\)/g, " ")).filter((p) => p.name).map((p) => p.text);
	return [...new Set([...named, ...plain])].slice(0, MOST);
}
