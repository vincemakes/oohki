// A mere yes or no that is written is the answer to the card, and nothing else is.
import test from "node:test";
import assert from "node:assert/strict";
import { plainly } from "../../src/app/yes.ts";
import { newHome, RED, until } from "../bot/scripted.ts";
import { connected, ended, lastIsResult, lastSaid, type Page } from "./page.ts";

const LOOK = { tool: "read_file", input: { path: newHome() } }, looks = (m: Parameters<typeof lastSaid>[0] & Parameters<typeof lastIsResult>[0]) => lastSaid(m).includes("Look") && !lastIsResult(m) ? LOOK : `did: ${lastSaid(m)}`;
const cardIn = (p: Page, id: number) => until(() => p.turns.get(id)?.steps.find((s) => s.card)?.card);

test("only a few words are one, whole and as they stand", () => {
	for (const x of ["yes", " Yes. ", "OK!", "go ahead", "\u597d", "\u597d\u7684\u3002", "\u53ef\u4ee5\uff01"]) assert.equal(plainly(x), true, x);
	for (const x of ["no", "No.", "nope", "\u4e0d", "\u4e0d\u8981\u3002"]) assert.equal(plainly(x), false, x);
	for (const x of ["", "yes?", "yes...", "Yes, but at nine", "ok then what", "yes no", "not yes", "\u597d\u5427\uff0c\u4e5d\u70b9", "\u597d\uff1f", "\ud83d\udc4d"]) assert.equal(plainly(x), undefined, x);
});

test("with the card they had before them it is the answer, and no line besides", async () => {
	for (const [text, state] of [["\u597d\u7684", "done"], ["No.", "refused"]] as const) {
		const a = await connected(looks), p = await a.page(), { id } = await a.ask("say", { text: "Look." }), card = await cardIn(p, id); assert.equal((await a.ask("say", { text, card })).id, id); const end = await ended(p, id); assert.deepEqual([end.steps[0]!.agreed, end.steps[0]!.instead, end.meanwhile], [state === "done" ? true : undefined, undefined, undefined]); assert.equal(a.oohki.bots.turns("oohki").length, 1); await a.close();
	}
});

test("without it, with another, with a picture or with more words it is a line like any other, and agrees to nothing", async () => {
	for (const how of ["none", "another", "picture", "more"]) {
		const a = await connected(looks), p = await a.page(), { id } = await a.ask("say", { text: "Look." }), card = await cardIn(p, id), more = await a.ask("say", { text: how === "more" ? "Yes, but at nine" : "yes", ...(how === "none" ? {} : { card: how === "another" ? `${card}0` : card }), ...(how === "picture" ? { pictures: [RED.toString("base64")] } : {}) });
		assert.notEqual(more.id, id, how); const end = await ended(p, id); assert.deepEqual([end.steps[0]!.agreed, end.steps[0]!.instead, end.meanwhile!.map((m) => m.line)], [undefined, true, [more.id]], how); await a.close();
	}
});

test("in the team chat it answers the card of who it goes to, and only when no other is open there", async () => {
	const a = await connected(looks), p = await a.page(); for (const name of ["Builder", "Writer"]) await a.ask("hire", { name, does: "x", colour: "blue" }); const { ids: [one] } = await a.ask("post", { text: "@Builder Look." }), card = await cardIn(p, one!);
	const { ids: [chief] } = await a.ask("post", { text: "yes", card }); assert.notEqual(chief, one, "that goes to the chief"); await ended(p, chief!); assert.equal(p.turns.get(one!)!.steps[0]!.card, card);
	const { ids: [two] } = await a.ask("post", { text: "@Writer Look." }); const other = await cardIn(p, two!), { ids: [line] } = await a.ask("post", { text: "@Writer yes", card: other }); assert.notEqual(line, two, "which of the two?"); assert.equal((await ended(p, two!)).steps[0]!.instead, true);
	assert.deepEqual((await a.ask("post", { text: "@Builder Yes!", card })).ids, [one]); assert.equal((await ended(p, one!)).steps[0]!.agreed, true); await a.close();
});

test("it does all that the button does: what was picked on the card of a goal holds", async () => {
	const GOAL = { title: "Games", what: "Small games.", done_when: ["There is one"], team: [{ name: "Builder", does: "Builds." }] }, a = await connected((m) => lastSaid(m) === "Begin." && !lastIsResult(m) ? { tool: "begin_goal", input: GOAL } : "ok"), p = await a.page(), { id } = await a.ask("say", { text: "Begin." }), card = await cardIn(p, id);
	assert.equal((await a.ask("connect", { source: "other", address: a.service.at, model: "large", card, name: "Builder" })).ok, true); assert.equal((await a.ask("say", { text: "yes", card })).id, id); await ended(p, id); assert.equal(a.oohki.who("builder").model?.model, "large"); await a.close();
});
