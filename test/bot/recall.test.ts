import test from "node:test";
import assert from "node:assert/strict";
import { around, search, words } from "../../src/bot/recall.ts";

// Chinese, as escapes. Nothing stands between its words.
const ZH = {
	threeNights: "\u9152\u5e97\u6539\u6210\u4f4f\u4e09\u665a\uff0c\u4e0d\u8981\u4e24\u665a", // Make the hotel three nights, not two
	howManyNights: "\u9152\u5e97\u4f4f\u51e0\u665a", // How many nights at the hotel?
	teaOrCoffee: "\u559d\u8336\u8fd8\u662f\u5496\u5561", tea: "\u8336", plane: "\u98de\u673a",
	look: "\u770b", hotel: "\u9152\u5e97",
};

test("search: words in any order, the rare one first, Chinese without spaces, one character, mixed scripts", () => {
	const said = ["The hotel is Nakanoshima, code QX7", ZH.threeNights, "another hotel question", "hotel again", ZH.teaOrCoffee, `${ZH.look}QX9${ZH.hotel}`].map((text) => ({ from: "they", text }));
	const best = (q: string) => search(said, q)[0]?.text;
	assert.equal(best("nakanoshima hotel"), said[0]!.text); assert.equal(best("hotel code"), said[0]!.text); assert.equal(best(ZH.howManyNights), said[1]!.text);
	assert.equal(best(ZH.tea), said[4]!.text); assert.equal(best("qx9"), said[5]!.text); assert.equal(best(ZH.plane), undefined);
	assert.deepEqual(words(`${ZH.look}QX9${ZH.hotel}`), [ZH.look, "qx9", ZH.hotel]);
});

test("the part of a long text that was asked about is shown, not its beginning", () => {
	assert.equal(around("short", "x", 10), "short"); assert.equal(search([], "x").length, 0);
	// In Chinese, as escapes: "The door's code is 4711." among other talk, asked for as "door code".
	const other = "\u65e0\u5173\u7684\u8bdd\u3002".repeat(200); assert.match(around(`${other}\u95e8\u7684\u5bc6\u7801\u662f\u56db\u4e03\u4e00\u4e00\u3002${other}`, "\u95e8\u5bc6\u7801", 60), /\u5bc6\u7801\u662f\u56db\u4e03\u4e00\u4e00/);
});
