// Pictures: made ready to be sent, and shown where they were said.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MOST_BYTES } from "../app/api.ts";
import { NO_WORDS } from "../bot/turns.ts";
import { Icon } from "./icons.tsx";
import { ask } from "./live.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

/** One that waits in the box. `url`: all of it. */
export interface Ready { readonly key: string; readonly url: string }

/** So many points on its longer side at most. The models make a larger one smaller themselves, and small writing can still be read. */
const SIDE = 2_000;
const KINDS = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const whole = (file: Blob): Promise<string> => new Promise((ok, failed) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => failed(r.error); r.readAsDataURL(file); });

/** Drawn smaller when it is too large, or of a kind that no model takes. Undefined: this is no picture, or none that can be opened here. */
export async function ready(file: Blob): Promise<Ready | undefined> {
	try {
		const seen = await createImageBitmap(file), by = Math.min(1, SIDE / Math.max(seen.width, seen.height)), key = crypto.randomUUID();
		if (by === 1 && file.size <= MOST_BYTES && KINDS.has(file.type)) { seen.close(); return { key, url: await whole(file) }; }
		const canvas = document.createElement("canvas"), brush = canvas.getContext("2d")!;
		canvas.width = Math.max(1, Math.round(seen.width * by)); canvas.height = Math.max(1, Math.round(seen.height * by));
		brush.imageSmoothingQuality = "high"; brush.drawImage(seen, 0, 0, canvas.width, canvas.height); seen.close();
		// Writing stays sharp in the one, a photo stays small in the other.
		const sharp = file.type === "image/jpeg" ? "" : canvas.toDataURL("image/png");
		if (sharp && sharp.length * 3 / 4 <= MOST_BYTES) return { key, url: sharp };
		brush.globalCompositeOperation = "destination-over"; brush.fillStyle = "#fff"; brush.fillRect(0, 0, canvas.width, canvas.height);
		return { key, url: canvas.toDataURL("image/jpeg", .9) };
	} catch { return undefined; }
}
export const inBase64 = ({ url }: Ready): string => url.slice(url.indexOf(",") + 1);

/** Asked for once, by name. They do not change. */
const had = new Map<string, string>();
function Shot({ name }: { readonly name: string }): ReactNode {
	const [url, setUrl] = useState(had.get(name)), [open, setOpen] = useState(false);
	useEffect(() => {
		if (url) return;
		let here = true;
		ask("picture", { name }).then((p) => { had.set(name, p.url); if (here) setUrl(p.url); }, () => {});
		return () => { here = false; };
	}, [name, url]);
	return <>
		<button type="button" className="shot" aria-label={t.picture.see} title={t.picture.see} disabled={!url} onClick={() => setOpen(true)}>{url && <img src={url} alt="" />}</button>
		{open && <Large url={url!} close={() => setOpen(false)} />}
	</>;
}

function Large({ url, close }: { readonly url: string; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null);
	useEffect(() => { dialog.current!.showModal(); }, []);
	return <dialog ref={dialog} className="large" aria-label={t.picture.one} onClose={close} onClick={() => dialog.current!.close()}><img src={url} alt="" /><button type="button" aria-label={t.picture.close} title={t.picture.close}><Icon name="close" /></button></dialog>;
}

/** What the person has said. The pictures stand over the words, as they did in the box. */
export function Mine({ id, found = false, pictures, question, children }: { readonly id: string; readonly found?: boolean; readonly pictures?: readonly string[] | undefined; /** What they answer with it. */ readonly question?: string | undefined; readonly children: string }): ReactNode {
	const words = !pictures || children !== NO_WORDS, mark = found ? " found" : "";
	return <>
		{pictures && <div id={words ? undefined : id} className={words ? "shots" : `shots${mark}`}>{pictures.map((name, i) => <Shot key={`${i} ${name}`} name={name} />)}</div>}
		{words && <div id={id} className={`me${mark}`}>{question && <small>{plain(question)}</small>}{children}</div>}
	</>;
}
