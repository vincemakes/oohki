// How a phone gets here from outside: the one place that knows by which program. Oohki listens on this computer only, and the
// person has that program lead to it. It is asked how it stands and told nothing. Another way in would be another file like this.
import { execFile } from "node:child_process";
import type { Way } from "./api.ts";
export type { Way };

const TOOLS = ["/usr/local/bin/tailscale", "/opt/homebrew/bin/tailscale", "/usr/bin/tailscale", "/Applications/Tailscale.app/Contents/MacOS/Tailscale"];
/** Where it can listen: the first is that of every https address. */
const PORTS = [443, 8443, 10443];

/** Null: there is no such program there. What it says that is no JSON is nothing. */
const ask = (tool: string, ...what: string[]): Promise<Record<string, unknown> | null> => new Promise((done) => {
	// Without this the one in the app's own folder would open its window.
	execFile(tool, [...what, "--json"], { timeout: 5_000, env: { ...process.env, TAILSCALE_BE_CLI: "1" } }, (e, out) => {
		if (e && (e as NodeJS.ErrnoException).code === "ENOENT") { done(null); return; }
		try { done(JSON.parse(out) as Record<string, unknown> ?? {}); } catch { done({}); }
	});
});

export async function wayIn(port: number, tools: readonly string[] = TOOLS): Promise<Way> {
	for (const tool of tools) {
		const now = await ask(tool, "status");
		if (!now) continue;
		if (now["BackendState"] !== "Running") return { problem: "off" };
		const { Web = {}, AllowFunnel = {} } = await ask(tool, "serve", "status") as { Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }>; AllowFunnel?: Record<string, boolean> };
		const here = Object.entries(Web).find(([, { Handlers }]) => /^http:\/\/(127\.0\.0\.1|localhost):(\d+)\/?$/.exec(Handlers?.["/"]?.Proxy ?? "")?.[2] === String(port))?.[0];
		if (here) return AllowFunnel[here] ? { problem: "public" } : { address: `https://${here.replace(/:443$/, "")}` };
		// What it leads to already stays as it is.
		const taken = new Set(Object.keys(Web).map((at) => Number(at.split(":").at(-1)))), free = PORTS.find((p) => !taken.has(p)) ?? PORTS[0]!;
		return { problem: "closed", command: `tailscale serve --bg ${free === 443 ? "" : `--https=${free} `}${port}` };
	}
	return { problem: "missing" };
}
