// The page, as three files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");

/** Each file is put there whole, so it can be read, or built once more, at the same moment. */
export async function buildPage(to: string): Promise<void> {
	const { outputFiles } = await build({
		absWorkingDir: root, entryPoints: { app: "src/web/main.tsx" }, outdir: to, write: false, bundle: true, format: "esm", target: "es2023", jsx: "automatic", minify: true, legalComments: "eof",
		define: { "process.env.NODE_ENV": '"production"' }, logLevel: "warning",
	});
	fs.mkdirSync(to, { recursive: true });
	for (const [name, content] of [...outputFiles.map((f) => [path.basename(f.path), f.contents] as const), ...["index.html", "app.css"].map((f) => [f, fs.readFileSync(path.join(root, "src/web", f))] as const)]) {
		const file = path.join(to, name), part = `${file}.${process.pid}`;
		fs.writeFileSync(part, content);
		fs.renameSync(part, file);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const to = path.join(root, "dist/web");
	await buildPage(to);
	console.log(`page: ${Math.round(fs.statSync(path.join(to, "app.js")).size / 1024)} kB`);
}
