// One connection to a service that speaks the Model Context Protocol: over the web, or to a program on this computer. What comes
// from there is somebody else's text: it is measured before it is read, and nothing that it asks of Oohki is done.
import { Client, parseJSONRPCMessage, StreamableHTTPClientTransport, SdkError, SdkErrorCode, SdkHttpError, ProtocolError, extractWWWAuthenticateParams, type FetchLike, type JSONRPCMessage, type Transport } from "@modelcontextprotocol/client";
import pkg from "../../package.json" with { type: "json" };
import { guarded, masked, type Guarded } from "../harness/process.ts";
import { isNear } from "./models.ts";

/** `code`: `sign`, the person has to sign in; `auth`, the key was refused; `lost`, it did not know this connection any more, so
 *  nothing was done; `stopped`; or what is in the message. */
export class ServiceError extends Error {
	readonly code: string;
	/** Where to sign in, by its own word. */
	readonly door: Door | undefined;
	constructor(code: string, message: string, door?: Door) { super(message); this.name = "ServiceError"; this.code = code; this.door = door; }
}
export interface Door { readonly resourceMetadataUrl?: URL; readonly scope?: string }

/** `reads`: it says that it only reads. Whoever says nothing about it, or both, changes something. */
export interface ServiceTool { readonly name: string; readonly description: string; readonly input: Readonly<Record<string, unknown>>; readonly reads: boolean }
export interface Link {
	readonly tools: (ms: number) => Promise<ServiceTool[]>;
	readonly call: (tool: string, input: object, ms: number, signal?: AbortSignal) => Promise<{ readonly text: string; readonly failed: boolean }>;
	readonly close: () => Promise<void>;
	/** Told when it has ended by itself. */
	readonly over: Promise<void>;
}
/** By which the person is known there. `renew`: gets another one; without it a refusal is final. */
export interface Pass { readonly now: () => string | undefined; readonly renew?: ((door: Door) => Promise<void>) | undefined }
export type To = { readonly address: string; readonly pass: Pass } | { readonly command: string; readonly env: Record<string, string>; readonly cwd: string };

/** So much of one answer is read, and so many tools are looked at. */
const MOST = 16e6, TOOLS = 500;

/** Whether what a service says may lead there. One on the web has no business on this computer or in the person's network. */
export const mayAsk = (service: URL, to: URL): boolean => isNear(to.hostname) ? isNear(service.hostname) && /^https?:$/.test(to.protocol) : to.protocol === "https:";

/** Each step on the way is looked at. What was sent somewhere is not sent on. */
async function go(service: URL, to: URL, how: RequestInit, left = 5): Promise<Response> {
	if (!mayAsk(service, to)) throw new ServiceError("unreachable", "It leads to an address that Oohki does not go to.");
	const res = await fetch(to, { redirect: "manual", ...how }), on = res.headers.get("location");
	return how.redirect === undefined && res.status >= 300 && res.status < 400 && on !== null && left && (how.method ?? "GET") === "GET" ? go(service, new URL(on, to), how, left - 1) : res;
}
export const measured = (service: URL): FetchLike => async (to, how) => {
	const res = await go(service, new URL(to), { signal: AbortSignal.timeout(20_000), ...how }), { status, statusText, headers } = res;
	if (!res.body) return res;
	let size = 0;
	return new Response(res.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(part, to) { if ((size += part.length) > MOST) to.error(new Error("too much")); else to.enqueue(part); } })), { status, statusText, headers });
};

/** A program that speaks in lines. */
class Program implements Transport {
	onmessage?: NonNullable<Transport["onmessage"]>;
	onclose?: () => void;
	readonly #with: Extract<To, { command: string }>;
	#run: Guarded | undefined;
	/** Why it is over, as far as it said. */
	said = "";
	constructor(to: Extract<To, { command: string }>) { this.#with = to; }
	async start(): Promise<void> {
		const { command, cwd, env } = this.#with;
		this.#run = guarded("/bin/sh", ["-c", command], { cwd, env, most: MOST, hear: (m) => { let known: JSONRPCMessage; try { known = parseJSONRPCMessage(m); } catch { return; } this.onmessage?.(known); } });
		void this.#run.over.then(({ complained, why }) => { this.said = why ?? masked(complained).trim().split("\n").slice(-3).join("\n").slice(-600); this.onclose?.(); });
	}
	async send(message: JSONRPCMessage): Promise<void> { this.#run!.send(message); }
	async close(): Promise<void> { this.#run?.end(); await this.#run?.over; }
}

function web(address: URL, pass: Pass): Transport {
	const sentWith = new WeakMap<Response, string | null>(), go = measured(address);
	return new StreamableHTTPClientTransport(address, {
		fetch: async (to, how) => { const res = await go(to, how); sentWith.set(res, new Headers(how?.headers).get("authorization")); return res; },
		authProvider: {
			token: async () => pass.now(),
			onUnauthorized: async ({ response }) => {
				const now = pass.now(), door = extractWWWAuthenticateParams(response);
				// Another request has got a new one meanwhile. To renew twice with the same paper looks like theft to some.
				if (now !== undefined && sentWith.get(response) !== `Bearer ${now}`) return;
				if (!pass.renew) throw new ServiceError("auth", "The key was refused.");
				await pass.renew(door);
			},
		},
	});
}

const NOT_ONE = "What answers there does not speak the Model Context Protocol, or not as it should.";
function trouble(e: unknown, program?: Program): ServiceError {
	if (e instanceof ServiceError) return e;
	if (e instanceof SdkHttpError) {
		const { status } = e;
		return status === 401 ? new ServiceError("sign", "It does not know you any more. Sign in again.") : status === 404 || status === 400 && /session|initiali[sz]ed/i.test(e.message) ? new ServiceError("lost", "Nothing of this kind is at this address.")
			: new ServiceError("unreachable", status === 403 ? "It does not let you in (error 403)." : status !== undefined ? `It answered with error ${status}.` : NOT_ONE);
	}
	if (e instanceof SdkError && e.code === SdkErrorCode.RequestTimeout) return new ServiceError("silent", "It does not answer.");
	if (program && e instanceof SdkError && (e.code === SdkErrorCode.ConnectionClosed || e.code === SdkErrorCode.NotConnected)) return new ServiceError("ended", ["The program has ended.", program.said].filter(Boolean).join(" It said: "));
	if (e instanceof ProtocolError) return new ServiceError("refused", e.message.slice(0, 1_000));
	if (e instanceof TypeError || e instanceof Error && e.cause instanceof TypeError || e instanceof SdkError && e.code === SdkErrorCode.ConnectionClosed) return new ServiceError("gone", "Nothing answers there.");
	return new ServiceError("nonsense", NOT_ONE);
}

export async function open(to: To, ms: number): Promise<Link> {
	const program = "command" in to ? new Program(to) : undefined, transport = program ?? web(new URL((to as { address: string }).address), (to as { pass: Pass }).pass);
	// It is offered nothing: no questions to the person, no use of the model, no folders.
	const client = new Client({ name: "Oohki", version: pkg.version }, { logger: {}, listMaxPages: 40 });
	let ended = (): void => {}; const over = new Promise<void>((r) => { ended = r; });
	client.onclose = () => ended();
	const close = async (): Promise<void> => { await client.close().catch(() => {}); };
	try { await client.connect(transport, { timeout: ms }); } catch (e) { await close(); throw trouble(e, program); }
	return {
		over, close,
		tools: async (ms) => {
			const { tools } = await client.listTools(undefined, { timeout: ms, cacheMode: "refresh" }).catch((e: unknown) => { throw trouble(e, program); });
			// A name is shown to the person as it is, so it holds nothing that would draw as something else.
			return tools.filter((t) => t.name.length <= 128 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(t.name)).slice(0, TOOLS).map((t) => ({ name: t.name, description: t.description ?? "", input: t.inputSchema, reads: t.annotations?.readOnlyHint === true && t.annotations.destructiveHint !== true }));
		},
		call: async (name, input, ms, signal) => {
			try {
				// Not by `callTool`: that throws an answer away when it is not in the shape the service promised, and then it has happened all the same.
				const { content = [], structuredContent, isError } = await client.request({ method: "tools/call", params: { name, arguments: input as Record<string, unknown> } }, { timeout: ms, ...(signal ? { signal } : {}) });
				const said = content.map((c) => c.type === "text" ? c.text : c.type === "resource" ? "text" in c.resource ? c.resource.text : `[${c.resource.uri}: not shown]` : c.type === "resource_link" ? `[${c.name}: ${c.uri}]` : `[${c.type}, ${c.mimeType}: not shown]`).join("\n");
				return { text: said || (structuredContent === undefined ? "" : JSON.stringify(structuredContent)), failed: isError === true };
			} catch (e) { if (signal?.aborted) throw new ServiceError("stopped", "Stopped."); const why = trouble(e, program); throw why.code === "gone" ? new ServiceError("gone", "The connection broke.") : why; }
		},
	};
}
