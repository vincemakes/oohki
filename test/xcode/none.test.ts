// A computer without Xcode: Apple's small package of tools for the terminal, or not a Mac.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome } from "../bot/scripted.ts";

const small = path.join(newHome(), "CommandLineTools"); fs.mkdirSync(path.join(small, "usr/bin"), { recursive: true }); process.env["DEVELOPER_DIR"] = small;
const { xcode } = await import("../../src/xcode/index.ts"), { hasXcode } = await import("../../src/xcode/held.ts");

test("there is no such tool, and nothing is watched for it", () => {
	const never = (): never => { throw new Error("asked"); }; assert.equal(hasXcode(), false); assert.deepEqual(xcode("nest", { boxOf: never, reaches: never }, { counts: never }), []);
});
