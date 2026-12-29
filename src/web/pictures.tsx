// Pictures and other files: made ready to be sent, and shown where they were said, those of the person and those of a Bot.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MOST_BYTES, type PageSent } from "../app/api.ts";
import { unsaid } from "../bot/turns.ts";
import { Copy } from "./copy.tsx";
import { Icon } from "./icons.tsx";
import { ask, fetched } from "./live.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

/** One that waits in the box. `url`: all of it. `name`: it is no picture, and is sent as the file it is. */
export interface Ready { readonly key: string; readonly url: string; readonly name?: string }

/** So many points on its longer side at most. The models make a larger one smaller themselves, and small writing can still be read. */
const SIDE = 2_000;
const KINDS = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const whole = (file: Blob): Promise<string> => new Promise((ok, failed) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => failed(r.error); r.readAsDataURL(file); });

/** A picture is drawn smaller when it is too large, or of a kind that no model takes. Undefined: it cannot be read, as a folder cannot. */
export async function ready(file: File): Promise<Ready | undefined> {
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
	} catch { /* no picture, or none that can be opened here */ }
	try { return { key: crypto.randomUUID(), url: await whole(file), name: file.name }; } catch { return undefined; }
}
export const inBase64 = ({ url }: Ready): string => url.slice(url.indexOf(",") + 1);

/** Asked for once, by name. They do not change. */
const had = new Map<string, string>();
/** `what`: what it is, as its Bot says. `instead`: when it cannot be shown here. */
export function Shot({ name, what = "", instead }: { readonly name: string; readonly what?: string; readonly instead?: ReactNode }): ReactNode {
	const [url, setUrl] = useState(had.get(name)), [open, setOpen] = useState(false), [bad, setBad] = useState(false), film = /\.(mp4|mov|webm)$/.test(name), does = film ? t.picture.play : t.picture.see;
	useEffect(() => {
		if (url) return;
		let here = true;
		fetched(name).then((at) => { had.set(name, at); if (here) setUrl(at); }, () => { if (here) setBad(true); });
		return () => { here = false; };
	}, [name, url]);
	if (bad && instead) return instead;
	return <>
		<button type="button" className={film ? "shot film" : "shot"} aria-label={what ? `${does}: ${plain(what)}` : does} title={plain(what) || does} disabled={!url} onClick={() => setOpen(true)}>{url && (film
			// The very first moment is often still empty.
			? <><video src={`${url}#t=0.1`} preload="metadata" muted playsInline onError={() => setBad(true)} /><Icon name="play" /></>
			: <img src={url} alt="" onError={() => setBad(true)} />)}</button>
		{open && <Large url={url!} film={film} close={() => setOpen(false)} />}
	</>;
}

function Large({ url, film, close }: { readonly url: string; readonly film: boolean; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null);
	useEffect(() => { dialog.current!.showModal(); }, []);
	return <dialog ref={dialog} className="large" aria-label={film ? t.picture.film : t.picture.one} onClose={close} onClick={() => dialog.current!.close()}>{film ? <video src={url} controls autoPlay onClick={(e) => e.stopPropagation()} /> : <img src={url} alt="" />}<button type="button" aria-label={t.picture.close} title={t.picture.close}><Icon name="close" /></button></dialog>;
}

/** What a file is called, with its ending also when it is long. */
export const short = (name: string): string => { const all = [...plain(name)]; return all.length > 40 ? `${all.slice(0, 24).join("").trimEnd()}\u2026${all.slice(-14).join("").trimStart()}` : all.join(""); };
/** A file by its name. `name`: under which it is kept. */
function Paper({ name }: { readonly name: string }): ReactNode {
	const [bad, setBad] = useState(false), called = name.slice(name.lastIndexOf("/") + 1);
	return <button type="button" className="paper" title={bad ? t.picture.gone : `${t.picture.open}: ${plain(called)}`} onClick={() => void ask("openSent", { name }).then(({ ok }) => setBad(!ok), () => setBad(true))}><Icon name="file" /><span>{short(called)}</span></button>;
}

/** What the person has said. The pictures and files stand over the words, as they did in the box. */
export function Mine({ id, found = false, pictures = [], files = [], question, children }: PageSent & { readonly id: string; readonly found?: boolean; /** What they answer with it. */ readonly question?: string | undefined; readonly children: string }): ReactNode {
	const sent = pictures.length + files.length > 0, words = !sent || children !== unsaid(files), mark = found ? " found" : "";
	return <>
		{sent && <div id={words ? undefined : id} className={words ? "shots" : `shots${mark}`}>{pictures.map((name, i) => <Shot key={`${i} ${name}`} name={name} />)}{files.map((name, i) => <Paper key={`${i} ${name}`} name={name} />)}</div>}
		{words && <div id={id} className={`me${mark}`}>{question && <small>{plain(question)}</small>}{children}<Copy says={children} /></div>}
	</>;
}
