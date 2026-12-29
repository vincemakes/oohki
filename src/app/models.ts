// The places a model can come from. None is preferred, and none is chosen for the person.
import type { Adapter, ContentBlock, Message } from "@vincemakes/kiso-core";
import { createAnthropicProvider } from "@vincemakes/kiso-provider-anthropic";
import { createOpenAICompatProvider } from "@vincemakes/kiso-provider-openai";
import { createOpenAIResponsesProvider } from "@vincemakes/kiso-provider-openai-responses";
import { resolveContinuationScope } from "@vincemakes/kiso-runtime";
import pkg from "../../package.json" with { type: "json" };
import type { Connection } from "../bot/index.ts";
import type { PageSource } from "./api.ts";
import { listedPrice, type Price } from "./prices.ts";

interface Source extends PageSource {
	readonly provider: "anthropic" | "openai-compat" | "openai-responses";
	readonly at: string;
	/** Its list of models, below `at`. */
	readonly list: string;
	/** Anybody is given that list, so it says nothing about a key. */
	readonly open?: true;
	/** What a model takes in when neither its list nor kiso says. */
	readonly window: number;
	/** Of one that is asked in OpenAI's way or in Anthropic's: where, below `at`. Its list says which way a model takes. */
	readonly ways?: { readonly chat: string; readonly messages: string };
	/** It refuses a request that does not say what conversation it belongs to, and this is where it looks for it. No other is told. */
	readonly told?: string;
	/** Its free models are for its own program. */
	readonly freeIsItsOwn?: true;
}

const SOURCES: readonly Source[] = [
	{ id: "anthropic", label: "Anthropic", pays: "use", provider: "anthropic", at: "https://api.anthropic.com", list: "/v1/models?limit=1000", key: "needed", window: 200_000 },
	{ id: "openai", label: "OpenAI", pays: "use", provider: "openai-responses", at: "https://api.openai.com/v1", list: "/models", key: "needed", window: 128_000 },
	{ id: "deepseek", label: "DeepSeek", pays: "use", provider: "openai-compat", at: "https://api.deepseek.com", list: "/models", key: "needed", window: 64_000 },
	{ id: "openrouter", label: "OpenRouter", many: true, pays: "use", provider: "openai-compat", at: "https://openrouter.ai/api/v1", list: "/models", open: true, key: "needed", window: 64_000 },
	{ id: "commandcode", label: "Command Code", many: true, pays: "credits", provider: "openai-compat", at: "https://api.commandcode.ai/provider", list: "/v1/models", open: true, ways: { chat: "/v1", messages: "" }, told: "CommandCode-Session-Id", key: "needed", window: 64_000 },
	{ id: "opencode", label: "OpenCode", many: true, pays: "use", provider: "openai-compat", at: "https://opencode.ai/inference", list: "/v1/models", ways: { chat: "/openai/v1", messages: "/anthropic" }, told: "x-opencode-session", freeIsItsOwn: true, key: "needed", window: 64_000 },
	{ id: "opencode-go", label: "OpenCode Go", many: true, pays: "plan", provider: "openai-compat", at: "https://opencode.ai/inference/go", list: "/v1/models", ways: { chat: "/openai/v1", messages: "/anthropic" }, told: "x-opencode-session", key: "needed", window: 64_000 },
	{ id: "local", label: "On this computer", provider: "openai-compat", at: "http://127.0.0.1:11434/v1", list: "/models", key: "optional", address: "http://127.0.0.1:11434/v1", window: 32_000 },
	{ id: "other", label: "Another address", provider: "openai-compat", at: "", list: "/models", key: "optional", address: "", window: 64_000 },
];
/** What can be connected. */
export const SERVICES: readonly PageSource[] = SOURCES.map(({ id, label, many, pays, key, address }) => ({ id, label, ...(many ? { many } : {}), ...(pays ? { pays } : {}), key, ...(address === undefined ? {} : { address }) }));

/** Not a service but a program on this computer, with the person's own sign-in. */
export const isProgram = (source: string): boolean => source === "claude" || source === "codex";

export class ModelError extends Error {
	readonly code: string;
	constructor(code: string, message: string) { super(message); this.name = "ModelError"; this.code = code; }
}

export interface Place { readonly source: Source; readonly at: string; /** Names its key in the keychain: a key is for one place only. */ readonly account: string }

const PRIVATE = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|[a-z0-9-]+\.local)$/i;

/** Whether a host is this computer or in the person's own network. */
export const isNear = (host: string): boolean => PRIVATE.test(host);
/** An address that the person has typed. */
export function addressOf(typed: string): URL {
	let url: URL;
	try { url = new URL(typed.trim()); } catch { throw new ModelError("bad_address", "That is not a web address."); }
	if (url.username || url.password) throw new ModelError("bad_address", "Give the address alone, without a name or a key.");
	if (url.protocol !== "https:" && !(url.protocol === "http:" && isNear(url.hostname)))
		throw new ModelError("bad_address", "Outside your own network the address must start with https://, or anyone on the way can read along.");
	return url;
}

export function placeOf(id: string, address?: string): Place {
	const source = SOURCES.find((s) => s.id === id);
	if (!source) throw new ModelError("no_source", "Choose where the model comes from.");
	// A key that was given for the address before the service had a name here is found under it.
	if (source.address === undefined) return { source, at: source.at, account: source.ways ? `other ${source.at}${source.ways.chat}` : source.id };
	const url = addressOf(address ?? source.at);
	if (url.search || url.hash) throw new ModelError("bad_address", "Give the address alone, without a question mark.");
	const at = url.href.replace(/\/+$/, ""), named = SOURCES.find((s) => s.ways && s.at + s.ways.chat === at);
	return named ? placeOf(named.id) : { source, at, account: `${source.id} ${at}` };
}
/** One that is connected, in a word: of an address that the person typed, the host. */
export const nameOf = ({ source, at }: Place): string => source.id === "other" ? new URL(at).host : source.label;

/** A model as its place lists it. `messages`: it is asked in Anthropic's way only. */
export interface Listed { readonly id: string; readonly name?: string; readonly window?: number; readonly price?: Price; readonly messages?: true }

/** Nobody sends a bill for what was asked: on the person's own computers, and on a plan. */
export const isFree = ({ source, at }: Place): boolean => source.id === "local" || source.pays === "plan" || isNear(new URL(at).hostname);

/** Asks the place which models there are. It costs nothing, and it shows whether the key is good. */
export async function listModels({ source, at }: Place, key: string | undefined): Promise<Listed[]> {
	if (source.key === "needed" && !key) throw new ModelError("no_key", "Paste a key first.");
	const headers: Record<string, string> = !key ? {} : source.provider === "anthropic" ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : { authorization: `Bearer ${key}` };
	const send = async (to: string, how: RequestInit = {}): Promise<Response> => {
		let answer: Response;
		// A redirect could carry the key to somewhere else.
		try { answer = await fetch(at + to, { ...how, headers: { ...headers, ...how.headers }, redirect: "error", signal: AbortSignal.timeout(15_000) }); } catch { throw new ModelError("unreachable", `Nothing answers at ${at}.`); }
		if (answer.status === 401) throw new ModelError("auth", "This key was refused.");
		if (answer.status === 403) throw new ModelError("auth", "The service does not let this key in. What it was made for, or its plan, may not cover this.");
		return answer;
	};
	// A request with nothing in it: no model is asked, and a wrong key is turned away before that is looked at.
	const [answer] = await Promise.all([send(source.list), ...(source.open ? [send(`${source.ways?.chat ?? ""}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", ...(source.told ? { [source.told]: "none" } : {}) }, body: "{}" })] : [])]);
	if (!answer!.ok) throw new ModelError("unreachable", `${at} answered with error ${answer!.status}.`);
	const body = await answer!.json().catch(() => null) as { data?: unknown } | null;
	if (!Array.isArray(body?.data)) throw new ModelError("unreachable", `${at} does not give a list of models.`);
	return body.data.flatMap((m: Record<string, any> | null) => {
		const id = m?.["id"], price = listedPrice(m ?? {});
		// Some list what draws, films and speaks as well.
		if (typeof id !== "string" || source.ways && (m!["type"] ?? "chat") !== "chat" || source.freeIsItsOwn && price?.[0] === 0) return [];
		const name = [m!["name"], m!["display_name"]].find((n): n is string => typeof n === "string" && n !== "" && n !== id), window = [m!["max_input_tokens"], m!["limit"]?.input, m!["limit"]?.context, m!["context_length"]].find((w): w is number => typeof w === "number" && w > 0);
		const takes: string = [m!["supported_endpoints"] ?? Object.keys(m!["api"] ?? {})].join();
		return [{ id, ...(name ? { name } : {}), ...(window ? { window } : {}), ...(price ? { price } : {}), ...(source.ways && /messages/.test(takes) && !/chat.completions/.test(takes) ? { messages: true } as const : {}) }];
	});
}

/** `conversation`: the same for all requests of one, and of no other. */
export function connection({ source, at }: Place, { id: model, window, messages }: Listed, key: string | undefined, conversation: string): Connection {
	const { ways, told } = source, provider = messages ? "anthropic" : source.provider, baseUrl = at + (ways ? messages ? ways.messages : ways.chat : ""), scope = resolveContinuationScope(provider, model, baseUrl);
	// They want to see which program asks. The adapter for Anthropic's way gives the key where Anthropic looks for it; these name another place.
	const headers = told && { [told]: conversation, "user-agent": `Oohki/${pkg.version}`, ...(messages && key ? { authorization: `Bearer ${key}` } : {}) };
	// The adapters insist on a key; a service on this computer that wants none is sent this word.
	const config = { baseUrl, apiKey: key ?? "none", ...(headers ? { headers } : {}), ...(scope && provider !== "anthropic" ? { scope } : {}) };
	const adapter = provider === "anthropic" ? createAnthropicProvider({ ...config, promptCaching: true }) : provider === "openai-responses" ? createOpenAIResponsesProvider(config) : createOpenAICompatProvider(config);
	return { model, provider, baseUrl, windowTokens: window ?? source.window, adapter: orInWords(key ? withoutKey(adapter, key) : adapter) };
}

/** What a service answers when a request itself is the reason: another one like it would not do better. */
const REFUSED = new Set([400, 404, 413, 415, 422]);
/** Which models can look at pictures, no list says for all of them. So they are given them, and when that is refused they are told
 *  in words that there was one: or a single picture would end the conversation, for all of it is sent each time. */
function orInWords(adapter: Adapter): Adapter {
	let blind = false;
	return { async *stream(options) {
		const words = { ...options, messages: options.messages.map(inWords) }, some = words.messages.some((m, i) => m !== options.messages[i]);
		if (!some) { yield* adapter.stream(options); return; }
		if (!blind) {
			let begun = false;
			try { for await (const e of adapter.stream(options)) { begun = true; yield e; } return; } catch (e) { if (begun || !REFUSED.has((e as { status?: number } | null)?.status ?? 0)) throw e; }
		}
		// Only when it takes this one was it the picture.
		for await (const e of adapter.stream(words)) { blind = true; yield e; }
	} };
}
const NOT_SEEN: ContentBlock = { type: "text", text: "(From Oohki: they sent a picture here, and you were not given it, for this model does not take it. Say so when it matters.)\n\n" };
const inWords = (m: Message): Message => m.role === "user" && typeof m.content !== "string" && m.content.some((b) => b.type === "image") ? { ...m, content: m.content.map((b) => b.type === "image" ? NOT_SEEN : b) } : m;

/** Some services repeat the key in what they say about an error, and errors are written to the log and shown. */
function withoutKey(adapter: Adapter, key: string): Adapter {
	const clean = (e: unknown, deep = 0): unknown => {
		if (typeof e === "string") return e.replaceAll(key, "[the key]");
		if (typeof e !== "object" || e === null || deep > 4) return e;
		// Errors keep their message where a copy would not find it, so they are cleaned in place.
		for (const k of Object.getOwnPropertyNames(e)) { const v = (e as Record<string, unknown>)[k]; if (typeof v === "string" ? v.includes(key) : typeof v === "object") try { (e as Record<string, unknown>)[k] = clean(v, deep + 1); } catch { /* fixed */ } }
		return e;
	};
	return { async *stream(options) { try { yield* adapter.stream(options); } catch (e) { throw clean(e); } } };
}
