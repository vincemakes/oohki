// The rules of a command's box, word for word. Whatever else can be done beside the core, nobody's box gets looser by it: a change
// to these is one that somebody has to make here too.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { rules, runBoxed } from "../../src/bot/box.ts";
import { newHome } from "./scripted.ts";

const BOX = { own: ["/o/files"], look: ["/p/Work"], change: ["/p/Site"], shut: ["/p", "/o"], network: false }, NODE = path.dirname(path.dirname(fs.realpathSync(process.execPath)));
const TEXTUTIL = String.raw`(regex #"^/private/var/folders/[^/]+/[^/]+/T/TemporaryItems/NSIRD_textutil_[^/]+(/|$)")`;
const HELD = `(version 1)
(deny default)
(allow process-exec process-fork)
(allow signal process-info* (target same-sandbox))
(allow sysctl-read ipc-posix-sem file-read-metadata file-map-executable)
(allow file-read-data file-read-xattr)
(deny file-read-data file-read-xattr (subpath "/Users") (subpath "/Volumes") (subpath "/private/var/folders") (subpath "/private/tmp") (subpath "/p") (subpath "/o"))
(allow file-read-data file-read-xattr (subpath "/o/files") (subpath "/p/Work") (subpath "/p/Site") (subpath "${NODE}") ${TEXTUTIL})
(allow file-write* (subpath "/o/files") (subpath "/p/Site") ${TEXTUTIL} (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))
(deny file-write* (literal "/o/files") (literal "/p/Site"))
(allow file-write-data (literal "/private/tmp"))
(allow file-read-data file-write-create file-write-unlink (require-all (regex #"^/private/tmp/sh-thd-[0-9]+$") (vnode-type REGULAR-FILE)))
(allow file-ioctl (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))
(allow mach-lookup (global-name "com.apple.system.opendirectoryd.libinfo") (global-name "com.apple.system.opendirectoryd.membership") (global-name "com.apple.system.logger") (global-name "com.apple.system.notification_center"))`;
const NETWORK = `(allow system-socket)
(allow network-outbound (remote ip "*:*") (literal "/private/var/run/mDNSResponder"))
(deny network-outbound (remote ip "localhost:*"))
(allow mach-lookup (global-name "com.apple.SystemConfiguration.configd") (global-name "com.apple.SystemConfiguration.DNSConfiguration") (global-name "com.apple.trustd") (global-name "com.apple.trustd.agent"))`;
const PORT = `(allow system-socket)
(allow network-bind network-inbound (local ip "localhost:4000"))
(allow network-outbound (remote ip "localhost:4000"))`;

test("a box has these rules and no others, and further ones only where they are given, after all of them", () => {
	assert.equal(rules(BOX), `${HELD}\n\n`); assert.equal(rules({ ...BOX, network: true }), `${HELD}\n${NETWORK}\n`); assert.equal(rules({ ...BOX, port: 4000 }), `${HELD}\n\n${PORT}`);
	assert.equal(rules({ ...BOX, rules: "(allow x)" }), `${rules(BOX)}\n(allow x)`);
});

test("what one command's box is given besides is gone with it", { skip: process.platform === "darwin" ? false : "commands run on a Mac only" }, async () => {
	const [own, person, scratch, other] = [0, 0, 0, 0].map(() => fs.realpathSync(newHome())) as [string, string, string, string], box = { own: [own], look: [], change: [], shut: [person], network: false, person, scratch, seconds: 20 };
	fs.writeFileSync(path.join(other, "a.txt"), "there"); const does = (more: object = {}) => runBoxed(`echo "$WORD"; cat ${other}/a.txt`, { ...box, ...more });
	assert.equal((await does()).end, 1); assert.deepEqual(await does({ rules: `(allow file-read-data (subpath "${other}"))`, env: { WORD: "hello", TMPDIR: "/" } }), { output: "hello\nthere", end: 0 }); assert.equal((await does()).end, 1);
	assert.match((await runBoxed("echo $TMPDIR", { ...box, env: { TMPDIR: "/" } })).output, /\/run-/, "but not where its temporary folder is");
});

test("a command may bring text with it (<<) wherever it stands, and gets nothing else of the folder that text goes through", { skip: process.platform === "darwin" ? false : "commands run on a Mac only" }, async () => {
	const [own, look, person, scratch] = [0, 0, 0, 0].map(() => fs.realpathSync(newHome())) as [string, string, string, string];
	const does = (command: string) => runBoxed(command, { own: [own], look: [look], change: [], shut: [person], network: false, person, scratch, seconds: 20 });
	const long = "x".repeat(100_000);
	assert.deepEqual(await does(`cd ${look} && cat <<'EOF'\none $HOME\nEOF\ncat <<< two; bash -c 'cat <<< three'; zsh -c 'cat <<< four'; cat <<EOF | wc -c | tr -d ' '\n${long}\nEOF`), { output: "one $HOME\ntwo\nthree\nfour\n100001", end: 0 });
	assert.deepEqual(fs.readdirSync(look), [], "and leaves nothing where it may only read");
	const theirs = `/private/tmp/sh-thd-${process.pid}${Date.now()}`, other = `/private/tmp/oohki-box-${process.pid}`;
	fs.writeFileSync(theirs, "theirs");
	try {
		for (const command of [`echo more >> ${theirs}`, `: > ${theirs}`, `echo a > ${other}`, `mkdir ${theirs}1`, `ln -s /etc ${theirs}1`, `mv ${theirs} ${other}`, "ls /private/tmp"]) assert.notEqual((await does(command)).end, 0, command);
		assert.equal(fs.readFileSync(theirs, "utf8"), "theirs");
	} finally { for (const f of [theirs, `${theirs}1`, other]) fs.rmSync(f, { force: true, recursive: true }); }
});
