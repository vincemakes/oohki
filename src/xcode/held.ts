// Xcode's programs in the box of a Bot's commands: what they need besides, and nothing else is opened.
import fs from "node:fs";
import path from "node:path";
import { canBox, developerFolder, writeWhole, type Boxed } from "../bot/index.ts";

/** Apple's small package of tools for the terminal has neither simulators nor xcodebuild. */
export const hasXcode = (): boolean => canBox && fs.existsSync(path.join(developerFolder(), "usr/bin/simctl"));

/** Where they put their work whatever they are told. Beside it are the pipes of a helper that they share with all of this person's
 *  builds: those stay shut, and then they take one of their own, which ends with the command. */
const RULES = String.raw`(allow file-read-data file-read-xattr file-write* (regex #"^/private/var/folders/[^/]+/[^/]+/T/(TemporaryItems/NSIRD_|TemporaryDirectory\.|swbuild\.tmp\.|ResultBundle_|actool-|ibtoold-|Untitled-[^/]+\.uicatalog|[0-9A-F]+-[0-9A-F]+-[0-9A-F]+-[0-9A-F]+-[0-9A-F]+)"))
(allow mach-lookup (global-name-prefix "com.apple.CoreSimulator."))`;

/** They hold what they start in a sandbox of their own, and within another one the system refuses that. The system's xcrun looks
 *  up where they are in a file that all programs share. Tests in a simulator would wait for ever: see tests.ts. */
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

/** The same box with room for them. They keep a lot in the Library of whoever they work for, so a Bot has a home, and it lasts. */
export function held(box: Boxed): Boxed {
	const home = path.join(box.scratch, "home"), at = path.join(box.scratch, "xcode"), bin = path.join(at, "bin"), settings = path.join(at, "held.xcconfig"), modules = path.join(home, "Library/Caches/modules");
	for (const d of [home, bin]) fs.mkdirSync(d, { recursive: true });
	for (const name of ["xcodebuild", "xcrun", "swift", "swiftc"]) writeWhole(path.join(bin, name), HELD, 0o755);
	writeWhole(settings, SETTINGS);
	return {
		...box, own: [...box.own, home], rules: RULES, programs: async () => [bin, ...await box.programs?.() ?? []],
		env: { DEVELOPER_DIR: developerFolder(), HOME: home, CFFIXED_USER_HOME: home, XCODE_XCCONFIG_FILE: settings, CLANG_MODULE_CACHE_PATH: modules, SWIFTPM_MODULECACHE_OVERRIDE: modules },
	};
}
