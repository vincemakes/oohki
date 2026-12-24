// A Bot on Claude Code that works for long. In a file of its own, so that nothing waits for it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { brain } from "./brain.ts";

test("however many steps it takes, it is not cut off before it has said what it found", async () => {
	const b = brain(), note = path.join(b.person, "note.txt"); fs.writeFileSync(note, "x");
	const t = await b.say(`Please.\ndo: ${JSON.stringify([...Array.from({ length: 201 }, () => ({ read: note })), { says: "Found." }])}`);
	assert.deepEqual([t.state, t.steps.length, t.reply], ["done", 201, "Found."]); await b.close();
});
