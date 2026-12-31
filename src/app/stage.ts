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
/** Fails with a sentence for the Bot. */
export type Stage = (trial: Trial) => Promise<Tried>;

export const MOST = { acts: 40, ms: 30_000, looks: 6, text: 1_200 };
const TIMES = { hold: 80, wait: 1_000 };
/** How long all of it takes. */
export const lengthOf = (acts: readonly Act[]): number => acts.reduce((sum, a) => sum + (a.press || a.click || a.drag ? a.hold ?? TIMES.hold : a.wait ?? 0), 0);
export const holdOf = (a: Act): number => a.hold ?? TIMES.hold;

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
						type: "array", maxItems: MOST.acts, description: `One after another, each with one of these. All of them together take ${MOST.ms / 1000} seconds at most and make ${MOST.looks} pictures at most. A picture is made at the end anyway.`,
						items: { type: "object", additionalProperties: false, properties: {
							press: { type: "string", description: "Keys held together: ArrowRight+Space. There are letters, digits, Space, Enter, Escape, Tab, Backspace, Shift, Control and the four arrows." }, hold: { type: "integer", description: "Milliseconds for press, click or drag. 80 if left out." }, click: pair(2, "x, y"), drag: pair(4, "x, y, to x, to y"), type: { type: "string" },
							wait: { type: "integer", description: "Milliseconds" }, js: { type: "string", description: "Runs in the page and gives back its value" }, look: { type: "boolean", description: "A picture at this moment" },
						} },
					},
				},
			},
			idempotent: false,
			execute: async ({ path: given = "", phone = false, anew = false, do: acts = [], serve }) => {
				const no = (content: string) => ({ content, isError: true as const, errorKind: "precondition" as const }), file = serve && serving ? "" : reach(given);
				if (file === undefined) return no(`${given} is not in your folder and not in an opened one.`);
				if (file && !/\.html?$/i.test(file)) return no("Name the .html file.");
				if (lengthOf(acts) > MOST.ms) return no(`At most ${MOST.ms / 1000} seconds in one call.`);
				if (acts.filter((a) => a.look).length > MOST.looks) return no(`At most ${MOST.looks} pictures in one call.`);
				try {
					if (file || !serve) return { content: toldOf(await stage({ bot, file, phone, anew, acts, looks })), isError: false };
					const { at, begun } = await serving!.at(bot, serve, anew), to = new URL(given, `${at}/`);
					if (to.origin !== at) return no("With serve, path is an address on your own server, such as /.");
					const tried = await stage({ bot, file, at: to.href, phone, anew: begun, acts, looks }), printed = serving!.printed(bot);
					await opened?.(serve, to.pathname + to.search, tried.title);
					return { content: toldOf(tried) + (printed ? `\nThe server printed:\n${printed}` : ""), isError: false };
				} catch (e) { return no(e instanceof Error ? e.message : String(e)); }
			},
		}),
		looks: true, asks: () => false,
	};
}

function toldOf({ title, at, size, ms, text, looks, js, wrong, missing }: Tried): string {
	return [
		`"${title}"${at ? ` at ${at}` : ""}, ${size[0]} by ${size[1]}. ${(ms / 1000).toFixed(1)} seconds have passed in it. It stands still until your next call.`,
		`Pictures, read them to see it: ${looks.join(", ")}`,
		...js.map((v, i) => `js ${i + 1}: ${v}`),
		...(wrong.length ? [`Errors:\n${wrong.join("\n")}`] : ["No errors."]),
		...(missing.length ? [`It asked the internet for these and got nothing. Put them beside it: ${missing.join(", ")}`] : []),
		...(text ? [`What can be read on it: ${text}`] : []),
	].join("\n");
}

/** Pictures of the last tries are kept, no more. */
export const KEPT = 24;
export const lookAt = (dir: string, n: number): string => path.join(dir, `look-${n % KEPT + 1}.jpg`);
