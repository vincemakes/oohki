// A command in the sandbox cannot ask the system whom to trust, and Python has no list of its own.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { brain } from "./brain.ts";
import { begin, stand, todo } from "./stand.ts";

test("their commands know whom to trust; the program itself is not told", async () => {
	for (const by of ["claude", "codex"] as const) {
		const b = brain({ by }); await b.say("Hello."); const s = stand({ by }); await begin(s, todo({ says: "ok" }), { ground: "own" }).end;
		// So with a Bot, and with one that only does a piece of work for it.
		for (const { env, args } of [b.stand.calls()[0]!, s.calls()[0]!]) {
			assert.equal(env["SSL_CERT_FILE"], process.env["SSL_CERT_FILE"]); const list = by === "claude" ? /:-(.+)\}"$/m.exec(fs.readFileSync(env["CLAUDE_ENV_FILE"]!, "utf8"))![1]! : /SSL_CERT_FILE"?\s*=\s*"([^"]+)"/.exec(args.find((a) => a.startsWith("shell_environment_policy"))!)![1]!;
			assert.match(fs.readFileSync(list, "utf8"), /^-----BEGIN CERTIFICATE-----/); assert.ok(path.relative(env["TMPDIR"]!, list).startsWith(".."), "where no command can write");
		}
		await b.close();
	}
});
