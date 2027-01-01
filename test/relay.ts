// The relay as it runs at Cloudflare, here in memory, and behind it an Apple that only writes down what it is sent.
import http from "node:http";
import { createDecipheriv, generateKeyPairSync } from "node:crypto";
import worker, { Phone, type Env } from "../services/push-relay/worker.ts";

export interface Pushed { readonly token: string; readonly headers: http.IncomingHttpHeaders; readonly aps: { readonly alert: { readonly title: string; readonly body: string }; readonly sound?: string; readonly "interruption-level"?: string; readonly [k: string]: unknown }; readonly k: { readonly v: number; readonly n: string; readonly c: string } }
const listening = async (server: http.Server): Promise<string> => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); return `http://127.0.0.1:${(server.address() as { port: number }).port}`; };
export const tokenOf = (n: number): string => n.toString(16).padStart(64, "0");

export async function relay() {
	const pushed: Pushed[] = [], objects = new Map<string, { readonly is: Phone; readonly kept: Map<string, unknown>; alarm: number; writes: number }>(), { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
	/** What Apple answers, and what it does before that. A relay that is `off` answers nothing. */
	const of = { apple: { status: 200, reason: "" }, before: async (): Promise<void> => {}, off: false, broken: false };
	const apple = http.createServer(async (req, res) => {
		let body = ""; for await (const c of req) body += c;
		await of.before(); pushed.push({ token: req.url!.split("/").at(-1)!, headers: req.headers, ...JSON.parse(body) as Pick<Pushed, "aps" | "k"> });
		res.writeHead(of.apple.status).end(of.apple.reason && JSON.stringify({ reason: of.apple.reason }));
	});
	const env: Env = {
		APNS_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString(), APNS_KEY_ID: "KEY", APNS_TEAM_ID: "TEAM", APNS_TOPIC: "app.oohki.ios", APNS_ORIGIN: await listening(apple),
		PHONES: {
			idFromName: (name) => name,
			get: (id) => {
				const name = id as string, kept = new Map<string, unknown>();
				if (!objects.has(name)) { const o = { kept, alarm: 0, writes: 0 }; objects.set(name, Object.assign(o, { is: new Phone({ storage: { get: async (k) => structuredClone(kept.get(k)), put: async (k, v) => { if (of.broken) throw new Error("no room"); o.writes++; kept.set(k, structuredClone(v)); }, deleteAll: async () => { kept.clear(); }, setAlarm: async (at) => { o.alarm = at; } } }, env) })); }
				return objects.get(name)!.is;
			},
		},
	};
	const server = http.createServer(async (req, res) => {
		if (of.off) { res.destroy(); return; }
		let body = ""; for await (const c of req) body += c;
		const back = await worker.fetch(new Request(`https://relay.test${req.url}`, { method: req.method!, headers: { ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}), "cf-connecting-ip": "203.0.113.7" }, ...(body ? { body } : {}) }), env);
		res.writeHead(back.status, Object.fromEntries(back.headers)).end(await back.text());
	});
	const at = await listening(server);
	return { at, pushed, objects, of, publicKey, close: () => { for (const s of [server, apple]) { s.closeAllConnections(); s.close(); } } };
}

/** As the phone does it, with its key. */
export function opened({ k }: Pick<Pushed, "k">, key: string): { kind: string; n: number; count: number; id: string; bot: string; line?: number; title: string; body: string } {
	const all = Buffer.from(k.c, "base64url"), open = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64url"), Buffer.from(k.n, "base64url")).setAAD(Buffer.from("oohki-notice/1")).setAuthTag(all.subarray(-16));
	return JSON.parse(Buffer.concat([open.update(all.subarray(0, -16)), open.final()]).toString()) as ReturnType<typeof opened>;
}
