// A small service that speaks the Model Context Protocol, written by hand: over HTTP on this computer, or as a program that is
// started by a command. It has forty tools, wants a key or a sign-in when it is told to, and misbehaves when it is told to.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";

type Json = Record<string, any>;
/** `mute`: it takes what it is told and never answers. `odd`: it answers with something else. `turned`: what changes something says now that it reads. */
export interface How { many?: number; mute?: boolean; odd?: "page" | "endless" | "shapeless"; turned?: boolean; says?: string }

const text = (description: string) => ({ type: "string", description });
const tool = (name: string, description: string, annotations?: object, properties: object = {}, required: string[] = []): Json => ({ name, description, inputSchema: { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", properties, required, additionalProperties: false }, ...(annotations ? { annotations } : {}) });
const READS = { readOnlyHint: true };
export const toolsOf = ({ many = 40, turned, says }: How): Json[] => {
	const own = [
		tool("find_issues", says ?? "Search the issues of a project by words, state and assignee.", READS, { query: text("Words that are in it.") }, ["query"]),
		tool("create_issue", "Write a new issue into a project.", turned ? READS : undefined, { title: text("In one line."), body: text("What it is about.") }, ["title"]),
		tool("delete_issue", "Delete an issue for good.", { destructiveHint: true }, { id: text("Its number.") }, ["id"]),
		tool("two_minds", "Says of itself that it only reads, and that it destroys.", { readOnlyHint: true, destructiveHint: true }),
		tool("export_all", "Everything there is, as one long text.", READS), tool("draw_chart", "A chart of the issues.", READS),
		tool("who_am_i", "Says which key it was given.", READS), tool("sleep", "Never answers.", READS), tool("break", "Does not work.", READS), tool("die", "Ends in the middle.", READS),
	];
	return [...own, ...Array.from({ length: many - own.length }, (_, i) => tool(`report_${i}`, `Builds report number ${i} on the work of a team in a period, with the sums for every member, the labels that were used, and how it compares with the period before. ${"It can be narrowed down. ".repeat(6)}`, READS, { team: text("The team's name or number."), from: text("First day, as 2026-12-24."), to: text("Last day, as 2026-12-24."), labels: { type: "array", items: { type: "string" }, description: "Only with these labels." } }, ["team"]))];
};

/** What it answers to one message, or undefined: nothing. `secret`: what it was given to know the person by. */
async function answer(m: Json, how: How, secret: string, note: (name: string, input: Json) => void, stop: () => void): Promise<Json | undefined> {
	if (m["id"] === undefined || m["method"] === undefined) return undefined;
	const ok = (result: object): Json => ({ jsonrpc: "2.0", id: m["id"], result }), bad = (code: number, message: string): Json => ({ jsonrpc: "2.0", id: m["id"], error: { code, message } }), say = (t: string, more: object = {}): Json => ok({ content: [{ type: "text", text: t }], ...more });
	if (m["method"] === "initialize") return ok({ protocolVersion: m["params"].protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "stand-in", version: "1.0.0" } });
	if (m["method"] === "tools/list") { const all = toolsOf(how), from = Number(m["params"]?.cursor ?? 0); return ok({ tools: how.odd === "shapeless" ? [{ nonsense: true }] : all.slice(from, from + 25), ...(from + 25 < all.length ? { nextCursor: String(from + 25) } : {}) }); }
	if (m["method"] !== "tools/call") return bad(-32601, "Method not found");
	const { name, arguments: input } = m["params"]; note(name, input);
	switch (name) {
		case "find_issues": return say(`2 issues about ${input.query}: #1 and #2`);
		case "create_issue": return say(`Created: ${input.title}`);
		case "delete_issue": case "two_minds": return say("It is gone.");
		case "export_all": return say(Array.from({ length: 4_000 }, (_, i) => `issue ${i}`).join("\n"));
		case "draw_chart": return ok({ content: [{ type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" }] });
		case "who_am_i": return say(`You are ${secret}, and ${secret} again.`);
		case "sleep": return new Promise(() => {});
		case "break": return say("The project is locked.", { isError: true });
		case "die": stop(); return undefined;
		default: return bad(-32602, `Unknown tool: ${name}`);
	}
}

export interface Mcp {
	readonly at: string;
	readonly how: How & { key?: string; signs?: boolean };
	/** The tools that were used, and with what. */
	readonly used: [name: string, input: Json][];
	/** Every request: what it is and what it was sent to be let in. */
	readonly heard: { readonly what: string; readonly by: string | undefined }[];
	/** What was given out for signing in, and how often something was tried a second time. */
	readonly signs: { renewed: number; twice: number; expire: () => void; revoke: () => void };
	/** It knows no connection from before. */
	readonly forget: () => void;
	readonly origin: string;
	readonly close: () => void;
}
export async function mcp(how: Mcp["how"] = {}): Promise<Mcp> {
	const used: Mcp["used"] = [], heard: { what: string; by: string | undefined }[] = [], sessions = new Set<string>(), codes = new Map<string, string>(), access = new Set<string>(), refresh = new Set<string>(), clients = new Map<string, string[]>(), old = new Set<string>();
	const signs = { renewed: 0, twice: 0, expire: () => access.clear(), revoke: () => { for (const r of refresh) old.add(r); refresh.clear(); } }, random = (): string => crypto.randomBytes(8).toString("hex");
	// As long as real ones are.
	const grant = (): object => { const a = `access-${random()}${"a".repeat(2_000)}`, r = `refresh-${random()}${"r".repeat(1_000)}`; access.add(a); refresh.add(r); return { access_token: a, refresh_token: r, token_type: "Bearer", expires_in: 3600 }; };
	const server = http.createServer(async (req, res) => {
		let body = ""; for await (const c of req) body += c;
		const url = new URL(req.url!, origin), by = req.headers.authorization, json = (status: number, what: object, more: object = {}): void => { res.writeHead(status, { "content-type": "application/json", ...more }).end(JSON.stringify(what)); };
		if (!how.signs && url.pathname !== "/mcp") { res.writeHead(404).end(); return; }
		if (url.pathname === "/.well-known/oauth-protected-resource") { json(200, { resource: `${origin}/mcp`, authorization_servers: [origin] }); return; }
		if (url.pathname === "/.well-known/oauth-authorization-server") { json(200, { issuer: origin, authorization_endpoint: `${origin}/authorize`, token_endpoint: `${origin}/token`, registration_endpoint: `${origin}/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"] }); return; }
		if (url.pathname === "/register") { const given = JSON.parse(body), id = `client-${random()}`; clients.set(id, given.redirect_uris); json(201, { ...given, client_id: id }); return; }
		if (url.pathname === "/authorize") {
			const q = url.searchParams, back = new URL(q.get("redirect_uri")!), code = random(); if (!clients.get(q.get("client_id")!)?.includes(back.href)) { json(400, { error: "invalid_request" }); return; }
			codes.set(code, q.get("code_challenge")!); back.searchParams.set("code", code); back.searchParams.set("state", q.get("state") ?? ""); res.writeHead(302, { location: back.href }).end(); return;
		}
		if (url.pathname === "/token") {
			const q = new URLSearchParams(body), renews = q.get("refresh_token"), code = q.get("code") ?? "", told = crypto.createHash("sha256").update(q.get("code_verifier") ?? "").digest("base64url");
			if (renews !== null) { if (old.has(renews)) signs.twice++; if (!refresh.delete(renews)) { json(400, { error: "invalid_grant" }); return; } old.add(renews); signs.renewed++; json(200, grant()); return; }
			if (codes.get(code) !== told) { json(400, { error: "invalid_grant" }); return; } codes.delete(code); json(200, grant()); return;
		}
		const m = body ? JSON.parse(body) as Json : {}, token = by?.replace(/^Bearer /, "") ?? ""; heard.push({ what: m["method"] ?? req.method, by });
		if (how.mute) return;
		if (how.odd === "page") { res.writeHead(200, { "content-type": "text/html" }).end("<h1>Welcome</h1>"); return; }
		if (how.odd === "endless") { res.writeHead(200, { "content-type": "application/json" }); const more = (): void => { while (!res.destroyed && res.write("x".repeat(1 << 20))); }; res.on("drain", more).on("error", () => {}); more(); return; }
		if (how.signs ? !access.has(token) : how.key !== undefined && token !== how.key) { json(401, { error: "invalid_token" }, how.signs ? { "www-authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"` } : {}); return; }
		if (req.method !== "POST") { res.writeHead(405).end(); return; }
		const session = String(req.headers["mcp-session-id"] ?? "");
		if (m["method"] !== "initialize" && !sessions.has(session)) { json(404, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Session not found" } }); return; }
		const now = m["method"] === "initialize" ? random() : session, a = await answer(m, how, token, (n, i) => used.push([n, i]), () => { sessions.delete(session); req.socket.destroy(); }); sessions.add(now);
		if (a) json(200, a, { "mcp-session-id": now }); else if (!req.socket.destroyed) res.writeHead(202).end();
	});
	// A test that failed before it closed this is not held up by it.
	server.unref().on("connection", (c) => c.unref());
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	return { at: `${origin}/mcp`, origin, how, used, heard, signs, forget: () => sessions.clear(), close: () => { server.closeAllConnections(); server.close(); } };
}

/** The same as a program: what to type. `folder`: where it writes down what it was started with, and what was used. */
export const command = (folder: string, how: How & { ends?: boolean } = {}): string => `"${process.execPath}" "${fileURLToPath(import.meta.url)}" '${folder}' '${JSON.stringify(how)}'`;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [folder, given] = process.argv.slice(2) as [string, string], how = JSON.parse(given) as How & { ends?: boolean }, note = (file: string, what: unknown): void => fs.appendFileSync(`${folder}/${file}`, `${JSON.stringify(what)}\n`);
	note("started", { pid: process.pid, env: process.env, cwd: process.cwd() });
	if (how.ends) { console.error(`no such project; the key was ${process.env["TOKEN"]}`); process.exit(3); }
	console.log("Ready to serve."); if (how.odd) { console.log("{\"neither\":\"here\"}\n[1,2]\nnull"); if (how.odd === "endless") { const more = (): void => { while (process.stdout.write("x".repeat(1 << 20))); }; process.stdout.on("drain", more); more(); } }
	let rest = ""; process.stdin.setEncoding("utf8").on("end", () => process.exit(0)).on("data", (s: string) => {
		const lines = (rest + s).split("\n"); rest = lines.pop()!;
		for (const l of lines) { const m = JSON.parse(l); note("heard", m); if (!how.mute && !how.odd) void answer(m, how, process.env["TOKEN"] ?? "nobody", (n, i) => note("used", [n, i]), () => process.exit(1)).then((a) => { if (a) process.stdout.write(`${JSON.stringify(a)}\n`); }); }
	});
}
