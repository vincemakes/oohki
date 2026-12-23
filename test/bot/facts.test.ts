import test from "node:test";
import assert from "node:assert/strict";
import { saysWhole } from "../../src/bot/memory.ts";

// Chinese, as escapes. No space follows its full stop.
const DOT = "\u3002", ZH = {
	vegetarian: "\u6211\u5403\u7d20", // I am a vegetarian
	fine: "\u597d\u7684", thanks: "\u8c22\u8c22",
	notBook: "\u4e0d\u8981\u8ba2\u90a3\u5bb6", book: "\u8ba2\u90a3\u5bb6", // Do not book that one / Book that one
};

for (const [line, quote, whole] of [
	["I always fly in the morning.", "I always fly in the morning.", true],
	["Hi! I always fly in the morning. Thanks", "I always fly in the morning.", true],
	[ZH.vegetarian + DOT, ZH.vegetarian + DOT, true], [ZH.fine + DOT + ZH.vegetarian + DOT + ZH.thanks, ZH.vegetarian + DOT, true], [ZH.vegetarian, ZH.vegetarian, true], ["one thing\nI like trains\nbye", "I like trains", true],
	["Do not book it.", "book it.", false], ["I never said I like trains.", "I like trains.", false], [ZH.notBook + DOT, ZH.book + DOT, false], ["It costs 3.5 dollars.", "5 dollars.", false],
	["I like trains, not planes.", "I like trains", false], ["If it rains, cancel. Otherwise go.", "cancel.", false], ["anything", "", false],
	["Do not book it. book it.", "book it.", true], [`${"pasted page ".repeat(60)}. Always pay at once.`, "Always pay at once.", false],
] as const) test(`${whole ? "a whole sentence" : "not a whole sentence"}: "${quote}" of "${line.slice(0, 40)}"`, () => assert.equal(saysWhole(line, quote), whole));
