// The Bot layer (src/bot) stands on kiso's public packages and nothing of Oohki's: the app may use it, never the other
// way round. That is what keeps it usable by another product later. No file anywhere reaches into kiso's internals.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Every module name a source file mentions. A match inside a comment or a string is reported too: better loud than blind.
 *  Only what the Mac's own script language brings in is no module of ours. */
function modulesIn(source: string): string[] {
	const named = [...source.matchAll(/(?<!\bObjC\.)\b(?:from|import|require)\s*\(?\s*(["'`])([^"'`]+)\1/g)].map((m) => m[2]!);
	const computed = [...source.matchAll(/\b(?:import|require)\s*\(\s*(?!["'`])[^)]/g)].map(() => "(a computed name)");
	return [...named, ...computed];
}

function sourceFiles(dir: string): string[] {
	if (!fs.existsSync(dir)) return [];
	return fs.readdirSync(dir, { recursive: true, encoding: "utf8" })
		.filter((f) => /\.[cm]?[jt]sx?$/.test(f))
		.map((f) => path.join(dir, f));
}

const KISO = /^@vincemakes\/kiso-[a-z-]+$/;
/** Ways into a kiso package that are published for hosts, besides the package itself. */
const KISO_DOORS = new Set(["@vincemakes/kiso-server/http"]);

export function layerProblems(root: string): string[] {
	const problems: string[] = [];
	const bot = path.join(root, "src", "bot");
	for (const file of sourceFiles(path.join(root, "src"))) {
		const inBot = file.startsWith(bot + path.sep);
		for (const name of modulesIn(fs.readFileSync(file, "utf8"))) {
			const where = `${path.relative(root, file)} uses ${name}`;
			if (name.startsWith("@vincemakes/") && !KISO.test(name) && !KISO_DOORS.has(name)) {
				problems.push(`${where}: only kiso's public packages, not their insides`);
				continue;
			}
			if (!inBot) continue;
			const allowed = name.startsWith("node:") || KISO.test(name)
				|| (name.startsWith(".") && path.resolve(path.dirname(file), name).startsWith(bot + path.sep));
			if (!allowed) problems.push(`${where}: the Bot layer may use Node, kiso and itself only`);
		}
	}
	return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const problems = layerProblems(process.cwd());
	for (const p of problems) console.error(p);
	console.log(problems.length ? `layers: ${problems.length} problem(s)` : "layers: ok");
	process.exitCode = problems.length ? 1 : 0;
}
