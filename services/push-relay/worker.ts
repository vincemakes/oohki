// The relay that hands Oohki's notices to Apple: a Cloudflare Worker. Only it has the key that Apple asks for. It knows a phone by the
// token Apple gave that phone, and sends it something when a computer says so that has the phone's secret. What is said is sealed for
// the phone and cannot be read here. The words a phone shows when it cannot open them are written here. Nothing is logged.
//
// Each phone is a Durable Object of its own: what is known of it and how often it was called live together, and one thing happens after
// the other. Another of the same class counts what comes from one address.

interface Storage { get(key: string): Promise<unknown>; put(key: string, value: unknown): Promise<void>; deleteAll(): Promise<void>; setAlarm(at: number): Promise<void> }
interface Row { readonly token: string; readonly sandbox: boolean; /** Only what the secret can be known by. */ readonly secret: string }
/** `APNS_KEY`: the text of the .p8 file. `APNS_TOPIC`: the app's bundle id. `APNS_ORIGIN`: in tests only. */
export interface Env {
	readonly PHONES: { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } };
	readonly APNS_KEY: string; readonly APNS_KEY_ID: string; readonly APNS_TEAM_ID: string; readonly APNS_TOPIC: string; readonly APNS_ORIGIN?: string;
}

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
/** A phone that nobody has called for so long is forgotten. */
const UNUSED = 90 * DAY;
/** So many at most in this time. */
type Most = readonly (readonly [number, number])[];
const NOTICES: Most = [[MINUTE, 10], [HOUR, 60]], PHONES: Most = [[DAY, 30]];
/** What is shown unopened. Only what waits for the person makes a sound. */
const WORDS: Readonly<Record<string, string>> = { waits: "A Bot needs you.", news: "There is something new.", over: "This no longer waits for you." };

const bytes = new TextEncoder();
const text = (b: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const digest = async (s: string): Promise<string> => text(await crypto.subtle.digest("SHA-256", bytes.encode(s)));
const isWord = (v: unknown, most: number): v is string => typeof v === "string" && v.length <= most && /^[\w-]+$/.test(v);
const answer = (status: number, body: object = {}): Response => Response.json(body, { status, headers: { "cache-control": "no-store" } });
/** How long it takes does not say where they differ. */
const isSame = (a: string, b: string): boolean => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/** What shows Apple who sends. One is good for an hour, and Apple wants the same one for twenty minutes at least. */
let pass = { at: 0, for: "", jwt: "" };
async function passOf(env: Env): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	if (pass.for === env.APNS_KEY_ID && now - pass.at < 3000) return pass.jwt;
	const raw = Uint8Array.from(atob(env.APNS_KEY.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0)), part = (o: object): string => text(bytes.encode(JSON.stringify(o)));
	const key = await crypto.subtle.importKey("pkcs8", raw, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]), what = `${part({ alg: "ES256", kid: env.APNS_KEY_ID })}.${part({ iss: env.APNS_TEAM_ID, iat: now })}`;
	pass = { at: now, for: env.APNS_KEY_ID, jwt: `${what}.${text(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, bytes.encode(what)))}` };
	return pass.jwt;
}

/** What is asked of one object. */
type Asked = { readonly does: "count" } | { readonly does: "know"; readonly row: Row } | { readonly does: "forget"; readonly secret: string } | { readonly does: "send"; readonly secret: string; readonly kind: string; readonly name: string; readonly k: object };

export class Phone {
	readonly #storage: Storage;
	readonly #env: Env;
	#loaded: Promise<unknown> | undefined;
	/** When it was called in the last while. Written down once, after the call. */
	#times: number[] | undefined;
	#lives = 0;
	constructor(ctx: { readonly storage: Storage }, env: Env) { this.#storage = ctx.storage; this.#env = env; }

	async fetch(req: Request): Promise<Response> {
		const asked = await req.json() as Asked;
		if (asked.does === "count") {
			if (!await this.#may(PHONES)) return answer(429);
			await this.#storage.put("times", this.#times);
			// Of an address nothing stays longer than it has to be counted.
			await this.#storage.setAlarm(Date.now() + DAY);
			return answer(200);
		}
		if (asked.does === "know") { await this.#storage.put("row", asked.row); this.#lives = 0; await this.#live(); return answer(200); }
		const row = await this.#storage.get("row") as Row | undefined;
		if (!row) return answer(404, { error: "no_such_phone" });
		if (!isSame(asked.secret, row.secret)) return answer(401, { error: "wrong_secret" });
		if (asked.does === "forget") { await this.#storage.deleteAll(); return answer(200); }
		if (!await this.#may(NOTICES)) return answer(429, { error: "slow_down" });
		const is = await this.#push(row, asked);
		// Apple does not know this phone any more. When its app is opened it says anew how it can be called.
		if (is === 410) { await this.#storage.deleteAll(); return answer(410, { error: "gone" }); }
		// Should this fail, one call is not counted. It was sent all the same.
		await this.#storage.put("times", this.#times).catch(() => {});
		await this.#live().catch(() => {});
		return is === 200 ? answer(200) : answer(502, { error: "apple", said: is });
	}
	async alarm(): Promise<void> { await this.#storage.deleteAll(); }

	async #may(most: Most): Promise<boolean> {
		const kept = await (this.#loaded ??= this.#storage.get("times")) as number[] | undefined, now = Date.now(), longest = Math.max(...most.map(([ms]) => ms));
		this.#times = (this.#times ?? kept ?? []).filter((at) => now - at < longest);
		if (most.some(([ms, n]) => this.#times!.filter((at) => now - at < ms).length >= n)) return false;
		this.#times.push(now);
		return true;
	}
	/** While it is called it is not forgotten. That is written down once a day. */
	async #live(): Promise<void> {
		const now = Date.now();
		if (now - this.#lives < DAY) return;
		this.#lives = now;
		await this.#storage.setAlarm(now + UNUSED);
	}
	async #push({ token, sandbox }: Row, { kind, name, k }: { readonly kind: string; readonly name: string; readonly k: object }): Promise<number> {
		const loud = kind === "waits", res = await fetch(`${this.#env.APNS_ORIGIN ?? `https://api.${sandbox ? "sandbox." : ""}push.apple.com`}/3/device/${token}`, {
			method: "POST",
			headers: { authorization: `bearer ${await passOf(this.#env)}`, "content-type": "application/json", "apns-topic": this.#env.APNS_TOPIC, "apns-push-type": "alert", "apns-priority": loud ? "10" : "5", "apns-collapse-id": name, "apns-expiration": String(Math.floor((Date.now() + DAY) / 1000)) },
			body: JSON.stringify({ aps: { alert: { title: "Oohki", body: WORDS[kind] }, "mutable-content": 1, ...(loud ? { sound: "default" } : { "interruption-level": "passive" }) }, k }),
		}), why = await res.text();
		return res.status === 400 && why.includes("BadDeviceToken") ? 410 : res.status;
	}
}

export default {
	async fetch(req: Request, env: Env): Promise<Response> {
		const [version, phones, id, notices, ...more] = new URL(req.url).pathname.split("/").slice(1), secret = /^Bearer ([\w-]{43,64})$/.exec(req.headers.get("authorization") ?? "")?.[1];
		const ask = (whom: string, what: Asked): Promise<Response> => env.PHONES.get(env.PHONES.idFromName(whom)).fetch(new Request("https://phone/", { method: "POST", body: JSON.stringify(what) }));
		if (version !== "v1" || phones !== "phones" || more.length || id !== undefined && !isWord(id, 32) || notices !== undefined && notices !== "notices") return answer(404, { error: "not_found" });
		if (!secret) return answer(401, { error: "wrong_secret" });
		if (req.method === "DELETE" && id && !notices) return ask(`phone ${id}`, { does: "forget", secret: await digest(secret) });
		if (req.method !== "POST" || id && !notices) return answer(405, { error: "not_so" });
		const body = await req.text();
		if (body.length > 4096) return answer(413, { error: "too_large" });
		const given = ((): Record<string, unknown> => { try { return JSON.parse(body) as Record<string, unknown> ?? {}; } catch { return {}; } })();
		if (!id) {
			const { token, sandbox } = given;
			if (typeof token !== "string" || !/^[0-9a-f]{64,200}$/.test(token) || typeof sandbox !== "boolean") return answer(400, { error: "bad_request" });
			const from = await ask(`address ${req.headers.get("cf-connecting-ip")}`, { does: "count" });
			if (!from.ok) return answer(429, { error: "slow_down" });
			// The same phone is the same one here. It belongs to one computer: to the one that it has told its token last.
			const its = (await digest(`${sandbox} ${token}`)).slice(0, 22);
			await ask(`phone ${its}`, { does: "know", row: { token, sandbox, secret: await digest(secret) } });
			return answer(200, { id: its });
		}
		const { kind, name, k } = given, { v, n, c } = (k ?? {}) as Record<string, unknown>;
		if (typeof kind !== "string" || !Object.hasOwn(WORDS, kind) || !isWord(name, 64) || v !== 1 || !isWord(n, 16) || !isWord(c, 3072)) return answer(400, { error: "bad_request" });
		return ask(`phone ${id}`, { does: "send", secret: await digest(secret), kind, name, k: { v, n, c } });
	},
};
