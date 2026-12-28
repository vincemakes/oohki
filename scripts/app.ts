// dist/Oohki.app: Electron's own program with Oohki inside it. Signed for the computer it is made on and no other.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildPage } from "./build.ts";

if (process.platform !== "darwin") throw new Error("This makes the program for a Mac, on a Mac.");
const root = path.resolve(import.meta.dirname, ".."), to = path.join(root, "dist/Oohki.app"), inside = path.join(to, "Contents"), app = path.join(inside, "Resources/app");
const run = (tool: string, ...args: string[]): string => execFileSync(tool, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version: string };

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
const facts = { CFBundleName: "Oohki", CFBundleDisplayName: "Oohki", CFBundleExecutable: "Oohki", CFBundleIconFile: "Oohki.icns", CFBundleIdentifier: "io.github.vincemakes.oohki", CFBundleShortVersionString: version, CFBundleVersion: version, LSApplicationCategoryType: "public.app-category.productivity" };
for (const [key, value] of Object.entries(facts)) run("/usr/bin/plutil", "-replace", key, "-string", value, path.join(inside, "Info.plist"));
// Oohki asks for none of these, and loads nothing from outside.
for (const key of ["ElectronAsarIntegrity", "NSAppTransportSecurity", "NSAudioCaptureUsageDescription", "NSBluetoothAlwaysUsageDescription", "NSBluetoothPeripheralUsageDescription", "NSCameraUsageDescription", "NSMicrophoneUsageDescription"]) run("/usr/bin/plutil", "-remove", key, path.join(inside, "Info.plist"));
run("/usr/bin/codesign", "--force", "--deep", "--sign", "-", to);
run("/usr/bin/codesign", "--verify", "--deep", "--strict", to);
console.log(`${path.relative(root, to)}: ${run("/usr/bin/du", "-sh", to).split("\t")[0]!.trim()}`);
