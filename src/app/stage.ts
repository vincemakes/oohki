// A Bot tries a page or a game that it has made: it opens it, plays, and sees it. Only the window's own process can draw a
// page, so the engine asks it; without a window there is no such tool.
import path from "node:path";
import { defineTool } from "@vincemakes/kiso-core";
import type { BotTool } from "../bot/index.ts";
import type { Serving } from "./serving.ts";

/** One thing done on a page. */
export interface Act {
	/** Keys that are held together, such as "ArrowRight+Space". */
	readonly press?: string;
	/** For so many milliseconds. */
	readonly hold?: number;
	readonly click?: readonly number[];
	readonly drag?: readonly number[];
	readonly type?: string;
	readonly wait?: number;
	readonly js?: string;
	readonly look?: boolean;
}
export interface Trial {
	/** A page stays open for whoever opened it. */
	readonly bot: string;
	readonly file: string;
	/** Instead of a file: an address that the Bot's own server answers. */
	readonly at?: string;
	readonly phone: boolean;
	readonly anew: boolean;
	readonly acts: readonly Act[];
	/** Where the pictures go. */
	readonly looks: string;
}
export interface Tried {
	readonly title: string;
	/** Where on its server it is now. */
	readonly at?: string;
	readonly size: readonly [number, number];
	/** How long it has been going, as the page sees it. */
	readonly ms: number;
	/** Its time was over in this one of them, counted from 1, with so much of it left. */
	readonly until?: { readonly act: number; readonly left: number };
	/** What can be read on it. */
	readonly text: string;
	readonly looks: readonly string[];
	/** What the scripts gave back. */
	readonly js: readonly string[];
	/** Errors since the last time, */
	readonly wrong: readonly string[];
	/** and what it wanted from the internet. */
	readonly missing: readonly string[];
}
/** Fails with a sentence for the Bot. Stopped, it does nothing more. */
export type Stage = (trial: Trial, signal?: AbortSignal) => Promise<Tried>;

/** `ms`: so long a page goes on in one call, by the clock on the wall. `still`: what says nothing for so many seconds hangs. A
 *  good page can say nothing for half a minute, when it or the computer has much to do. */
export const MOST = { acts: 40, ms: 120_000, still: 60, looks: 12, text: 1_200 };
export const holdOf = (a: Act): number => a.hold ?? 80;

/** Nothing came for so long. Counted while this program goes on by itself: a computer that slept for an hour says nothing of a page. */
export async function inTime<T>(work: Promise<T>, seconds: number, late: () => Error, second = 1_000): Promise<T> {
	let ticks: NodeJS.Timeout | undefined, left = seconds;
	try { return await Promise.race([work, new Promise<never>((_, no) => { ticks = setInterval(() => { if (!--left) no(late()); }, second); })]); } finally { clearInterval(ticks); }
}

type Input = { path?: string; serve?: string; phone?: boolean; anew?: boolean; do?: Act[] };

/** `reach`: the file, where the Bot may look at it. */
export function tryPage({ bot, reach, looks, stage, serving, opened }: { readonly bot: string; readonly reach: (given: string) => string | undefined; readonly looks: string; readonly stage: Stage; /** Without it there are files only. */ readonly serving?: Serving; /** Told of a site that could be opened. */ readonly opened?: (command: string, path: string, title: string) => Promise<void> }): BotTool {
	const pair = (n: number, description: string) => ({ type: "array", items: { type: "number" }, minItems: n, maxItems: n, description });
	return {
		tool: defineTool<Input>({
			name: "try_page",
			description: `Open a page or a game that you made, play it and look at it, with nobody seeing it. ${serving ? "Files, or with serve what a server of yours answers. No internet." : "Built files only: no server, no internet."} It stands still between calls, so you can think. The same path goes on where it was.`,
			parameters: {
				type: "object", required: ["path"], additionalProperties: false,
				properties: {
					path: { type: "string", description: "The .html file. What it loads is beside it or below." }, ...(serving ? { serve: { type: "string", description: "The command that starts your server, such as cd shop && node server.js. It runs as run does, listens on 127.0.0.1 at $PORT, and goes on between calls with the same command. path is then an address on it, such as /; another one goes there as the same visitor." } } : {}), phone: { type: "boolean", description: "390 by 844 with touch, instead of 1000 by 700 with a mouse." }, anew: { type: "boolean", description: "Begin again, after a change." },
					do: {
						type: "array", maxItems: MOST.acts, description: `One after another, each with one of these. After two minutes it stops and says how far it came. A picture is made at the end anyway.`,
						items: { type: "object", additionalProperties: false, properties: {
							press: { type: "string", description: "Keys held together: ArrowRight+Space. There are letters, digits, Space, Enter, Escape, Tab, Backspace, Shift, Control, Alt, Meta and the four arrows." }, hold: { type: "integer", description: "Milliseconds for press, click or drag. 80 if left out." }, click: pair(2, "x, y"), drag: pair(4, "x, y, to x, to y"), type: { type: "string" },
							wait: { type: "integer", description: "Milliseconds" }, js: { type: "string", description: "Runs in the page and gives back its value" }, look: { type: "boolean", description: "A picture at this moment" },
						} },
					},
				},
			},
			idempotent: false,
			execute: async ({ path: given = "", phone = false, anew = false, do: acts = [], serve }, ctx) => {
				const signal = ctx.signal as AbortSignal | undefined, no = (content: string) => ({ content, isError: true as const, errorKind: "precondition" as const }), file = serve && serving ? "" : reach(given);
				if (file === undefined) return no(`${given} is not in your folder and not in an opened one.`);
				if (file && !/\.html?$/i.test(file)) return no("Name the .html file.");
				try {
					if (file || !serve) return { content: toldOf(await stage({ bot, file, phone, anew, acts, looks }, signal), acts), isError: false };
					const { at, begun } = await serving!.at(bot, serve, anew), to = new URL(given, `${at}/`);
					if (to.origin !== at) return no("With serve, path is an address on your own server, such as /.");
					const tried = await stage({ bot, file, at: to.href, phone, anew: begun, acts, looks }, signal), printed = serving!.printed(bot);
					await opened?.(serve, to.pathname + to.search, tried.title);
					return { content: toldOf(tried, acts) + (printed ? `\nThe server printed:\n${printed}` : ""), isError: false };
				} catch (e) { return no(e instanceof Error ? e.message : String(e)); }
			},
		}),
		looks: true, asks: () => false,
	};
}

function toldOf({ title, at, size, ms, text, looks, js, wrong, missing, until }: Tried, acts: readonly Act[]): string {
	const wanted = acts.slice(0, until?.act).filter((a) => a.look).length;
	return [
		`"${title}"${at ? ` at ${at}` : ""}, ${size[0]} by ${size[1]}. ${(ms / 1000).toFixed(1)} seconds have passed in it. It stands still until your next call.`,
		...(until ? [`Two minutes were over in number ${until.act} of ${acts.length}${until.left ? `, with ${until.left} ms of it left` : ""}. Nothing after it was done. Go on from there.`] : []),
		`Pictures, read them to see it: ${looks.join(", ")}${wanted > MOST.looks ? `. There are no more than ${MOST.looks} in one call, and the one at the end` : ""}`,
		...js.map((v, i) => `js ${i + 1}: ${v}`),
		...(wrong.length ? [`Errors:\n${wrong.join("\n")}`] : ["No errors."]),
		...(missing.length ? [`It asked the internet for these and got nothing. Put them beside it: ${missing.join(", ")}`] : []),
		...(text ? [`What can be read on it: ${text}`] : []),
	].join("\n");
}

/** Pictures of the last tries are kept, no more. */
export const KEPT = 24;
export const lookAt = (dir: string, n: number): string => path.join(dir, `look-${n % KEPT + 1}.jpg`);
