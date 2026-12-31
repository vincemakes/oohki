// The team chat as the page sees it: what is seen there and what is not, and that it is the same line in both places.
import test from "node:test";
import assert from "node:assert/strict";
import type { PageChat, PagePost } from "../../src/app/api.ts";
import { newHome, until } from "../bot/scripted.ts";
import { chatOf as chatIn, connected, ended, lastIsResult, lastSaid, open, type Page } from "./page.ts";

type Said = { role: string; content: unknown }[];
const does = (m: Said) => { const said = lastSaid(m), n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length; return (JSON.parse(/^do: (\[.*\])$/m.exec(said)?.[1] ?? "[]") as { tool: string; input: object }[])[n] ?? (/What the others say below/.test(said) ? "All is there." : `did: ${said.split("\n")[0]}`); };
const plan = (...calls: object[]) => `do: ${JSON.stringify(calls)}`, LOOK = { tool: "read_file", input: { path: newHome() } };
const shown = ({ posts }: PageChat): string[] => posts.map((p: PagePost) => p.kind === "said" ? `person to ${p.to.map((x) => x.name).join("+")}: ${p.text.split("\n")[0]}` : p.kind === "answer" ? `${p.by.name}: ${p.text}` : p.kind === "ended" ? `ended ${p.end.title} ${p.end.state}` : p.kind === "begun" ? `${p.by.name} began ${p.title}` : `${p.by.map((b) => b.name).join("+")}: ${p.done} done, ${p.left} not`);
const chatOf = (p: Page): PageChat => chatIn(p, "nest");
/** A team of its own, and what is asked goes there: Oohki's own Bots have no chat. */
const team = async (answer: Parameters<typeof connected>[0] = does) => {
	const x = await connected(answer), a: typeof x = { ...x, ask: ((name: string, body: object) => x.ask(name as "post", { ...(["post", "posts", "hire"].includes(name) ? { team: "nest" } : name === "say" ? { bot: "nest" } : {}), ...body } as { text: string })) as typeof x.ask };
	await a.ask("team", { name: "Home", chief: "Nest", colour: "green" }); await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" }); await a.ask("hire", { name: "Writer", does: "writes", colour: "coral" }); return { a, p: await a.page() };
};

test("what is said there, answered and reported is sent once and in its order, and a page that is opened later sees the same", async () => {
	const { a, p } = await team(), { ids } = await a.ask("post", { text: "@Builder @Writer Hello." }); assert.equal(ids.length, 2); for (const id of ids) assert.equal((await ended(p, id)).chat, true);
	await a.ask("post", { text: `Go on.\n${plan({ tool: "give_task", input: { to: "Writer", title: "Slogan", task: "A slogan." } })}` }); await until(() => shown(chatOf(p)).at(-1) === "Nest: All is there."); const seen = shown(chatOf(p)); assert.equal(seen[0], "person to Builder+Writer: @Builder @Writer Hello."); assert.deepEqual(seen.slice(1, 3).sort(), ["Builder: did: @Builder @Writer Hello.", "Writer: did: @Builder @Writer Hello."]);
	assert.deepEqual(seen.slice(3).sort(), ["Nest: All is there.", "Nest: did: Go on.", "Writer: 1 done, 0 not", "person to Nest: Go on."]);
	const { id } = await a.ask("say", { bot: "builder", text: "To you alone." }); assert.equal((await ended(p, id)).chat, undefined); const later = await a.page(); assert.deepEqual(chatOf(later).posts.map((x) => x.id), chatOf(p).posts.map((x) => x.id)); assert.doesNotMatch(JSON.stringify(chatOf(later)), /alone/); assert.equal((await a.ask("post", { text: "  " })).status, 400); assert.equal((await a.ask("post", { text: "x", goal: "1" as never })).status, 400); await a.close();
});

test("what is done between two things said is one post that grows, however much it is, and says what it is made of when asked", async () => {
	const { a, p } = await team(), works = () => chatOf(p).posts.flatMap((x) => x.kind === "work" ? [x] : []), give = (to: string, title: string, task = title) => ({ tool: "give_task", input: { to, title, task } }), go = async (...calls: object[]) => { await a.ask("say", { text: `More.\n${plan(...calls)}` }); await a.oohki.bots.quiet(); };
	await go(give("Writer", "One")); await until(() => works()[0]?.done === 1); const [first] = works(); await go(give("Builder", "Two"), give("Writer", "Three")); await until(() => works()[0]!.done === 3); assert.equal(chatOf(p).posts.length, 1, "nobody has said anything there"); assert.deepEqual([works()[0]!.id, works()[0]!.at, works()[0]!.by.map((b) => b.name)], [first!.id, first!.at, ["Writer", "Builder"]]); assert.ok(works()[0]!.last >= first!.last);
	await a.ask("post", { text: "@Writer Well done." }); await a.oohki.bots.quiet(); await go(give("Writer", "Four")); await until(() => works().length === 2); assert.deepEqual(chatOf(p).posts.map((x) => x.kind), ["work", "said", "answer", "work"]); assert.deepEqual(chatOf(await a.page()), chatOf(p)); const of = async (post: number) => (await a.ask("pieces", { post })).tasks;
	assert.deepEqual((await of(first!.id)).map((x) => x.title).sort(), ["One", "Three", "Two"]); assert.equal((await of(first!.id)).at(-1)!.title, "One", "the latest first"); assert.deepEqual((await of(works()[1]!.id)).map((x) => [x.title, x.name, x.state, x.says]), [["Four", "Writer", "done", undefined]]); assert.deepEqual([await of(chatOf(p).posts[1]!.id), await of(99)], [[], []]); await a.close();
});

test("a card that belongs to it is the same one in both places: whoever says yes first, it counts once", async () => {
	const { a, p } = await team(), { ids: [id] } = await a.ask("post", { text: `@Builder\n${plan(LOOK)}` }), { card } = await until(() => p.turns.get(id!)?.steps.find((s) => s.card)); assert.equal(p.turns.get(id!)!.chat, true);
	const both = await Promise.all([a.ask("answer", { bot: "builder", card: card!, yes: true }), a.ask("answer", { bot: "builder", card: card!, yes: false })]); assert.deepEqual(both.map((x) => x.ok).sort(), [false, true]); await ended(p, id!); assert.equal(chatOf(p).posts.filter((x) => x.kind === "answer").length, 1); await a.close();
});

test("taken back by one it is still for the other, by both it is gone", async () => {
	const { a, p } = await team(), wait = await Promise.all(["builder", "writer"].map((bot) => a.ask("say", { bot, text: plan(LOOK) }))); for (const { id } of wait) await ended(p, id, "waiting");
	const { ids } = await a.ask("post", { text: "@Builder @Writer Never mind." }); await until(() => chatOf(p).posts.length === 1); await a.ask("drop", { line: ids[0]! }); await until(() => shown(chatOf(p))[0] === "person to Writer: @Builder @Writer Never mind."); await a.ask("drop", { line: ids[1]! }); await until(() => !chatOf(p).posts.length); assert.deepEqual(chatOf(await a.page()), { posts: [], more: false }); await a.close();
});

test("Oohki's own Bots have none: what was said in theirs before stands with each of them, and is not marked", async () => {
	const a = await connected(does); await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" }); const p = await a.page(), { ids: [id] } = await a.ask("post", { text: "@Builder A shelf." }), end = await ended(p, id!); assert.equal("chat" in end, false); assert.deepEqual(a.oohki.page("builder", 10).turns.map((x) => [x.id, "chat" in x]), [[id, false]]); await a.close();
});

test("a long one is sent in parts, and opens at once", async () => {
	const { a } = await team(); for (let i = 0; i < 45; i++) a.oohki.bots.post(`@Writer ${i}`, undefined, "nest"); await a.oohki.bots.quiet(); const began = performance.now(), p = await open(a.served.url, a.oohki.token), took = performance.now() - began, { posts, more } = chatOf(p); assert.equal(posts.length, 40); assert.equal(more, true); assert.ok(took < 2_000, String(took));
	const before = await a.ask("posts", { before: posts[0]!.id }); assert.equal(before.posts.length, 40); assert.equal(before.posts.at(-1)!.id, posts[0]!.id - 1); assert.equal((await a.ask("posts", { before: before.posts[0]!.id })).more, false); await a.close();
});

test("who was let go is named and coloured there as before", async () => {
	const { a, p } = await team(), { ids: [id] } = await a.ask("post", { text: "@Writer A slogan." }); await ended(p, id!); assert.equal((await a.ask("dismiss", { bot: "writer" })).ok, true); const [, answer] = chatOf(await a.page()).posts; assert.ok(answer?.kind === "answer"); assert.deepEqual(answer.by, { bot: "writer", name: "Writer", colour: "coral" }); await a.close();
});

test("a run of what was asked for there is seen there with what it was; one with nothing to tell is not", async () => {
	let says = "Two new things."; const NEWS = { title: "News", task: "Look for news.", time: "09:00" };
	const { a, p } = await team((m) => lastSaid(m).includes("(schedule 1, ") ? says : lastIsResult(m) ? "It is set." : lastSaid(m).includes("every morning") ? { tool: "schedule", input: NEWS } : "ok"), { ids: [id] } = await a.ask("post", { text: "@Builder News every morning." });
	const card = (await ended(p, id!, "waiting")).steps[0]!.card!; await a.ask("answer", { bot: "builder", card, yes: true }); await a.oohki.bots.quiet(); assert.equal(a.oohki.holds("builder").times[0]!.chat, true); const run = async (): Promise<void> => { assert.equal((await a.ask("time", { bot: "builder", id: 1, what: "run" })).ok, true); await a.oohki.bots.quiet(); };
	await run(); const seen = await until(() => p.events.findLast((e) => e.type === "post" && e.post.kind === "answer" && e.post.timed)); assert.ok(seen.type === "post" && seen.post.kind === "answer"); assert.deepEqual([seen.post.text, seen.post.by.name, seen.post.timed], ["Two new things.", "Builder", { title: "News", due: null, late: false, missed: 0, quiet: false }]); assert.equal(a.oohki.show("builder", a.oohki.bots.turn(seen.post.line)!).chat, true);
	says = "NOTHING_NEW"; const before = a.oohki.bots.posts().length; await run(); assert.equal(a.oohki.bots.turns("builder").at(-1)!.reply, "NOTHING_NEW"); assert.equal(a.oohki.bots.posts().length, before); await a.close();
});
