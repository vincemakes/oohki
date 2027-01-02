// The relay between a computer and Apple: who may send what to which phone, and what it knows of it.
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { verify } from "node:crypto";
import { relay, tokenOf } from "./relay.ts";

const secret = (n: number): string => `${n}`.padStart(43, "s"), k = { v: 1, n: "bm9uY2U", c: "c2VhbGVk" };
async function set(t: TestContext) {
	const r = await relay(); t.after(r.close);
	const ask = async (method: string, where: string, who?: string, body?: unknown): Promise<{ status: number; id?: string; error?: string }> => { const res = await fetch(`${r.at}/v1/phones${where}`, { method, headers: who ? { authorization: `Bearer ${who}` } : {}, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }); return { status: res.status, ...await res.json() as object }; };
	return { ...r, ask, know: async (n: number, who = n) => (await ask("POST", "", secret(who), { token: tokenOf(n), sandbox: true })).id!, send: (id: string, n: number, more: object = {}) => ask("POST", `/${id}/notices`, secret(n), { kind: "waits", name: "a-name", k, ...more }) };
}

test("a notice goes to Apple with words of the relay's own, what is sealed as it came, and a pass that Apple can check", async (t) => {
	const r = await set(t), id = await r.know(1); assert.match(id, /^[\w-]{22}$/);
	assert.equal((await r.send(id, 1, { k: { ...k, extra: "x" }, aps: { alert: "Say yes?" }, category: "yes" })).status, 200); const [p] = r.pushed;
	assert.equal(p!.token, tokenOf(1)); assert.deepEqual({ aps: p!.aps, k: p!.k }, { aps: { alert: { title: "Oohki", body: "A Bot needs you." }, "mutable-content": 1, sound: "default" }, k });
	assert.deepEqual(["apns-topic", "apns-push-type", "apns-priority", "apns-collapse-id"].map((h) => p!.headers[h]), ["app.oohki.ios", "alert", "10", "a-name"]); const left = Number(p!.headers["apns-expiration"]) - Date.now() / 1000; assert.ok(left > 86_000 && left <= 86_400, `${left}`);
	const [head, body, sign] = p!.headers.authorization!.slice(7).split("."); assert.deepEqual(JSON.parse(Buffer.from(head!, "base64url").toString()), { alg: "ES256", kid: "KEY" }); assert.equal((JSON.parse(Buffer.from(body!, "base64url").toString()) as { iss: string }).iss, "TEAM");
	assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), { key: r.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sign!, "base64url")));
	for (const [kind, words] of [["news", "There is something new."], ["over", "This no longer waits for you."]] as const) { await r.send(id, 1, { kind }); const last = r.pushed.at(-1)!; assert.deepEqual(last.aps, { alert: { title: "Oohki", body: words }, "mutable-content": 1, "interruption-level": "passive" }); assert.equal(last.headers["apns-priority"], "5"); }
	assert.equal(r.objects.get(`phone ${id}`)!.writes, 4, "one for each notice, and one when it was made known");
});

test("only who has the phone's secret can call it, and a phone belongs to the computer it was made known by last", async (t) => {
	const r = await set(t), id = await r.know(1);
	assert.equal((await r.ask("POST", `/${id}/notices`, undefined, {})).status, 401); assert.equal((await r.send(id, 2)).status, 401); assert.equal((await r.ask("DELETE", `/${id}`, secret(2))).status, 401); assert.equal((await r.send("nobody", 1)).status, 404);
	assert.ok(!JSON.stringify([...r.objects.get(`phone ${id}`)!.kept]).includes(secret(1)), "what it has is not enough to send");
	assert.equal(await r.know(1), id, "the same phone is the same one"); assert.equal((await r.send(id, 1)).status, 200);
	assert.equal(await r.know(1, 2), id); assert.equal((await r.send(id, 1)).status, 401, "another computer has it now"); assert.equal((await r.send(id, 2)).status, 200);
	assert.equal((await r.ask("DELETE", `/${id}`, secret(2))).status, 200); assert.equal((await r.send(id, 2)).status, 404);
});

test("what is no notice and no phone is refused before anything is kept or sent", async (t) => {
	const r = await set(t), id = await r.know(1), kept = r.objects.size;
	for (const bad of [{ token: "nope", sandbox: true }, { token: tokenOf(2) }, { token: tokenOf(2), sandbox: "yes" }, "null", "{"]) assert.equal((await r.ask("POST", "", secret(1), bad)).status, 400); assert.equal(r.objects.size, kept);
	for (const bad of [{ kind: "constructor" }, { kind: "yes" }, { name: "" }, { name: "x".repeat(65) }, { name: "a b" }, { k: null }, { k: { ...k, v: 2 } }, { k: { ...k, c: "x".repeat(3073) } }]) assert.equal((await r.send(id, 1, bad)).status, 400, JSON.stringify(bad).slice(0, 60));
	assert.equal((await r.send(id, 1, { more: "x".repeat(5000) })).status, 413); for (const [how, where] of [["GET", `/${id}`], ["PUT", `/${id}`], ["POST", `/${id}`], ["GET", ""]] as const) assert.equal((await r.ask(how, where, secret(1))).status, 405);
	for (const where of [`/${id}/other`, `/${id}/notices/x`, "/"]) assert.equal((await r.ask("POST", where, secret(1), {})).status, 404); assert.equal(r.pushed.length, 0);
});

test("a phone is called ten times a minute and sixty times an hour at most, also at once, and one address makes thirty known in a day", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1) }); const r = await set(t), id = await r.know(1), at = async (n: number): Promise<number> => (await Promise.all(Array.from({ length: n }, () => r.send(id, 1)))).filter((x) => x.status === 200).length;
	assert.equal(await at(12), 10); for (let i = 0; i < 5; i++) { t.mock.timers.tick(60_000); assert.equal(await at(10), 10); } t.mock.timers.tick(60_000); assert.equal(await at(1), 0, "the hour is full"); t.mock.timers.tick(3_600_000); assert.equal(await at(1), 1);
	for (let n = 2; n <= 30; n++) assert.ok(await r.know(n)); assert.equal((await r.ask("POST", "", secret(1), { token: tokenOf(31), sandbox: false })).status, 429); t.mock.timers.tick(86_400_001); assert.ok(await r.know(31));
});

test("a phone that Apple does not know any more is forgotten, as is one that nobody calls; what fails at Apple is said", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1) }); const r = await set(t), id = await r.know(1), one = r.objects.get(`phone ${id}`)!, day = 86_400_000;
	r.of.apple = { status: 500, reason: "InternalServerError" }; assert.equal((await r.send(id, 1)).status, 502); r.of.apple = { status: 400, reason: "BadCollapseId" }; assert.equal((await r.send(id, 1)).status, 502); assert.equal(one.kept.size, 2);
	r.of.apple = { status: 200, reason: "" }; t.mock.timers.tick(2 * day); assert.equal((await r.send(id, 1)).status, 200); assert.equal(one.alarm, Date.now() + 90 * day); await one.is.alarm(); assert.equal(one.kept.size, 0); assert.equal((await r.send(id, 1)).status, 404);
	for (const apple of [{ status: 410, reason: "Unregistered" }, { status: 400, reason: "BadDeviceToken" }]) { assert.equal(await r.know(1), id); r.of.apple = apple; assert.equal((await r.send(id, 1)).status, 410); assert.equal(one.kept.size, 0); }
	r.of.apple = { status: 200, reason: "" }; await r.know(1); r.of.broken = true; assert.equal((await r.send(id, 1)).status, 200, "it was sent, whether that can be written down or not");
});
