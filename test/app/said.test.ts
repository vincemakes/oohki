// What is said of a line and its steps, without a page.
import test from "node:test";
import assert from "node:assert/strict";
import type { PageStep, PageTurn } from "../../src/app/api.ts";
import { isLong, isTold, staysBefore } from "../../src/app/told.ts";
import { called, doing, says } from "../../src/web/said.ts";
import { t } from "../../src/web/texts.ts";

const step = (tool: string, state: PageStep["state"], more: Partial<PageStep> = {}): PageStep => ({ id: 1, tool, input: {}, state, ...more });
const line = (steps: PageStep[], more: Partial<PageTurn> = {}): PageTurn => ({ id: 1, at: 0, said: "x", state: "working", reply: "", steps, ...more });
const place = "~/Bills/a.txt", A_LOT = "The mill is cheaper. ".repeat(9);

test("a step says what has happened, and never that something was done which was not", () => {
	const read = (state: PageStep["state"], waits = false): string => says(step("read_file", state, { place }), { waits });
	assert.deepEqual([read("done"), read("running"), read("running", true), read("waiting")], ["Read ~/Bills/a.txt", "Reading ~/Bills/a.txt", "Will read ~/Bills/a.txt", "Wants to read ~/Bills/a.txt"]);
	assert.deepEqual([read("refused"), read("failed"), read("stopped")], ["Did not read ~/Bills/a.txt. You said no", "Tried to read ~/Bills/a.txt. Did not work", "Did not finish reading ~/Bills/a.txt"]); assert.match(read("unknown"), /^Tried to read .* Nobody knows/);
	assert.equal(says(step("run", "stopped", { input: { command: "sleep 30\necho x" } })), "Did not finish running sleep 30"); assert.equal(says(step("hand_over", "refused", { place: "Write it" })), "Did not hand over “Write it”. You said no"); assert.equal(says(step("unheard_of", "done")), "Used unheard_of");
	for (const tool of Object.keys(t.did)) for (const state of ["done", "running", "waiting", "refused", "failed", "stopped", "unknown"] as const) assert.match(says(step(tool, state, { place: "it" })), /^[A-Z][^]*it/, `${tool} ${state}`);
});

test("what it is at: its own words for this answer, or the step, by its short name", () => {
	const first = step("read_file", "done", { place, before: "I'll read **both** first." }), second = step("read_file", "running", { place: "~/Bills/b.txt", with: true });
	assert.equal(doing(line([])), "Thinking"); assert.equal(doing(line([first, second])), "I'll read both first"); assert.equal(doing(line([first])), "I'll read both first", "also while it thinks about what it read");
	assert.equal(doing(line([first, step("read_file", "running", { place })])), "Reading a.txt", "the words were for the answer before"); assert.equal(doing(line([first, step("read_file", "done", { place })])), "Reading a.txt");
	assert.equal(doing(line([step("read_page", "running", { place: "ferry.example/times?from=b", site: "ferry.example" })])), "Reading ferry.example"); assert.equal(doing(line([step("run", "running", { input: { command: "npm test" }, before: A_LOT })])), "Running npm test"); assert.equal(doing(line([step("xcode", "running", { input: { command: "xcodebuild test -scheme A" } })])), "Running xcodebuild test"); assert.equal(doing(line([step("xcode", "running", { input: { tests: { file: "/x/Build/Products/Diary.xctestrun", simulator: "0FF3" } } })])), "Running Diary.xctestrun"); assert.equal(doing(line([step("xcode", "running", { input: { tests: { file: "/x/Diary.xctestrun", simulator: "0FF3", only: ["DiaryTests", "UI/Opens"] } } })])), "Running DiaryTests, UI/Opens"); assert.ok(!isTold(step("xcode", "done")), "it changed nothing of theirs");
	assert.equal(doing(line([first, { ...step("read_file", "running", { place, before: "Half of it." }), id: 2 }], { meanwhile: [{ line: 2, said: "How far?", steps: 1, answer: 2 }] })), "Reading a.txt", "that was for the person");
	assert.equal(doing(line([first], { reply: "It is" })), "I'll read both first"); assert.equal(doing(line([first], { reply: A_LOT })), "Writing its answer"); assert.equal(doing(line([first], { trying: "busy" })), t.trying);
});

test("and that is never longer than a few words", () => {
	const at = (steps: PageStep[]): string => doing(line(steps)), run = (command: string): string => at([step("run", "running", { input: { command } })]);
	assert.equal(at([step("read_file", "running", { place, before: "I'll look at the bills. Then I add them up and compare them with last year." })]), "I'll look at the bills"); assert.equal(at([step("read_file", "running", { place, before: "I'll look at every one of the bills that came in since last year" })]), "Reading a.txt");
	assert.equal(at([step("search_web", "running", { input: { query: "how much does a small hotel by the lake cost" } })]), "Searching the web for how much\u2026"); assert.equal(at([step("read_file", "running", { place: `~/${"\u6e38\u620f".repeat(9)}` })]), `Reading ${"\u6e38\u620f".repeat(3)}\u6e38\u2026`);
	assert.deepEqual([run("cd ~/games && CI=1 npm test -- --run"), run("npm run build"), run("python3 -c 'print(1)'"), run("/opt/bin/node ~/x/tools/look.ts --all"), run("mkdir -p a; for f in *; do sips -z 1 1 $f; done")], ["Running npm test", "Running npm run build", "Running python3", "Running node look.ts", "Running sips"]); assert.equal(called(""), "");
});

test("the conversation holds what asks, what has come of it, and what may be the answer", () => {
	for (const s of [step("read_file", "waiting", { card: "c" }), step("write_file", "done", { place }), step("remember", "done", { memory: { undone: false, undoable: true, added: "x" } }), step("hand_over", "done"), step("run", "unknown"), step("run", "done", { input: { changes: ["/x/Bills"] } })]) assert.equal(isTold(s), true, `${s.tool} ${s.state}`);
	for (const s of [step("read_file", "done", { place }), step("run", "failed"), step("write_file", "refused"), step("read_page", "running"), step("recall", "done")]) assert.equal(isTold(s), false, `${s.tool} ${s.state}`);
	assert.deepEqual([staysBefore(step("run", "done", { before: "Let me add that up." })), staysBefore(step("write_file", "done", { before: "I'll write it down." })), staysBefore(step("run", "done")), staysBefore(step("run", "done", { before: A_LOT })), staysBefore(step("remember", "done", { before: "It is the mill." })), staysBefore(step("run", "waiting", { card: "c", before: "I need this." }))], [false, false, false, true, true, false], "what is said does not go away again with a yes");
	assert.equal(isLong("One line."), false); assert.equal(isLong("One line.\n\nAnd another."), true); assert.equal(isLong("\u6211".repeat(60)), true, "sixty letters of this kind are a paragraph"); assert.equal(isLong("\u6211".repeat(30)), false);
});
