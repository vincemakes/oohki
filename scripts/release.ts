// dist/Oohki-<version>.dmg, for everybody: signed with the "Developer ID" of whoever publishes it, and looked through by Apple.
// Without both a Mac refuses to open what was downloaded (0033). Nothing is published here.
import fs from "node:fs";
import path from "node:path";
import { makeApp, makeImage, root, run, to, version } from "./app.ts";

/** Under this name Apple's notarytool keeps the sign-in, in the keychain. */
const PROFILE = "oohki";

const known = [...run("/usr/bin/security", "find-identity", "-v", "-p", "codesigning").matchAll(/([0-9A-F]{40}) "Developer ID Application: /g)].map((m) => m[1]!);
if (known.length !== 1) throw new Error(`${known.length} certificates "Developer ID Application" in this keychain, and it takes one. CONTRIBUTING.md says how to get it.`);
if (run("git", "status", "--porcelain")) throw new Error("There is work here that is in no commit. What is released is what is in the repository.");
// Only what has the version's tag is called by the version alone.
const at = run("git", "rev-parse", "--short", "HEAD").trim(), released = run("git", "tag", "--points-at", "HEAD").split("\n").includes(`v${version}`);

await makeApp(known[0]);
const image = makeImage(`Oohki-${version}${released ? "" : `-${at}`}.dmg`);
run("/usr/bin/codesign", "--sign", known[0]!, "--timestamp", image);

console.log("Apple looks at it now. That takes some minutes.");
const { id, status } = JSON.parse(run("/usr/bin/xcrun", "notarytool", "submit", image, "--keychain-profile", PROFILE, "--wait", "--output-format", "json")) as { id: string; status: string };
if (status !== "Accepted") throw new Error(`Apple says ${status}:\n${run("/usr/bin/xcrun", "notarytool", "log", id, "--keychain-profile", PROFILE)}`);
// Apple's word goes along with it, for a Mac that is not on the internet.
run("/usr/bin/xcrun", "stapler", "staple", image);
run("/usr/sbin/spctl", "--assess", "--type", "open", "--context", "context:primary-signature", image);
run("/usr/sbin/spctl", "--assess", "--type", "execute", to);
console.log(`${path.relative(root, image)}: ${Math.round(fs.statSync(image).size / 1e6)} MB, and a Mac opens it.`);
