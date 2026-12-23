import os from "node:os";
import path from "node:path";
import { AlreadyRunningError } from "../bot/index.ts";
import { systemKeys } from "./keys.ts";
import { Oohki } from "./oohki.ts";
import { serve } from "./server.ts";

const home = process.env["OOHKI_HOME"] ?? path.join(os.homedir(), ".oohki");
const port = Number(process.env["OOHKI_PORT"] ?? 4646);

try {
	const oohki = new Oohki({ home, keys: systemKeys() });
	const served = await serve({ oohki, assets: path.join(import.meta.dirname, "../../dist/web"), port });
	oohki.bots.start();
	// Behind the #, the token stays in the browser: it is in no request line and no log.
	console.log(`Oohki is at ${served.url}#${oohki.token}`);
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
	const code = (e as { code?: string }).code;
	console.error(e instanceof AlreadyRunningError ? e.message : code === "EADDRINUSE" ? `Port ${port} is taken. Choose another with OOHKI_PORT.` : e);
	process.exit(1);
}
