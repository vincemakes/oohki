import test from "node:test";
import assert from "node:assert/strict";
import { wholeIn } from "../../src/bot/memory.ts";

// Chinese, as escapes. No space follows its full stop.
const DOT = "\u3002", ZH = {
	vegetarian: "\u6211\u5403\u7d20", // I am a vegetarian
	fine: "\u597d\u7684", thanks: "\u8c22\u8c22",
	notBook: "\u4e0d\u8981\u8ba2\u90a3\u5bb6", book: "\u8ba2\u90a3\u5bb6", // Do not book that one / Book that one
};

for (const [line, words, whole] of [
	["I always fly in the morning.", "I always fly in the morning.", "I always fly in the morning."],
	["Hi! I always fly in the morning. Thanks", "I always fly in the morning.", "I always fly in the morning."],
	[ZH.vegetarian + DOT, ZH.vegetarian + DOT, ZH.vegetarian + DOT], [ZH.fine + DOT + ZH.vegetarian + DOT + ZH.thanks, ZH.vegetarian, ZH.vegetarian + DOT], [ZH.vegetarian, ZH.vegetarian, ZH.vegetarian], ["one thing\nI like trains\nbye", "like trains", "I like trains"],
	// Some end a sentence with two spaces, and then go on to something else.
	[`${ZH.vegetarian}  ${ZH.fine}`, ZH.vegetarian, ZH.vegetarian], [`${ZH.fine}  ${ZH.vegetarian}   ${ZH.thanks}`, ZH.vegetarian, ZH.vegetarian], [`${ZH.vegetarian}  ${ZH.fine}`, `${ZH.vegetarian}  ${ZH.fine}`, `${ZH.vegetarian}  ${ZH.fine}`], ["I like trains.  Do not book it", "book it", "Do not book it"],
	// One space or a comma ends nothing: then it is the whole of what they typed.
	[`${ZH.fine} ${ZH.vegetarian}`, ZH.vegetarian, `${ZH.fine} ${ZH.vegetarian}`], ["I like trains, not planes.", "I like trains", "I like trains, not planes."],
	// Never half of it, for that may say the opposite.
	["Do not book it.", "book it.", "Do not book it."], ["I never said I like trains.", "I like trains.", "I never said I like trains."], [ZH.notBook + DOT, ZH.book + DOT, ZH.notBook + DOT], ["It costs 3.5 dollars.", "5 dollars.", "It costs 3.5 dollars."],
	["If it rains, cancel. Otherwise go.", "cancel.", "If it rains, cancel."], ["Go by train. In Rome", "Go by train. In", "Go by train. In Rome"],
	["Do not book it. book it.", "book it.", "book it."], ["Do not book it. Book it now.", "ook it", undefined], ["anything", "", undefined], ["anything", "nothing", undefined], [`${"A long letter. ".repeat(60)}Always pay at once.`, "pay at once.", "Always pay at once."], ["no end ".repeat(80), "no end no end", undefined],
] as const) test(`"${words}" of "${line.slice(0, 40)}" is ${whole === undefined ? "nothing to keep" : `"${whole.slice(0, 40)}"`}`, () => assert.equal(wholeIn(line, words), whole));
