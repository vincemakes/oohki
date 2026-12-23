// The page, as three files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");

export async function buildPage(to: string): Promise<void> {
	fs.rmSync(to, { recursive: true, force: true });
	await build({
		absWorkingDir: root, entryPoints: { app: "src/web/main.tsx" }, outdir: to, bundle: true, format: "esm", target: "es2023", jsx: "automatic", minify: true, legalComments: "eof",
		define: { "process.env.NODE_ENV": '"production"' }, logLevel: "warning",
	});
	for (const f of ["index.html", "app.css"]) fs.copyFileSync(path.join(root, "src/web", f), path.join(to, f));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const to = path.join(root, "dist/web");
	await buildPage(to);
	console.log(`page: ${Math.round(fs.statSync(path.join(to, "app.js")).size / 1024)} kB`);
}
