// When a line is nothing but a yes or a no. Only these, whole and as they stand: whether somebody agreed is not guessed here, and
// asked of no model. More words than that are for the Bot to read, and it asks again.
const YES = new Set(["yes", "y", "yep", "yeah", "ok", "okay", "sure", "go ahead", "do it", "\u662f", "\u662f\u7684", "\u597d", "\u597d\u7684", "\u53ef\u4ee5", "\u884c", "\u540c\u610f", "\u786e\u8ba4", "\u78ba\u8a8d"]);
const NO = new Set(["no", "n", "nope", "no thanks", "\u4e0d", "\u4e0d\u8981", "\u4e0d\u884c", "\u4e0d\u7528", "\u4e0d\u53ef\u4ee5", "\u4e0d\u540c\u610f", "\u5426"]);
/** Undefined: neither. A question mark or dots at its end make it another thing to say. */
export function plainly(text: string): boolean | undefined {
	const words = text.trim().replace(/(?:(?<!\.)\.|\u3002|[!\uff01]+)$/, "").trim().toLowerCase();
	return YES.has(words) ? true : NO.has(words) ? false : undefined;
}
