// What a Bot has written is not to be trusted. A page of its gets the files beside it or below, or what its own server has, and
// nothing else: no internet, no other address on this computer, no other file, and nothing of Oohki's.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { net, protocol, session, type Session, type WebContents } from "electron";

const SCHEME = "oohki-page";
/** Where such a page is, as it sees it. */
export const HOME = `${SCHEME}://page/`;
/** Before the app is ready. */
export const prepare = (): void => { protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]); };
export const addressOf = (file: string): string => HOME + encodeURIComponent(path.basename(file));
/** Whether this is such a page, and not Oohki's own. */
export const isHeld = (c: WebContents): boolean => c.session !== session.defaultSession;

let held = 0;
/** `file`: by its real path. `server`: its host. `may`: what it can have when it asks. Told: `lacks`, a file that is not there; `refused`, an address outside. */
export function hold({ file, server }: { readonly file: string; readonly server?: never } | { readonly server: string; readonly file?: never }, { may = [], lacks = () => {}, refused = () => {} }: { readonly may?: readonly string[]; readonly lacks?: (file: string) => void; readonly refused?: (url: string) => void } = {}): Session {
	if (file !== undefined && fs.realpathSync.native(file) !== file) throw new Error("This is not where the file is.");
	const its = session.fromPartition(`held-${process.pid}-${++held}`, { cache: false });
	if (file !== undefined) serve(its, file, lacks);
	its.webRequest.onBeforeRequest(({ url }, answer) => {
		const inside = new RegExp(`^(${SCHEME}|data|blob|devtools):`).test(url) || /^(http|ws):/.test(url) && new URL(url).host === server;
		if (!inside) refused(url);
		answer({ cancel: !inside });
	});
	// What does not go through there finds nobody either.
	void its.setProxy({ proxyRules: "127.0.0.1:9", proxyBypassRules: `<-loopback>${server === undefined ? "" : `;${server}`}` });
	its.setPermissionRequestHandler((_c, what, answer) => answer(may.includes(what)));
	its.setPermissionCheckHandler((_c, what) => may.includes(what));
	its.on("will-download", (e) => e.preventDefault());
	return its;
}
function serve(its: Session, file: string, lacks: (file: string) => void): void {
	const root = path.dirname(file);
	its.protocol.handle(SCHEME, async (ask) => {
		const { pathname } = new URL(ask.url), wanted = path.join(root, decodeURIComponent(pathname));
		try {
			const folder = fs.statSync(wanted).isDirectory();
			// What it names from there on is in that folder, and not beside it.
			if (folder && !pathname.endsWith("/")) return new Response(null, { status: 301, headers: { location: `${HOME}${pathname.replace(/^\/+/, "")}/` } });
			const real = fs.realpathSync.native(folder ? path.join(wanted, "index.html") : wanted);
			// A link in the folder may lead out of it.
			if (real.startsWith(root + path.sep)) return await net.fetch(pathToFileURL(real).href, { headers: ask.headers });
		} catch { /* there is none */ }
		lacks(path.relative(root, wanted));
		return new Response("", { status: 404 });
	});
}

/** For the window it is in: it opens no other, and goes nowhere but to what begins with `home`. */
export function keep(c: WebContents, home: string, wanted: (to: "open" | "go to", url: string) => void = () => {}): void {
	c.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
	c.setWindowOpenHandler(({ url }) => { wanted("open", url); return { action: "deny" }; });
	c.on("will-navigate", (e) => { if (!e.url.startsWith(home)) { e.preventDefault(); wanted("go to", e.url); } });
}
