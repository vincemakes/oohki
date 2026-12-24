// Signing in to a service in the person's own browser. The package speaks OAuth; here is who waits for the answer, how long,
// and what is kept of it. Oohki never sees a password.
import http from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { auth, type OAuthClientMetadata, type OAuthClientProvider, type OAuthDiscoveryState, type StoredOAuthClientInformation, type StoredOAuthTokens } from "@modelcontextprotocol/client";
import { mayAsk, measured, ServiceError, type Door } from "./link.ts";

/** What is kept: under which name Oohki is known there, and what it is let in with. `back`: where the browser was sent back to. */
export interface Signed { readonly client: StoredOAuthClientInformation; readonly tokens: StoredOAuthTokens; readonly back: string }

/** How long a sign-in is waited for. */
const PATIENCE = 600_000;

/** What the package asks for on the way, and is told to keep. */
class Papers implements OAuthClientProvider {
	readonly sdkLogger = {};
	readonly redirectUrl: string;
	readonly word = randomBytes(24).toString("base64url");
	/** Where the person has to go. */
	at: URL | undefined;
	/** What was kept is worth nothing any more. */
	gone = false;
	#client: StoredOAuthClientInformation | undefined;
	#tokens: StoredOAuthTokens | undefined;
	#verifier = "";
	#found: OAuthDiscoveryState | undefined;
	constructor(back: string, signed?: Signed) { this.redirectUrl = back; this.#client = signed?.client; this.#tokens = signed?.tokens; }

	get clientMetadata(): OAuthClientMetadata { return { client_name: "Oohki", redirect_uris: [this.redirectUrl], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }; }
	get signed(): Signed { return { client: this.#client!, tokens: this.#tokens!, back: this.redirectUrl }; }
	state(): string { return this.word; }
	clientInformation(): StoredOAuthClientInformation | undefined { return this.#client; }
	saveClientInformation(client: StoredOAuthClientInformation): void { this.#client = client; }
	tokens(): StoredOAuthTokens | undefined { return this.#tokens; }
	saveTokens(tokens: StoredOAuthTokens): void { this.#tokens = tokens; }
	redirectToAuthorization(at: URL): void { this.at = at; }
	saveCodeVerifier(verifier: string): void { this.#verifier = verifier; }
	codeVerifier(): string { return this.#verifier; }
	saveDiscoveryState(found: OAuthDiscoveryState): void { this.#found = found; }
	discoveryState(): OAuthDiscoveryState | undefined { return this.#found; }
	invalidateCredentials(what: "all" | "client" | "tokens" | "verifier" | "discovery"): void {
		if (what === "all" || what === "tokens") { this.#tokens = undefined; this.gone = true; }
		if (what === "all" || what === "client") this.#client = undefined;
	}
}

/** Another one, without the person. */
export async function renew(service: URL, signed: Signed, door: Door): Promise<Signed> {
	const papers = new Papers(signed.back, signed);
	const how = await auth(papers, { serverUrl: service, ...door, fetchFn: measured(service) }).catch(() => undefined);
	if (how === "AUTHORIZED") return papers.signed;
	// Where the sign-in is looked after may only be down for a moment.
	throw papers.gone || !signed.tokens.refresh_token ? new ServiceError("sign", "The sign-in is no longer good.") : new ServiceError("unreachable", "The sign-in could not be renewed just now.");
}

export interface SigningIn { readonly at: string; readonly signed: Promise<Signed>; readonly close: () => void }
const page = (says: string): string => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Oohki</title><p>${says}</p></html>`;

/** `at` is for the person's browser, which comes back to this computer with the answer. Listened for only until then. */
export async function begin(service: URL, door: Door): Promise<SigningIn> {
	let done = (_: Signed): void => {}, failed = (_: Error): void => {}, taken = false;
	const signed = new Promise<Signed>((d, f) => { done = d; failed = f; }), go = { serverUrl: service, ...door, fetchFn: measured(service) };
	signed.catch(() => {});
	const server = http.createServer((req, res) => {
		const tell = (status: number, says: string): void => { res.writeHead(status, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'", "referrer-policy": "no-referrer", "cache-control": "no-store", connection: "close" }).end(page(says)); };
		const q = new URL(req.url ?? "/", papers.redirectUrl).searchParams, word = Buffer.from(q.get("state") ?? ""), mine = Buffer.from(papers.word);
		// Any page can send a browser here. Only the answer to this very question knows the word.
		if (taken || word.length !== mine.length || !timingSafeEqual(word, mine)) { tell(400, "This is not the answer that Oohki waits for."); return; }
		taken = true;
		const code = q.get("code"), iss = q.get("iss");
		void (code === null ? Promise.reject(new Error("refused")) : auth(papers, { ...go, authorizationCode: code, ...(iss === null ? {} : { iss }) }).then((how) => { if (how !== "AUTHORIZED") throw new Error("not let in"); })).then(
			() => { tell(200, "You are signed in. You can close this page and go back to Oohki."); done(papers.signed); },
			() => { tell(200, "That did not work. Go back to Oohki and try again."); failed(new ServiceError("sign", "The sign-in did not work. Try again.")); }).finally(close);
	});
	await new Promise<void>((r, no) => { server.once("error", no); server.listen(0, "127.0.0.1", r); });
	const papers = new Papers(`http://127.0.0.1:${(server.address() as { port: number }).port}/signed-in`), over = setTimeout(() => close(), PATIENCE).unref();
	const close = (): void => { clearTimeout(over); failed(new ServiceError("sign", "Nobody signed in.")); server.close(); };
	try {
		await auth(papers, go);
		if (!papers.at || !mayAsk(service, papers.at)) throw new Error("nowhere to go");
	} catch { close(); throw new ServiceError("auth", "It wants a key, or a sign-in of a kind that Oohki cannot do."); }
	return { at: papers.at.href, signed, close };
}
