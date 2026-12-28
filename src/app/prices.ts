// What models cost, as the services list it. What is counted with this comes near the bill and is not the bill.
// Read on 2026-12-23 from
//   https://platform.claude.com/docs/en/about-claude/pricing
//   https://developers.openai.com/api/docs/pricing
//   https://api-docs.deepseek.com/quick_start/pricing/
//   https://commandcode.ai/docs/resources/pricing-limits (DeepSeek's "fast" and "ultrafast")
import { GUESS } from "./api.ts";

/** US dollars for a million tokens: read, read again out of the service's cache, written. */
export type Price = readonly [read: number, kept: number, written: number];
/** Tokens of one request. `stored`: read, and put into the cache. */
export interface Used { readonly read: number; readonly kept: number; readonly stored: number; readonly written: number }

const PRICES: ReadonlyMap<string, Price> = new Map(Object.entries({
	"claude-fable-5-2": [8, 0.2, 40], "claude-fable-5-1": [10, 0.25, 50], "claude-fable-5": [10, 1, 50],
	"claude-opus-5-6": [4, 0.2, 20], "claude-opus-5-5": [4, 0.2, 20], "claude-opus-5": [5, 0.5, 25], "claude-opus-4-8": [5, 0.5, 25], "claude-opus-4-7": [5, 0.5, 25], "claude-opus-4-6": [5, 0.5, 25], "claude-opus-4-5": [5, 0.5, 25],
	"claude-sonnet-5-6": [2, 0.1, 10], "claude-sonnet-5-5": [2, 0.1, 10], "claude-sonnet-5": [2, 0.2, 10], "claude-sonnet-4-6": [3, 0.3, 15],
	"claude-haiku-5-5": [0.1, 0.01, 0.5], "claude-haiku-4-5": [1, 0.1, 5],
	"gpt-6-3-astra": [8, 0.4, 40], "gpt-6-2-astra": [8, 0.4, 40], "gpt-6-astra": [10, 1, 50], "gpt-6-2-sol": [2, 0.1, 10], "gpt-6-1-sol": [2, 0.1, 10], "gpt-6-sol": [2, 0.2, 10], "gpt-6-1-terra": [1, 0.05, 5], "gpt-6-luna": [0.1, 0.01, 0.5],
	"gpt-5-6-sol": [5, 0.5, 30], "gpt-5-6-terra": [2, 0.2, 12], "gpt-5-6-luna": [0.2, 0.02, 1.2], "gpt-5-5": [5, 0.5, 30], "gpt-5-5-pro": [30, 30, 180], "gpt-5-4": [2.5, 0.25, 15], "gpt-5-4-pro": [30, 30, 180], "gpt-5-4-mini": [0.75, 0.075, 4.5], "gpt-5-4-nano": [0.2, 0.02, 1.25], "gpt-5-2": [1.75, 0.175, 14], "gpt-5-1": [1.25, 0.125, 10],
	"deepseek-flash": [0.15, 0.003, 0.6], "deepseek-v4-1-flash": [0.15, 0.003, 0.6], "deepseek-v4-flash": [0.15, 0.003, 0.6], "deepseek-v4-pro": [0.66, 0.022, 1.98],
	"deepseek-v4-1-flash-fast": [0.16, 0.016, 0.58], "deepseek-v4-1-flash-ultrafast": [1.2, 0.024, 4.8], "deepseek-v4-flash-fast": [0.28, 0.07, 0.56],
} satisfies Record<string, Price>));
const UNKNOWN: Price = [GUESS.read, GUESS.read / 10, GUESS.written];
/** Putting something into the cache costs this much more than reading it. */
const STORED = 1.25;
/** A request that reads more than `over` tokens costs more, all of it. */
const LONG: readonly { readonly of: RegExp; readonly over: number; readonly read: number; readonly written: number }[] = [
	{ of: /^gpt-(5-[456]|6)(?!.*-(mini|nano)$)/, over: 272_000, read: 2, written: 1.5 },
	{ of: /^claude-haiku-5-5$/, over: 100_000, read: 5, written: 5 },
];
/** These cost twice as much while China works: from 1 to 4 and from 6 to 10, UTC. Its holidays are not known here. */
const BUSY = /^deepseek-(flash|v4-flash|v4-1-flash|v4-1-flash-fast|v4-pro)$/;
const isBusy = (at: number): boolean => { const d = new Date(at), h = d.getUTCHours(), day = d.getUTCDay(); return day > 0 && day < 6 && (h >= 1 && h < 4 || h >= 6 && h < 10); };

/** "anthropic/claude-haiku-4.5" and "claude-haiku-4-5-20251001" are one model. */
const nameOf = (model: string): string => model.toLowerCase().replace(/^.*\//, "").replaceAll(".", "-").replace(/-\d{8}$/, "");
export const isPriced = (model: string): boolean => PRICES.has(nameOf(model));

/** `listed`: what the service itself says it costs. It goes before what is known here. */
export function costOf(model: string, listed: Price | undefined, { read, kept, stored, written }: Used, at: number): number {
	const name = nameOf(model), [r, k, w] = listed ?? PRICES.get(name) ?? UNKNOWN;
	const long = listed ? undefined : LONG.find((l) => l.of.test(name) && read + kept + stored > l.over), times = !listed && BUSY.test(name) && isBusy(at) ? 2 : 1;
	return times * ((read * r + kept * k + stored * r * STORED) * (long?.read ?? 1) + written * w * (long?.written ?? 1)) / 1_000_000;
}

/** Out of a service's list of models, where it gives prices: for one token, or, as OpenCode does, for a million. When they change with the hour or with how much is read, the dearest. */
export function listedPrice({ pricing, cost }: Readonly<Record<string, any>>): Price | undefined {
	const { input, output } = cost?.text ?? {}, all = (of: any): any[] => of ? [of, ...(Array.isArray(of.overrides) ? of.overrides : [])] : [];
	const most = (values: unknown[], times: number): number | undefined => { const n = values.filter((v) => typeof v === "string" || typeof v === "number").map(Number); return n.length && n.every((v) => Number.isFinite(v) && v >= 0) ? Math.max(...n) * times : undefined; };
	const of = (one: string, many: unknown[]): number | undefined => most(all(pricing).map((p) => p?.[one]), 1_000_000) ?? most(many, 1);
	const read = of("prompt", all(input).map((p) => p?.price)), written = of("completion", all(output).map((p) => p?.price));
	return read === undefined || written === undefined ? undefined : [read, of("input_cache_read", all(input).map((p) => p?.cache?.read)) ?? read, written];
}
