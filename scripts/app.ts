// dist/Oohki.app: Electron's own program with Oohki inside it. By itself it is signed for the computer it is made on and no
// other; release.ts signs it for everybody (0033).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { flipFuses, FuseV1Options, FuseVersion } from "@electron/fuses";
import { buildPage } from "./build.ts";

export const root = path.resolve(import.meta.dirname, ".."), to = path.join(root, "dist/Oohki.app");
export const run = (tool: string, ...args: string[]): string => execFileSync(tool, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
export const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version: string };
const inside = path.join(to, "Contents"), app = path.join(inside, "Resources/app");

/** Programs, libraries and what holds them, the innermost first: whoever is signed seals what is in it. */
function* code(dir: string): Generator<string> {
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const at = path.join(dir, e.name);
		if (e.isDirectory()) { yield* code(at); if (/\.(app|framework)$/.test(e.name)) yield at; }
		// The program that a folder is named after is signed with the folder.
		else if (e.isFile() && path.basename(dir) !== "MacOS" && !dir.endsWith(`/${e.name}.framework/Versions/A`) && isCode(at)) yield at;
	}
}
function isCode(file: string): boolean {
	const f = fs.openSync(file, "r"), start = Buffer.alloc(4);
	try { fs.readSync(f, start); } finally { fs.closeSync(f); }
	return ["cffaedfe", "cafebabe"].includes(start.toString("hex"));
}

/** `by`: whose signature; "-" is nobody's, and good on this computer alone. Either way the Mac holds the program to what is signed. */
function sign(by: string): void {
	// Its JavaScript is made into code while it runs. A program that is nobody's cannot tell its own libraries from others.
	const may = ["allow-jit", ...(by === "-" ? ["disable-library-validation"] : [])], list = path.join(root, "dist/may.plist");
	fs.writeFileSync(list, `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>${may.map((k) => `<key>com.apple.security.cs.${k}</key><true/>`).join("")}</dict></plist>`);
	for (const what of [...code(inside), to]) run("/usr/bin/codesign", "--force", "--sign", by, "--options", "runtime", by === "-" ? "--timestamp=none" : "--timestamp", ...(what.endsWith(".app") ? ["--entitlements", list] : []), what);
	fs.rmSync(list);
	run("/usr/bin/codesign", "--verify", "--deep", "--strict", to);
}

export async function makeApp(by = "-"): Promise<void> {
	if (process.platform !== "darwin") throw new Error("This makes the program for a Mac, on a Mac.");
	await buildPage(path.join(root, "dist/web"));
	fs.rmSync(to, { recursive: true, force: true });
	run("/usr/bin/ditto", path.join(root, "node_modules/electron/dist/Electron.app"), to);

	// Only what runs: the sources, the page, and the packages they need.
	for (const f of ["package.json", "LICENSE", "NOTICE", "src", "dist/web"]) fs.cpSync(path.join(root, f), path.join(app, f), { recursive: true });
	for (const dir of run("npm", "ls", "--omit=dev", "--all", "--parseable").trim().split("\n").slice(1)) {
		const packed = path.join(app, path.relative(root, dir));
		// A package's own packages are named by themselves. What only an editor or a debugger reads stays here.
		fs.cpSync(dir, packed, { recursive: true, filter: (f) => path.relative(dir, f).split(path.sep)[0] !== "node_modules" && !/\.(map|d\.[cm]?ts)$/.test(f) });
	}

	// Whoever gets the program gets the terms of what it is made of.
	for (const f of ["LICENSE", "LICENSES.chromium.html"]) fs.copyFileSync(path.join(root, "node_modules/electron/dist", f), path.join(inside, "Resources", f === "LICENSE" ? "LICENSE.electron" : f));

	const icons = path.join(root, "dist/Oohki.iconset");
	fs.rmSync(icons, { recursive: true, force: true });
	fs.mkdirSync(icons);
	for (const size of [16, 32, 128, 256, 512]) for (const twice of [1, 2]) run("/usr/bin/sips", "-z", `${size * twice}`, `${size * twice}`, path.join(root, "assets/icon.png"), "--out", path.join(icons, `icon_${size}x${size}${twice === 2 ? "@2x" : ""}.png`));
	run("/usr/bin/iconutil", "-c", "icns", icons, "-o", path.join(inside, "Resources/Oohki.icns"));
	fs.rmSync(icons, { recursive: true });
	fs.rmSync(path.join(inside, "Resources/electron.icns"), { force: true });
	fs.rmSync(path.join(inside, "Resources/default_app.asar"), { force: true });

	fs.renameSync(path.join(inside, "MacOS/Electron"), path.join(inside, "MacOS/Oohki"));
	const facts = { CFBundleName: "Oohki", CFBundleDisplayName: "Oohki", CFBundleExecutable: "Oohki", CFBundleIconFile: "Oohki.icns", CFBundleIdentifier: "app.oohki.mac", CFBundleShortVersionString: version, CFBundleVersion: version, LSApplicationCategoryType: "public.app-category.productivity" };
	for (const [key, value] of Object.entries(facts)) run("/usr/bin/plutil", "-replace", key, "-string", value, path.join(inside, "Info.plist"));
	// Oohki asks for none of these, and loads nothing from outside.
	for (const key of ["ElectronAsarIntegrity", "NSAppTransportSecurity", "NSAudioCaptureUsageDescription", "NSBluetoothAlwaysUsageDescription", "NSBluetoothPeripheralUsageDescription", "NSCameraUsageDescription", "NSMicrophoneUsageDescription"]) run("/usr/bin/plutil", "-remove", key, path.join(inside, "Info.plist"));
	// Another program could start this one as a plain Node, with code of its own, and be Oohki to the Mac: with its keys and what it was allowed.
	await flipFuses(to, { version: FuseVersion.V1, [FuseV1Options.RunAsNode]: false, [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false, [FuseV1Options.EnableNodeCliInspectArguments]: false });
	sign(by);
	console.log(`${path.relative(root, to)}: ${run("/usr/bin/du", "-sh", to).split("\t")[0]!.trim()}`);
}

/** The file that people download: opened, it shows the program beside the folder that it is dragged into. */
export function makeImage(name: string): string {
	const image = path.join(root, "dist", name), shown = path.join(root, "dist/image");
	fs.rmSync(shown, { recursive: true, force: true }); fs.mkdirSync(shown);
	run("/bin/cp", "-Rc", to, shown);
	fs.symlinkSync("/Applications", path.join(shown, "Applications"));
	run("/usr/bin/hdiutil", "create", "-volname", "Oohki", "-srcfolder", shown, "-format", "ULMO", "-ov", image);
	fs.rmSync(shown, { recursive: true });
	return image;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await makeApp();
