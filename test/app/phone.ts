// A phone without a phone: a stand-in for the program that lets it in from outside, and what the app sends and hears through it.
import http from "node:http";
import type { PhoneEvent } from "../../src/app/api.ts";
import type { Way } from "../../src/app/way.ts";
import { until } from "../bot/scripted.ts";
import { app, type App } from "./page.ts";

/** Hands on whatever comes as it is, with the marks that such a program adds. */
export async function between(): Promise<{ readonly at: string; to: number; marks: Record<string, string>; readonly close: () => void }> {
	const of = { at: "", to: 0, marks: {} as Record<string, string>, close: () => { server.closeAllConnections(); server.close(); } };
	const server = http.createServer((req, res) => {
		const on = http.request({ host: "127.0.0.1", port: of.to, path: req.url, method: req.method, headers: { ...req.headers, "x-forwarded-for": "100.64.0.7", "x-forwarded-host": req.headers.host, "x-forwarded-proto": "http", ...of.marks } }, (back) => { res.writeHead(back.statusCode!, back.headers); back.pipe(res); });
		on.on("error", () => res.destroy()); res.on("close", () => on.destroy()); req.pipe(on);
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	of.at = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	return of;
}

export interface FromFar { readonly status: number; readonly error?: { readonly code: string }; readonly [k: string]: unknown }
export async function send(at: string, name: string, body: object, headers: Record<string, string> = {}): Promise<FromFar> {
	const res = await fetch(`${at}/api/${name}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
	return { status: res.status, ...await res.json() as object };
}

export interface Phone { readonly key: string; readonly ask: (name: string, body: object, headers?: Record<string, string>) => Promise<FromFar>; readonly hears: () => Promise<{ readonly events: PhoneEvent[]; /** All that came, as long as it was. */ readonly size: () => number; readonly over: () => boolean; readonly close: () => void }> }
export const codeIn = (link: string): string => link.split("#")[1]!;
export async function paired(at: string, code: string, name = "iPhone"): Promise<Phone> {
	const { key } = await send(at, "pair", { code, name }) as unknown as { key: string }, mine = { authorization: `Bearer ${key}` };
	return {
		key, ask: (what, body, headers = {}) => send(at, what, body, { ...mine, ...headers }),
		hears: async () => {
			const stop = new AbortController(), res = await fetch(`${at}/api/live`, { headers: mine, signal: stop.signal }), events: PhoneEvent[] = []; let size = 0, over = false;
			if (!res.ok) throw new Error(`live: ${res.status}`);
			void (async () => { let rest = ""; for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) { size += chunk.length; const parts = (rest + chunk).split("\n\n"); rest = parts.pop()!; for (const p of parts) if (p.startsWith("data: ")) events.push(JSON.parse(p.slice(6)) as PhoneEvent); } })().catch(() => {}).finally(() => { over = true; });
			await until(() => events.length);
			return { events, size: () => size, over: () => over, close: () => stop.abort() };
		},
	};
}

/** Oohki with the way in open, and nothing yet paired. */
export async function reachable(options: Parameters<typeof app>[0] = {}, start: (o: NonNullable<Parameters<typeof app>[0]>) => Promise<App> = app) {
	const door = await between(), a = await start({ ...options, way: async (): Promise<Way> => ({ address: door.at }) });
	door.to = Number(new URL(a.served.url).port);
	return { ...a, door, link: async () => (await a.ask("pairPhone", {})).link, close: async () => { door.close(); await a.close(); } };
}
