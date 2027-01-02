// A page without a browser: what the real one sends and hears.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { TestContext } from "node:test";
import type { Answers, LiveEvent, PageChat, PageTeam, PageTurn, Requests } from "../../src/app/api.ts";
import { KeysUntilExit, type Keys } from "../../src/app/keys.ts";
import { Oohki } from "../../src/app/oohki.ts";
import { serve, type Served } from "../../src/app/server.ts";
import { gathered, whole } from "../../src/web/heard.ts";
import { newHome, until } from "../bot/scripted.ts";

/** A model service that speaks OpenAI's API and wants one key, or null: none. Everything it hears is kept. */
export async function service(key: string | null, answer: (messages: { role: string; content: unknown }[], tools: string) => string | { tool: string; input: object } | { tool: string; input: object }[]) {
	let refused = false; const says: { lists: object[]; used?: object; /** It takes no pictures. */ blind?: boolean; /** Anybody may see its models. */ open?: boolean } = { lists: [{ id: "small" }, { id: "large", context_length: 50_000 }] }, heard: { url: string; key: string | undefined; headers: http.IncomingHttpHeaders; body: string }[] = [];
	const server = http.createServer(async (req, res) => {
		const one = { url: req.url!, key: req.headers.authorization, headers: req.headers, body: "" }; heard.push(one);
		let body = ""; for await (const c of req) body += c; one.body = body;
		if (says.open && req.url!.endsWith("/models")) { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: says.lists })); return; }
		if (refused || key !== null && req.headers.authorization !== `Bearer ${key}`) { res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: `Incorrect API key provided: ${String(req.headers.authorization).slice(7)}.` } })); return; }
		if (req.url!.endsWith("/models")) { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: says.lists })); return; }
		if (says.blind && body.includes('"image_url"')) { res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: "unknown variant `image_url`, expected `text`" } })); return; }
		if (!JSON.parse(body).messages) { res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: "messages: field required" } })); return; }
		if (req.url!.endsWith("/messages")) {
			// In Anthropic's way, and in words only.
			const part = (type: string, more: object): void => { res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`); };
			res.writeHead(200, { "content-type": "text/event-stream" }); part("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 0 } } });
			part("content_block_start", { index: 0, content_block: { type: "text", text: "" } }); part("content_block_delta", { index: 0, delta: { type: "text_delta", text: String(answer(JSON.parse(body).messages, "")) } }); part("content_block_stop", { index: 0 });
			part("message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }); part("message_stop", {}); res.end(); return;
		}
		const given = JSON.parse(body), does = answer(given.messages, JSON.stringify(given.tools ?? [])), send = (delta: object, finish: string | null = null) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: "small", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
		res.writeHead(200, { "content-type": "text/event-stream" });
		if (typeof does === "string") { send({ role: "assistant", content: does }); send({}, "stop"); }
		else { send({ role: "assistant", tool_calls: [does].flat().map(({ tool, input }, index) => ({ index, id: `c${heard.length}${index ? `-${index}` : ""}`, type: "function", function: { name: tool, arguments: JSON.stringify(input) } })) }); send({}, "tool_calls"); }
		if (says.used) res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: "small", choices: [], usage: says.used })}\n\n`);
		res.end("data: [DONE]\n\n");
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	return { at: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`, heard, /** Its models, and what it says each answer took. */ says, refuse: () => { refused = true; }, close: () => { server.closeAllConnections(); server.close(); } };
}

/** A service on the web is answered by a stand-in on this computer. */
export const standsFor = (t: TestContext, web: string, at: string): void => { const real = globalThis.fetch; t.mock.method(globalThis, "fetch", (async (to: string | URL | Request, how?: RequestInit) => real(to instanceof Request ? to : String(to).startsWith(web) ? at + String(to).slice(web.length) : to, how)) as typeof fetch); };

export interface Page {
	readonly turns: Map<number, PageTurn>;
	readonly events: LiveEvent[];
	readonly state: () => Extract<LiveEvent, { type: "state" }>;
	readonly close: () => void;
}
/** What the page has of a team's chat after all it was told: of the first one, if none is named. */
export const chatOf = ({ events }: Page, team = "oohki"): PageChat => events.reduce<readonly PageTeam[]>(gathered, []).find((x) => x.id === team)!.chat;
export async function open(url: string, token: string): Promise<Page> {
	const turns = new Map<number, PageTurn>(), events: LiveEvent[] = [], stop = new AbortController();
	const res = await fetch(`${url}api/live`, { headers: { authorization: `Bearer ${token}` }, signal: stop.signal });
	if (!res.ok) throw new Error(`live: ${res.status}`);
	void (async () => {
		let rest = "";
		for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) {
			const parts = (rest + chunk).split("\n\n"); rest = parts.pop()!;
			for (const p of parts) {
				const e = JSON.parse(p.slice(6)) as LiveEvent; events.push(e);
				if (e.type === "state") { turns.clear(); for (const t of e.bots.flatMap((b) => b.turns)) turns.set(t.id, t); }
				if (e.type === "turn") turns.set(e.turn.id, whole(e.turn, turns.get(e.turn.id)));
				if (e.type === "gone") turns.delete(e.id);
			}
		}
	})().catch(() => {});
	await until(() => events.length);
	return { turns, events, state: () => events.findLast((e) => e.type === "state")!, close: () => stop.abort() };
}

export interface App { oohki: Oohki; served: Served; home: string; keys: Keys; ask: <K extends keyof Requests>(name: K, body: Requests[K]) => Promise<Answers[K] & { status: number; error?: { code: string; message: string } }>; page: () => Promise<Page>; close: () => Promise<void> }
/** No gh, so nobody is signed in to GitHub: the one on this computer is the owner's. */
const NOBODY = { env: { PATH: "/nowhere", SHELL: "/usr/bin/false" } };
/** No program to hand work to or to run on, unless a test brings a stand-in: the one on this computer is the owner's.
 *  `assets`: a built page, for a real browser. Without it the files hold only their names. */
export async function app({ home = newHome(), keys = new KeysUntilExit(), assets = "", port = 0, ...more }: { home?: string; keys?: Keys; assets?: string; port?: number } & Pick<ConstructorParameters<typeof Oohki>[0], "person" | "reveal" | "hosts" | "harnesses" | "runners" | "now" | "stage" | "github" | "openers" | "patience" | "way" | "relay"> = {}): Promise<App> {
	if (!assets) { assets = path.join(home, "assets"); fs.mkdirSync(assets, { recursive: true }); for (const f of ["index.html", "app.js", "app.css"]) fs.writeFileSync(path.join(assets, f), `the ${f}`); }
	const oohki = new Oohki({ home: path.join(home, "oohki"), keys, harnesses: [], runners: [], github: NOBODY, codes: (n) => `g${n}`, ...more }), served = await serve({ oohki, assets, port });
	oohki.start();
	const ask: App["ask"] = async (name, body) => {
		const res = await fetch(`${served.url}api/${name}`, { method: "POST", headers: { authorization: `Bearer ${oohki.token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
		return { status: res.status, ...await res.json() as object } as never;
	};
	return { oohki, served, home, keys, ask, page: () => open(served.url, oohki.token), close: async () => { await served.close(); await oohki.close(); } };
}

/** Connected to a stand-in service. */
export async function connected(answer: Parameters<typeof service>[1], options: Parameters<typeof app>[0] = {}) {
	const s = await service("sk-good-key-123", answer), a = await app(options);
	const c = await a.ask("connect", { source: "other", address: s.at, key: "sk-good-key-123", model: "small" });
	if (!c.ok) throw new Error(JSON.stringify(c));
	return { ...a, service: s, close: async () => { await a.close(); s.close(); } };
}
export const ended = (p: Page, id: number, state: PageTurn["state"] = "done"): Promise<PageTurn> => until(() => { const t = p.turns.get(id); return t?.state === state ? t : undefined; });
export const lastSaid = (messages: { role: string; content: unknown }[]): string => { const c = messages.findLast((m) => m.role === "user")!.content; return typeof c === "string" ? c : (c as { text?: string }[])[0]?.text ?? ""; };
export const lastIsResult = (messages: { role: string }[]): boolean => messages.at(-1)!.role === "tool";
