import os from "node:os";
import path from "node:path";
import { AlreadyRunningError } from "../bot/index.ts";
import { systemKeys } from "./keys.ts";
import { Oohki } from "./oohki.ts";
import { serve } from "./server.ts";

/** What the desktop's window is told: where the page is, or why there is none. */
export type Word = { readonly at: string } | { readonly wrong: string };
const window = (process as { parentPort?: { postMessage(word: Word): void } }).parentPort;

const home = process.env["OOHKI_HOME"] ?? path.join(os.homedir(), ".oohki");
const PORT = 4646, wanted = process.env["OOHKI_PORT"];
const isTaken = (e: unknown): boolean => (e as { code?: string }).code === "EADDRINUSE";

try {
	const oohki = new Oohki({ home, keys: systemKeys() });
	const on = (port: number) => serve({ oohki, assets: path.join(import.meta.dirname, "../../dist/web"), port });
	// Always the same address, so that an open page finds its way back. Any other will do when that one is not free.
	const served = await on(Number(wanted ?? PORT)).catch((e: unknown) => { if (wanted === undefined && isTaken(e)) return on(0); throw e; });
	oohki.bots.start();
	// Behind the #, the token stays in the browser: it is in no request line and no log.
	const at = `${served.url}#${oohki.token}`;
	if (window) window.postMessage({ at }); else console.log(`Oohki is at ${at}`);
	let ending = false;
	const end = async (): Promise<void> => {
		if (ending) process.exit(1);
		ending = true;
		await served.close();
		await oohki.bots.close();
		process.exit(0);
	};
	process.on("SIGINT", end);
	process.on("SIGTERM", end);
} catch (e) {
	const wrong = e instanceof AlreadyRunningError ? e.message : isTaken(e) ? `Port ${wanted} is taken. Choose another with OOHKI_PORT.` : undefined;
	window?.postMessage({ wrong: wrong ?? String(e) });
	console.error(wrong ?? e);
	// Whatever is still open must not keep it alive. The word to the window is on its way first.
	setTimeout(() => process.exit(1), 50);
}
