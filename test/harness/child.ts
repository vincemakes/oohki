// A process to be killed while work is handed over. Prints READY when it stands where the test wants it dead.
import fs from "node:fs";
import path from "node:path";
import { until } from "../bot/scripted.ts";
import { desk, give } from "./desk.ts";
import { repository, type By } from "./stand.ts";

const [, , home, where, by] = process.argv as [string, string, string, string, By];
const d = desk({ home, yes: true, by }), repo = repository(path.join(d.person, "shop")), go = path.join(home, "go"); d.open(repo);
const ready = (): never => { console.log("READY"); for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_000); };
if (where === "copying" || where === "early" || where === "untold") {
	// Dies right after it is stored: that there is such work, that there is such a session, or that it has ended.
	const rename = fs.renameSync;
	fs.renameSync = (from, to) => { rename(from, to); if (String(to).endsWith("work.json")) { const w = JSON.parse(fs.readFileSync(to, "utf8")); if (where === "copying" || (where === "early" ? w.session : w.state !== "running")) ready(); } };
}
if (where === "untold") fs.writeFileSync(go, "");
void d.say(give({ to: by, folder: repo }, { write: "once" }, ...(where === "asking" ? [by === "codex" ? { run: "x", net: true } : { net: "example.com" }] : [{ wait: go }]), { says: "The end." }));
setInterval(() => {}, 1_000);
if (where === "middle") await until(() => { const w = d.works.of("nest")[0]; return w && fs.existsSync(path.join(w.place, "once")); });
if (where === "asking") await until(() => d.works.of("nest")[0]?.asks.length);
if (where === "middle" || where === "asking") console.log("READY");
