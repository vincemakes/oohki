// Tests of an app in an iPhone simulator. Xcode starts them through a service that all of this person's programs share, and what
// that one starts is in no box. So it stays shut to a Bot's commands, and Oohki itself runs this one command. A Bot names what
// it has built, the simulator and the tests, and nothing else of the command is its own.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Duplex, Readable } from "node:stream";
import type { ToolContext } from "@vincemakes/kiso-core";
import { boxes, developerFolder, type Ran } from "../bot/index.ts";

export interface Tests { /** What `xcodebuild build-for-testing` has made. */ readonly file: string; readonly simulator: string; readonly only?: readonly string[] }
/** One that begins with @ would be a file to read them from. */
export const TEST = /^\w[^\s/]*(\/[^\s/]+){0,2}$/;
export const SIMULATOR = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/;

/** Ends the group when the line to Oohki (3) breaks: the time is up, the person said stop, or Oohki is gone. */
const AROUND = `( trap "" INT TERM; read -r _ <&3; kill -INT -$$; sleep 3; kill -KILL -$$ ) </dev/null >/dev/null 2>&1 &
exec "$@" </dev/null 2>&1 3<&-`;
/** Of what it prints, what came of each test. The rest is some hundred lines for every test in the app. */
const TOLD = /^(?:Test Case .* (?:passed|failed)|[✔✘] |.*: error: |xcodebuild: error: |\*\* TEST)/u, MOST = 6_000;

/** `scratch`: a folder of Oohki's that the Bot reads and does not write in. Its results stay there until the next tests in the same
 *  simulator. The home is empty each time: what lies in one can make Xcode load it. Without its look at the whole simulator
 *  when all is over, which takes longer than the tests and goes on when they are stopped. */
export async function runTests({ file, simulator, only = [] }: Tests, { scratch, seconds, signal }: { readonly scratch: string; readonly seconds: number; readonly signal?: ToolContext["signal"] | undefined }): Promise<Ran> {
	const all = path.join(scratch, "tests"), results = path.join(all, `${simulator}.xcresult`), log = path.join(all, `${simulator}.log`);
	fs.mkdirSync(all, { recursive: true });
	for (const old of [results, log]) fs.rmSync(old, { recursive: true, force: true });
	const home = fs.mkdtempSync(path.join(all, "home-")), into = fs.createWriteStream(log);
	try {
		if (signal?.aborted) return { output: "", end: "stopped" };
		const child = spawn("/bin/sh", ["-c", AROUND, "sh", path.join(developerFolder(), "usr/bin/xcodebuild"), "test-without-building", "-xctestrun", file, "-destination", `platform=iOS Simulator,id=${simulator}`, "-derivedDataPath", path.join(home, "derived"), "-resultBundlePath", results, "-parallel-testing-enabled", "NO", "-collect-test-diagnostics", "never", ...only.map((t) => `-only-testing:${t}`)],
			{ cwd: home, detached: true, stdio: ["ignore", "pipe", "ignore", "pipe"], env: { HOME: home, CFFIXED_USER_HOME: home, TMPDIR: home, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", DEVELOPER_DIR: developerFolder(), LANG: "en_US.UTF-8" } });
		const out = child.stdout as Readable, line = child.stdio[3] as Duplex;
		let rest = "", told = "", left = 0, lost: string | undefined, why: "time" | "stopped" | undefined;
		if (child.pid) boxes.set(child.pid, (w) => { lost = w; });
		const take = (l: string): void => { if (!TOLD.test(l)) return; if (told.length < MOST) told += `${l.slice(0, 500)}\n`; else left++; };
		out.setEncoding("utf8").on("data", (s: string) => { into.write(s); const lines = (rest + s).split("\n"); rest = lines.pop()!; lines.forEach(take); });
		line.on("error", () => {});
		const cut = (reason: "time" | "stopped"): void => { why ??= reason; line.destroy(); }, stop = (): void => cut("stopped"), timer = setTimeout(() => cut("time"), seconds * 1_000);
		signal?.addEventListener("abort", stop, { once: true });
		const code = await new Promise<number | null>((done) => { child.once("error", () => done(null)); child.once("exit", done); });
		boxes.delete(child.pid!);
		clearTimeout(timer);
		signal?.removeEventListener("abort", stop);
		try { process.kill(-child.pid!, "SIGKILL"); } catch { /* nobody is left */ }
		await new Promise((r) => setTimeout(r, 100));
		out.destroy();
		line.destroy();
		take(rest);
		const kept = fs.existsSync(results) ? `Results: ${results} (cp -Rc it into your folder, where xcresulttool can open it). ` : "";
		return { output: `${told}${left ? `[${left} more]\n` : ""}${kept}All it printed: ${log}. ${kept ? "Both stay" : "It stays"} until the next tests in this simulator.`, ...(lost ? { lost } : {}), end: why ?? code ?? "broken" };
	} finally { into.end(); await fs.promises.rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); }
}
