// The places a model can come from. None is preferred, and none is chosen for the person.
import type { Adapter, ContentBlock, Message } from "@vincemakes/kiso-core";
import { createAnthropicProvider } from "@vincemakes/kiso-provider-anthropic";
import { createOpenAICompatProvider } from "@vincemakes/kiso-provider-openai";
import { createOpenAIResponsesProvider } from "@vincemakes/kiso-provider-openai-responses";
import { resolveContinuationScope } from "@vincemakes/kiso-runtime";
import type { Connection } from "../bot/index.ts";
import type { PageOffer, PageSource } from "./api.ts";
import { listedPrice, type Price } from "./prices.ts";

interface Source extends PageSource {
	readonly key: "needed" | "optional";
	readonly provider: "anthropic" | "openai-compat" | "openai-responses";
	readonly at: string;
	/** Its list of models, below `at`. */
	readonly list: string;
	/** What a model takes in when neither its list nor kiso says. */
	readonly window: number;
}

const SOURCES: readonly Source[] = [
	{ id: "anthropic", label: "Anthropic", provider: "anthropic", at: "https://api.anthropic.com", list: "/v1/models?limit=1000", key: "needed", window: 200_000 },
	{ id: "openai", label: "OpenAI", provider: "openai-responses", at: "https://api.openai.com/v1", list: "/models", key: "needed", window: 128_000 },
	{ id: "deepseek", label: "DeepSeek", provider: "openai-compat", at: "https://api.deepseek.com", list: "/models", key: "needed", window: 64_000 },
	{ id: "openrouter", label: "OpenRouter", provider: "openai-compat", at: "https://openrouter.ai/api/v1", list: "/models", key: "needed", window: 64_000 },
	{ id: "local", label: "On this computer (Ollama, LM Studio…)", provider: "openai-compat", at: "http://127.0.0.1:11434/v1", list: "/models", key: "optional", address: "http://127.0.0.1:11434/v1", window: 32_000 },
	{ id: "other", label: "Another service that speaks OpenAI's API", provider: "openai-compat", at: "", list: "/models", key: "optional", address: "", window: 64_000 },
];

/** Not a service but a program, with the person's own sign-in. */
export const CLAUDE = { id: "claude", label: "Claude Code, on your own plan", key: "none" } as const satisfies PageSource;

/** `claude`: the models it offers, if it can be used. */
export const pageSources = (claude: readonly PageOffer[] | null): PageSource[] => [...SOURCES.map(({ id, label, key, address }) => ({ id, label, key, ...(address === undefined ? {} : { address }) })), ...(claude ? [{ ...CLAUDE, models: claude }] : [])];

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
	if (source.address === undefined) return { source, at: source.at, account: source.id };
	const url = addressOf(address ?? source.at);
	if (url.search || url.hash) throw new ModelError("bad_address", "Give the address alone, without a question mark.");
	const at = url.href.replace(/\/+$/, "");
	return { source, at, account: `${source.id} ${at}` };
}

export interface Listed { readonly id: string; readonly window?: number; readonly price?: Price }

/** On the person's own computers nobody sends a bill. */
export const isFree = ({ source, at }: Place): boolean => source.id === "local" || isNear(new URL(at).hostname);

/** Asks the place which models there are. It costs nothing, and it shows whether the key is good. */
export async function listModels({ source, at }: Place, key: string | undefined): Promise<Listed[]> {
	if (source.key === "needed" && !key) throw new ModelError("no_key", "Paste a key first.");
	const headers: Record<string, string> = !key ? {} : source.provider === "anthropic" ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : { authorization: `Bearer ${key}` };
	let answer: Response;
	// A redirect could carry the key to somewhere else.
	try { answer = await fetch(at + source.list, { headers, redirect: "error", signal: AbortSignal.timeout(15_000) }); } catch { throw new ModelError("unreachable", `Nothing answers at ${at}.`); }
	if (answer.status === 401 || answer.status === 403) throw new ModelError("auth", "This key was refused.");
	if (!answer.ok) throw new ModelError("unreachable", `${at} answered with error ${answer.status}.`);
	const body = await answer.json().catch(() => null) as { data?: unknown } | null;
	if (!Array.isArray(body?.data)) throw new ModelError("unreachable", `${at} does not give a list of models.`);
	return body.data.flatMap((m: Record<string, unknown>) => {
		const window = [m["max_input_tokens"], m["context_length"]].find((w): w is number => typeof w === "number" && w > 0), price = listedPrice(m["pricing"]);
		return typeof m?.["id"] === "string" ? [{ id: m["id"], ...(window ? { window } : {}), ...(price ? { price } : {}) }] : [];
	});
}

/** Services that refuse a request which does not say what conversation it belongs to, and where they look for it. No other is told. */
const TOLD: Readonly<Record<string, string>> = { "api.commandcode.ai": "CommandCode-Session-Id" };

/** `conversation`: the same for all requests of one, and of no other. */
export function connection({ source, at }: Place, model: string, key: string | undefined, window: number | undefined, conversation: string): Connection {
	const { provider } = source, told = TOLD[new URL(at).hostname], scope = resolveContinuationScope(provider, model, at);
	// The adapters insist on a key; a service on this computer that wants none is sent this word.
	const config = { baseUrl: at, apiKey: key ?? "none", ...(told ? { headers: { [told]: conversation } } : {}), ...(scope && provider !== "anthropic" ? { scope } : {}) };
	const adapter = provider === "anthropic" ? createAnthropicProvider({ ...config, promptCaching: true }) : provider === "openai-responses" ? createOpenAIResponsesProvider(config) : createOpenAICompatProvider(config);
	return { model, provider, baseUrl: at, windowTokens: window ?? source.window, adapter: orInWords(key ? withoutKey(adapter, key) : adapter) };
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
