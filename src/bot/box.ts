// What holds a command: macOS's own sandbox. Everything is shut and only what ordinary commands need is opened, for the
// ways out are many: a command could have Finder, a browser, launchd or the keychain tool do what it may not do itself.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Duplex, Readable } from "node:stream";
import { rootCertificates } from "node:tls";
import type { ToolContext } from "@vincemakes/kiso-core";
import { writeWhole } from "./files.ts";

/** Elsewhere there is nothing yet that could hold a command, so there are no commands. */
export const canBox = process.platform === "darwin";

export interface Box {
	/** Read and written. */
	readonly own: readonly string[];
	/** Read only. */
	readonly look: readonly string[];
	readonly change: readonly string[];
	/** Shut whatever else is said: where the person's things and Oohki's are. */
	readonly shut: readonly string[];
	/** The internet, and still not what listens to this computer only: such a service trusts whoever reaches it. */
	readonly network: boolean;
	/** The one port of this computer that it may serve on, for this computer only. */
	readonly port?: number;
	/** Xcode's programs and iPhone simulators. */
	readonly xcode?: boolean;
}

/** The whole output is not kept: how it began and how it ended is what one wants to know. */
const HEAD = 2_000, TAIL = 6_000;

const lisp = (s: string): string => `"${s.replace(/["\\]/g, "\\$&")}"`;
const each = (kind: "subpath" | "literal", dirs: readonly string[]): string => dirs.map((d) => `(${kind} ${lisp(d)})`).join(" ");
const names = (list: readonly string[]): string => list.map((n) => `(global-name "com.apple.${n}")`).join(" ");
/** textutil puts its work here whatever it is told. What other programs keep beside it stays shut. */
const TEXTUTIL = String.raw`(regex #"^/private/var/folders/[^/]+/[^/]+/T/TemporaryItems/NSIRD_textutil_[^/]+(/|$)")`;
/** Where Xcode's programs put their work whatever they are told. Beside it are the pipes of a helper that they share with all of
 *  this person's builds: those stay shut, and then they take one of their own, which ends with the command. */
const WORKS = String.raw`(allow file-read-data file-read-xattr file-write* (regex #"^/private/var/folders/[^/]+/[^/]+/T/(TemporaryItems/NSIRD_|TemporaryDirectory\.|swbuild\.tmp\.|ResultBundle_|actool-|ibtoold-|Untitled-[^/]+\.uicatalog|[0-9A-F]+-[0-9A-F]+-[0-9A-F]+-[0-9A-F]+-[0-9A-F]+)"))`;
/** What Xcode and the simulators need besides. */
const XCODE = String.raw`${WORKS}
(allow mach-lookup (global-name-prefix "com.apple.CoreSimulator."))`;
/** The node Oohki runs on may lie in the person's home. */
const NODE = path.dirname(path.dirname(fs.realpathSync(process.execPath)));

/** The later rule wins. A folder that may be written in may not itself be moved away: something else could be put in its
 *  place, and Oohki, which is in no box, would go there. */
function rules({ own, look, change, shut, network, port, xcode }: Box): string {
	return `(version 1)
(deny default)
(allow process-exec process-fork)
(allow signal process-info* (target same-sandbox))
(allow sysctl-read ipc-posix-sem file-read-metadata file-map-executable)
(allow file-read-data file-read-xattr)
(deny file-read-data file-read-xattr ${each("subpath", ["/Users", "/Volumes", "/private/var/folders", "/private/tmp", ...shut])})
(allow file-read-data file-read-xattr ${each("subpath", [...own, ...look, ...change, NODE])} ${TEXTUTIL})
(allow file-write* ${each("subpath", [...own, ...change])} ${TEXTUTIL} (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))
(deny file-write* ${each("literal", [...own, ...change])})
(allow file-ioctl (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))
(allow mach-lookup ${names(["system.opendirectoryd.libinfo", "system.opendirectoryd.membership", "system.logger", "system.notification_center"])})
${network ? `(allow system-socket)
(allow network-outbound (remote ip "*:*") (literal "/private/var/run/mDNSResponder"))
(deny network-outbound (remote ip "localhost:*"))
(allow mach-lookup ${names(["SystemConfiguration.configd", "SystemConfiguration.DNSConfiguration", "trustd", "trustd.agent"])})` : ""}
${port ? `(allow system-socket)
(allow network-bind network-inbound (local ip "localhost:${port}"))
(allow network-outbound (remote ip "localhost:${port}"))` : ""}
${xcode ? XCODE : ""}`;
}

/** Runs inside the box, around the command. Whatever the command started, wherever it has gone, is still in the box, and a
 *  signal to everyone reaches only those in it. So everyone is ended: when the command has, and when the line to Oohki
 *  (3) breaks, because the time is up, the person said stop, or Oohki is gone. Each says so on the line before it does.
 *  The first line is for the day the box does not hold: whoever can reach Oohki must not signal everyone. */
const AROUND = `kill -0 $PPID 2>/dev/null && exit 126
( trap "" PIPE; read -r _ <&3; echo all >&3; kill -KILL -1 ) &
/bin/sh -c "$1" </dev/null 2>&1 3<&-
echo $? >&3
kill -KILL -1`;

const start = (box: Box, script: string, args: readonly string[], cwd: string, env: Readonly<Record<string, string>>): ChildProcess =>
	spawn("/usr/bin/sandbox-exec", ["-p", rules(box), "/bin/sh", "-c", script, "sh", ...args], { cwd, env, detached: true, stdio: ["ignore", "pipe", "ignore", "pipe"] });
const ended = (child: ChildProcess): Promise<void> => new Promise((done) => { child.once("exit", () => done()); child.once("error", () => done()); });

let holds: Promise<boolean> | undefined;
/** Whether a signal to everyone stays in the box here. It was seen to on macOS 27; if it ever did not, ending a command would
 *  end all the person's programs. So it is tried first, once, with a signal that nobody minds. */
function signalsStayIn(): Promise<boolean> {
	return holds ??= (async () => {
		let heard = false;
		const listen = (): void => { heard = true; };
		process.on("SIGURG", listen);
		const child = start({ own: [], look: [], change: [], shut: [], network: false }, "kill -0 $PPID 2>/dev/null && exit 126; kill -URG -1; exit 0", [], "/", {});
		await ended(child);
		await new Promise((r) => setTimeout(r, 50));
		process.off("SIGURG", listen);
		return !heard && child.exitCode === 0;
	})();
}

export type Ran = { readonly output: string; /** What it ended with, or why it did not. */ readonly end: number | "time" | "stopped" | "broken"; /** Nobody was left to end the rest: something may still run in the box. */ readonly loose?: boolean };

/** Runs a command in `own[0]` with a temporary folder of its own. `scratch`: a folder of Oohki's for what commands need. */
export async function runBoxed(command: string, box: Box & { readonly person: string; readonly scratch: string; readonly seconds: number; readonly signal?: ToolContext["signal"] | undefined; /** Told what it prints while it goes on. */ readonly heard?: (text: string) => void }): Promise<Ran> {
	if (!await signalsStayIn()) return { output: "Commands cannot be held on this system, so none is run.", end: "broken" };
	const { scratch, person, seconds, signal, port, heard } = box;
	const base = environment(scratch, person), temporary = fs.mkdtempSync(path.join(scratch, "run-")), forXcode = box.xcode ? xcode(scratch, base) : undefined;
	try {
		if (signal?.aborted) return { output: "", end: "stopped" };
		const child = start({ ...box, own: [...box.own, temporary, ...(forXcode ? [forXcode.home] : [])], look: [...box.look, scratch] }, AROUND, [command], box.own[0]!, { ...base, ...forXcode?.env, TMPDIR: temporary, NPM_CONFIG_CACHE: path.join(temporary, "npm"), ...(port ? { PORT: String(port) } : {}) });
		const line = child.stdio[3] as Duplex, out = child.stdout as Readable;
		let first = "", last = "", left = 0, said = "", why: "time" | "stopped" | undefined, late: NodeJS.Timeout | undefined;
		out.setEncoding("utf8").on("data", (s: string) => {
			heard?.(s);
			const room = HEAD - first.length;
			first += s.slice(0, room);
			last += s.slice(room > 0 ? room : 0);
			if (last.length > 2 * TAIL) { left += last.length - TAIL; last = last.slice(-TAIL); }
		});
		line.setEncoding("utf8").on("data", (s: string) => { said += s; });
		line.on("error", () => {});
		const all = new Promise<void>((done) => child.once("close", () => done()));
		const cut = (reason: "time" | "stopped"): void => { why ??= reason; line.end(); late = setTimeout(() => end(child), 1_000); }, stop = (): void => cut("stopped");
		const timer = setTimeout(() => cut("time"), seconds * 1_000);
		signal?.addEventListener("abort", stop, { once: true });
		await ended(child);
		clearTimeout(timer);
		clearTimeout(late);
		signal?.removeEventListener("abort", stop);
		// If the command ended the script around it, the guard does the rest now.
		line.end();
		await Promise.race([all, new Promise((r) => setTimeout(r, 500))]);
		end(child);
		out.destroy();
		line.destroy();
		if (last.length > TAIL) { left += last.length - TAIL; last = last.slice(-TAIL); }
		return { output: (left ? `${first}\n[${left} characters left out: write to a file and read a part of it]\n${last}` : first + last).trimEnd(), ...(said === "" ? { loose: true } : {}), end: why ?? (/^\d+\n$/.test(said) ? Number(said) : "broken") };
	} finally { await emptied(scratch, temporary); }
}

/** The group it began in, from outside, in case the command ended the one that was to end it. */
function end(child: ChildProcess): void { try { process.kill(-child.pid!, "SIGKILL"); } catch { /* nobody is left */ } }

/** Emptied from inside a box too: what a command left there may point anywhere. */
const emptied = (scratch: string, dir: string): Promise<void> => ended(start({ own: [scratch], look: [], change: [], shut: [], network: false }, `/bin/chmod -R u+rwx "$1" 2>/dev/null; /bin/rm -rf "$1"`, [dir], "/", {}));

/** Of Oohki's own environment. Everything else may be a secret. */
const PASSED_ON = /^(USER|LOGNAME|SHELL|LANG|LC_.*|TZ|TERM)$/;
/** mktemp puts its files beside everybody's, whatever TMPDIR says. */
const MKTEMP = `#!/bin/sh
case " $* " in
	*" -t "* | *" -dt "*) ;;
	*XXX*) exec /usr/bin/mktemp "$@" ;;
esac
exec /usr/bin/mktemp -p "$TMPDIR" "$@"
`;
/** Xcode's programs hold what they start in a sandbox of their own, and within another one the system refuses that. The system's
 *  xcrun looks up where they are in a file that all programs share. Tests in a simulator would wait for ever: see simulator.ts. */
const HELD = `#!/bin/sh
name=\${0##*/}
[ "$name" = xcrun ] && case "$1" in -*) exec /usr/bin/xcrun "$@" ;; ?*) name=$1; shift ;; esac
case "$name $1" in
	"xcodebuild "*)
		was=
		for a; do
			case "$was $a" in
				"-scheme "* | "-target "* | "-configuration "*) ;;
				*" test" | *" test-without-building") echo "Tests do not run from a command. Build with xcodebuild build-for-testing, then call the tool xcode with tests." >&2; exit 64 ;;
			esac
			was=$a
		done
		set -- -IDEPackageSupportDisableManifestSandbox=1 -IDEPackageSupportDisablePluginExecutionSandbox=1 "$@" ;;
	"swiftc "*) set -- -disable-sandbox "$@" ;;
	"swift build" | "swift test" | "swift run" | "swift package") verb=$1; shift; set -- "$verb" --disable-sandbox "$@" ;;
esac
case $name in swift | swiftc) at=Toolchains/XcodeDefault.xctoolchain/usr/bin ;; *) at=usr/bin ;; esac
[ -x "$DEVELOPER_DIR/$at/$name" ] && exec "$DEVELOPER_DIR/$at/$name" "$@"
exec /usr/bin/xcrun "$name" "$@"
`, SETTINGS = "ENABLE_USER_SCRIPT_SANDBOXING = NO\nOTHER_SWIFT_FLAGS = $(inherited) -disable-sandbox\n";
/** `home`: they keep a lot in the Library of whoever they work for. So a Bot has one, and it lasts. */
function xcode(scratch: string, base: Readonly<Record<string, string>>): { readonly home: string; readonly env: Readonly<Record<string, string>> } {
	const home = path.join(scratch, "home"), bin = path.join(scratch, "xcode"), settings = path.join(bin, "held.xcconfig"), modules = path.join(home, "Library/Caches/modules");
	for (const d of [home, bin]) fs.mkdirSync(d, { recursive: true });
	for (const name of ["xcodebuild", "xcrun", "swift", "swiftc"]) writeWhole(path.join(bin, name), HELD, 0o755);
	writeWhole(settings, SETTINGS);
	return { home, env: { PATH: `${bin}:${base["PATH"]}`, DEVELOPER_DIR: developerFolder(), HOME: home, CFFIXED_USER_HOME: home, XCODE_XCCONFIG_FILE: settings, CLANG_MODULE_CACHE_PATH: modules, SWIFTPM_MODULECACHE_OVERRIDE: modules } };
}
/** Apple's git and python as they are. The ones in /usr/bin look them up in a file that all programs share. */
let developer: string | undefined;
export const developerFolder = (): string => developer ??= canBox ? spawnSync("/usr/bin/xcode-select", ["-p"], { encoding: "utf8" }).stdout.trim() : "";
/** Apple's small package of tools for the terminal has neither simulators nor xcodebuild. */
export const hasXcode = (): boolean => fs.existsSync(path.join(developerFolder(), "usr/bin/simctl"));

function environment(scratch: string, person: string): Record<string, string> {
	const own = path.join(scratch, "bin"), authorities = path.join(scratch, "certificates.pem");
	fs.mkdirSync(own, { recursive: true });
	writeWhole(path.join(own, "mktemp"), MKTEMP, 0o755);
	// The system asks its keychain service whom to trust. That stays shut; this list is what Node trusts.
	writeWhole(authorities, rootCertificates.join("\n"));
	const developer = developerFolder();
	// A program found first where it cannot be read is not looked for further on.
	const readable = (process.env["PATH"] ?? "").split(":").filter((d) => d.startsWith("/") && ![person, "/Users"].some((shut) => `${d}/`.startsWith(`${shut}/`)));
	const system = readable.filter((d) => !/^\/(usr\/)?s?bin$/.test(d));
	return {
		...Object.fromEntries(Object.entries(process.env).filter(([n]) => PASSED_ON.test(n)) as [string, string][]),
		PATH: [...new Set([own, path.join(NODE, "bin"), ...system, ...(developer ? [path.join(developer, "usr/bin")] : []), "/usr/bin", "/bin", "/usr/sbin", "/sbin"])].join(":"),
		HOME: person, SSL_CERT_FILE: authorities,
		// The person's own settings for these are shut, and a tool that cannot read its settings stops.
		GIT_CONFIG_GLOBAL: "/dev/null", NPM_CONFIG_USERCONFIG: "/dev/null",
	};
}
