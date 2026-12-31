// The services that are known by name: what is written of them is in order, and what the person types finds the right one.
import test from "node:test";
import assert from "node:assert/strict";
import { KNOWN, lookUp } from "../../src/app/known.ts";
import { addressOf } from "../../src/app/models.ts";

const names = (typed: string): string[] => lookUp(typed).found.map((s) => s.name);

test("each has a name that can be kept, a safe address of its own, and a page for its key where it takes one", () => {
	assert.equal(new Set(KNOWN.map((s) => s.name.toLowerCase())).size, KNOWN.length); assert.equal(new Set(KNOWN.map((s) => s.address)).size, KNOWN.length);
	for (const s of KNOWN) {
		assert.ok(s.name.length <= 30, s.name); const { protocol, search } = addressOf(s.address); assert.deepEqual([protocol, search], ["https:", ""], s.name);
		if (s.key) { assert.equal(new URL(s.key.at).protocol, "https:"); assert.match(s.key.says, /\.$/); }
	}
});

test("a name is found by how it or one of its words begins, and by what else people call it", () => {
	assert.deepEqual(names("notion"), ["Notion"]); assert.deepEqual(names("  NOT "), ["Notion"]); assert.deepEqual(names("jira"), ["Atlassian"]); assert.deepEqual(names("s").sort(), ["Sentry", "Stripe", "Supabase"]);
	assert.deepEqual(names("otion"), [], "not from the middle of a word"); assert.deepEqual(names(""), []); assert.deepEqual(names("   "), []); assert.deepEqual(names("(["), []);
});

test("one that lets in only programs it knows is told by its name, and never found", () => {
	for (const s of ["Slack", "Asana", "HubSpot", "Gmail", "Google Calendar", "Google Drive"]) { assert.deepEqual(lookUp(s), { found: [], closed: [s] }); assert.ok(!KNOWN.some((k) => k.name === s)); }
	assert.deepEqual(lookUp("google").closed, ["Gmail", "Google Calendar", "Google Drive"]); assert.deepEqual(lookUp("calendar").closed, ["Google Calendar"]);
	assert.deepEqual(lookUp("s").closed, [], "a letter or two may still become something else"); assert.deepEqual(lookUp("").closed, []);
});
