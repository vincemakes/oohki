import os from "node:os";
import path from "node:path";
import { AlreadyRunningError } from "../bot/index.ts";
import { NotCopiedError } from "./copies.ts";
import { systemKeys } from "./keys.ts";
import { openers } from "./made.ts";
import { Oohki } from "./oohki.ts";
import { serve } from "./server.ts";
import type { Stands } from "./notices.ts";
import type { Stage, Trial, Tried } from "./stage.ts";

/** What the desktop's window is told: where the page is, or why there is none; a trial of a Bot's, and that it was stopped; and what the person wants to open, a page or a site. */
export type Word = { readonly at: string } | { readonly wrong: string } | { readonly id: number; readonly trial: Trial } | { readonly leave: string } | { readonly play: string } | { readonly id: number; readonly visit: string; readonly name: string };
/** What it says to a trial, and of a site when its window is closed; */
export type Reply = { readonly id: number } & ({ readonly tried: Tried } | { readonly wrong: string } | { readonly closed: true });
/** and by itself, what the person is called for and whether anybody is there. */
export type Told = { readonly stands: Stands };
const window = (process as { parentPort?: { postMessage(word: Word): void; on(what: "message", hear: (m: { data: Reply | Told }) => void): void } }).parentPort;

/** What is under way in the window's process. */
const waiting = new Map<number, (r: Reply) => void>();
let asked = 0;
window?.on("message", ({ data }) => { if ("id" in data) { waiting.get(data.id)?.(data); waiting.delete(data.id); } });
const stage: Stage | undefined = window && ((trial, signal) => new Promise((yes, no) => {
	const id = ++asked;
	waiting.set(id, (r) => { if ("tried" in r) yes(r.tried); else if ("wrong" in r) no(new Error(r.wrong)); });
	window.postMessage({ id, trial });
	signal?.addEventListener("abort", () => window.postMessage({ leave: trial.bot }), { once: true });
}));

const home = process.env["OOHKI_HOME"] ?? path.join(os.homedir(), ".oohki");
const PORT = 4646, wanted = process.env["OOHKI_PORT"];
/** What hands notices to phones (services/push-relay). There is none for everybody yet. */
const RELAY = process.env["OOHKI_PUSH_RELAY"];
const isTaken = (e: unknown): boolean => (e as { code?: string }).code === "EADDRINUSE";

try {
	const oohki = new Oohki({ home, keys: systemKeys(), ...(stage ? { stage } : {}), ...(window ? { relay: RELAY, openers: { ...openers, window: (file) => window.postMessage({ play: file }), site: (visit, name) => new Promise((over) => { const id = ++asked; waiting.set(id, () => over()); window.postMessage({ id, visit, name }); }) } } : {}) });
	const on = (port: number) => serve({ oohki, assets: path.join(import.meta.dirname, "../../dist/web"), port });
	// Always the same address, so that an open page finds its way back. Any other will do when that one is not free.
	const served = await on(Number(wanted ?? PORT)).catch((e: unknown) => { if (wanted === undefined && isTaken(e)) return on(0); throw e; });
	oohki.start();
	// Only the window knows whether anybody is there.
	window?.on("message", ({ data }) => { if ("stands" in data) oohki.notices.know(data.stands); });
	// Behind the #, the token stays in the browser: it is in no request line and no log.
	const at = `${served.url}#${oohki.token}`;
	if (window) window.postMessage({ at }); else console.log(`Oohki is at ${at}`);
	let ending = false;
	const end = async (): Promise<void> => {
		if (ending) process.exit(1);
		ending = true;
		await served.close();
		await oohki.close();
		process.exit(0);
	};
	process.on("SIGINT", end);
	process.on("SIGTERM", end);
} catch (e) {
	const wrong = e instanceof AlreadyRunningError || e instanceof NotCopiedError ? e.message : isTaken(e) ? `Port ${wanted} is taken. Choose another with OOHKI_PORT.` : undefined;
	window?.postMessage({ wrong: wrong ?? String(e) });
	console.error(wrong ?? e);
	// Whatever is still open must not keep it alive. The word to the window is on its way first.
	setTimeout(() => process.exit(1), 50);
}
