// The page's server. It answers this computer only, and only to who holds the token: other pages in the same browser, and
// other programs that can open a port, are strangers.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Answers, LiveEvent, PageTurn, Requests } from "./api.ts";
import { ModelError, pageSources } from "./models.ts";
import type { Oohki } from "./oohki.ts";

const PAGE = 40;
const BODY = 1 << 20;
/** The page is told of a line at most this often, however fast the model writes. */
const EVERY_MS = 40;

const FILES: Readonly<Record<string, readonly [file: string, type: string]>> = {
	"/": ["index.html", "text/html; charset=utf-8"], "/app.js": ["app.js", "text/javascript; charset=utf-8"], "/app.css": ["app.css", "text/css; charset=utf-8"],
};
const HEADERS = {
	// No inline script, no other origin, no picture from elsewhere: whatever a model writes, the page cannot be made to call out.
	"content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	"x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", "cross-origin-resource-policy": "same-origin",
};

class Refused extends Error {
	readonly status: number;
	readonly code: string;
	constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

const text = (v: unknown): string => { if (typeof v !== "string") throw new Refused(400, "bad_request", "text expected"); return v; };
const maybe = (v: unknown): string | undefined => v === undefined || v === null || v === "" ? undefined : text(v);
const number = (v: unknown): number => { if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new Refused(400, "bad_request", "a number expected"); return v; };

type Handlers = { readonly [K in keyof Requests]: (body: { readonly [F in keyof Requests[K]]: unknown }) => Answers[K] | Promise<Answers[K]> };

export interface Served { readonly url: string; readonly close: () => Promise<void> }

export async function serve({ oohki, assets, port = 0 }: { readonly oohki: Oohki; readonly assets: string; readonly port?: number }): Promise<Served> {
	const { bots, bot } = oohki, digest = (s: string) => createHash("sha256").update(s).digest(), expected = digest(`Bearer ${oohki.token}`);
	const live = new Set<Live>();

	const handlers: Handlers = {
		say: ({ text: t }) => { const line = text(t); if (!line.trim()) throw new Refused(400, "bad_request", "nothing in this line"); return { id: bots.say(bot, line) }; },
		answer: async ({ card, yes }) => { if (typeof yes !== "boolean") throw new Refused(400, "bad_request", "yes or no expected"); return { ok: await bots.answer(bot, text(card), yes) }; },
		stop: async ({ line }) => ({ ok: await bots.stop(bot, number(line)) }),
		drop: ({ line }) => ({ ok: bots.drop(number(line)) }),
		retry: () => { bots.retry(bot); return { ok: true }; },
		undo: ({ line, execution }) => { const ok = bots.undoMemory(text(execution)); for (const l of live) l.changed(number(line)); return { ok }; },
		close: ({ line, folder }) => { const ok = bots.closeFolder(bot, text(folder)); for (const l of live) l.changed(number(line)); return { ok }; },
		files: () => { oohki.reveal?.(bots.filesOf(bot)); return { ok: oohki.reveal !== undefined }; },
		models: async ({ source, address, key }) => ({ models: await oohki.models(text(source), maybe(address), maybe(key)) }),
		connect: async ({ source, address, key, model }) => {
			await oohki.connect(text(source), maybe(address), maybe(key), text(model));
			for (const l of live) l.send({ type: "model", model: oohki.model! });
			return { ok: true };
		},
		older: ({ before }) => oohki.page(PAGE, number(before)),
	};

	/** One open page. Changed lines are collected and sent as they are at that moment; a page that reads slowly gets fewer, not stale ones. */
	class Live {
		readonly #res: http.ServerResponse;
		readonly #dirty = new Set<number>();
		#timer: NodeJS.Timeout | null = null;
		#full = false;
		/** Per line what was last said about its steps in memory. One such step changes what can be undone in others. */
		readonly #memory = new Map<number, string>();
		constructor(res: http.ServerResponse) {
			this.#res = res;
			res.on("drain", () => { this.#full = false; this.#flush(); });
			const page = oohki.page(PAGE);
			for (const t of page.turns) this.#noteMemory(t);
			this.send({ type: "state", name: oohki.name, model: oohki.model, sources: pageSources(), keysLast: oohki.keysLast, canReveal: oohki.reveal !== undefined, ...page });
		}
		#noteMemory(turn: PageTurn): boolean {
			const now = JSON.stringify(turn.steps.flatMap((s) => s.memory ?? [])), before = this.#memory.get(turn.id) ?? "[]";
			if (now !== "[]") this.#memory.set(turn.id, now);
			return now !== before;
		}
		send(event: LiveEvent): void { if (!this.#res.writableEnded && !this.#res.write(`data: ${JSON.stringify(event)}\n\n`)) this.#full = true; }
		changed(line: number): void {
			if (bots.botOf(line) !== bot) return;
			this.#dirty.add(line);
			this.#timer ??= setTimeout(() => { this.#timer = null; this.#flush(); }, EVERY_MS);
		}
		#flush(): void {
			if (this.#full || this.#res.writableEnded) return;
			const changed = [...this.#dirty];
			this.#dirty.clear();
			let memory = false;
			for (const id of changed) {
				const found = bots.turn(id), turn = found && oohki.show(found);
				if (turn ? this.#noteMemory(turn) : this.#memory.delete(id)) memory = true;
				this.send(turn ? { type: "turn", turn } : { type: "gone", id });
			}
			if (memory) for (const id of this.#memory.keys()) {
				const found = bots.turn(id), turn = found && oohki.show(found);
				if (turn && this.#noteMemory(turn)) this.send({ type: "turn", turn });
			}
		}
		end(): void { if (this.#timer) clearTimeout(this.#timer); this.#res.end(); }
	}
	const unwatch = bots.watch((line) => { for (const l of live) l.changed(line); });

	const answer = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
		const own = `127.0.0.1:${(server.address() as { port: number }).port}`, hosts = [own, own.replace("127.0.0.1", "localhost")];
		// A stranger's domain can be made to point at 127.0.0.1; the browser then still names the domain here.
		if (!hosts.includes(req.headers.host ?? "")) throw new Refused(403, "stranger", "not this address");
		if (req.headers.origin !== undefined && !hosts.some((h) => req.headers.origin === `http://${h}`)) throw new Refused(403, "stranger", "not this page");
		const where = new URL(req.url ?? "/", `http://${own}`).pathname, file = FILES[where];
		if (file && (req.method === "GET" || req.method === "HEAD")) {
			res.writeHead(200, { ...HEADERS, "content-type": file[1] });
			res.end(req.method === "HEAD" ? undefined : fs.readFileSync(path.join(assets, file[0])));
			return;
		}
		if (!where.startsWith("/api/")) throw new Refused(404, "not_found", "nothing here");
		if (where === "/api/prove" && req.method === "GET") {
			// Shows a page that this is the server its token is from, before the page sends the token.
			const nonce = new URL(req.url!, `http://${own}`).searchParams.get("nonce") ?? "";
			if (!/^[\w-]{16,64}$/.test(nonce)) throw new Refused(400, "bad_request", "a nonce expected");
			res.writeHead(200, { ...HEADERS, "content-type": "application/json" });
			res.end(JSON.stringify({ proof: createHmac("sha256", oohki.token).update(nonce).digest("hex") }));
			return;
		}
		if (!timingSafeEqual(digest(req.headers.authorization ?? ""), expected)) throw new Refused(401, "no_token", "Open Oohki with the address it printed when it started.");
		const name = where.slice(5);
		if (name === "live" && req.method === "GET") {
			res.writeHead(200, { ...HEADERS, "content-type": "text/event-stream; charset=utf-8" });
			const l = new Live(res);
			live.add(l);
			res.on("close", () => { live.delete(l); l.end(); });
			return;
		}
		if (req.method !== "POST" || !Object.hasOwn(handlers, name)) throw new Refused(404, "not_found", "nothing here");
		if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new Refused(415, "bad_request", "JSON expected");
		const chunks: Buffer[] = [];
		let size = 0;
		// Read to its end even when it is too long, or the browser sees a broken connection instead of the reason.
		for await (const c of req as AsyncIterable<Buffer>) { if ((size += c.length) <= BODY) chunks.push(c); else if (size > 64 * BODY) break; }
		if (size > BODY) throw new Refused(413, "too_long", "This is too long for one line.");
		let body: unknown;
		try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new Refused(400, "bad_request", "JSON expected"); }
		if (typeof body !== "object" || body === null) throw new Refused(400, "bad_request", "JSON expected");
		const result = await (handlers[name as keyof Handlers] as (b: object) => unknown)(body);
		res.writeHead(200, { ...HEADERS, "content-type": "application/json" });
		res.end(JSON.stringify(result));
	};

	const server = http.createServer((req, res) => {
		answer(req, res).catch((e: unknown) => {
			const { status, code } = e instanceof Refused ? e : e instanceof ModelError ? { status: 422, code: e.code } : { status: 500, code: "internal" };
			if (status === 500) console.error(e);
			if (res.headersSent) { res.end(); return; }
			// What is left of a refused upload is not read.
			res.writeHead(status, { ...HEADERS, "content-type": "application/json", connection: "close" });
			res.end(JSON.stringify({ error: { code, message: e instanceof Error ? e.message : String(e) } }));
		});
	});
	await new Promise<void>((ok, failed) => { server.once("error", failed); server.listen(port, "127.0.0.1", ok); });
	return {
		url: `http://127.0.0.1:${(server.address() as { port: number }).port}/`,
		close: async () => { unwatch(); for (const l of live) l.end(); server.closeAllConnections(); await new Promise((r) => server.close(r)); },
	};
}
