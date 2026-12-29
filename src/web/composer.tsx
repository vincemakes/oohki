// Where the person writes.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { MOST_SENT, MOST_TOGETHER, type Colour, type Requests } from "../app/api.ts";
import { Icon } from "./icons.tsx";
import { RefusedError, type Known } from "./live.ts";
import { inBase64, ready, short, type Ready } from "./pictures.tsx";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

/** What was typed and not sent, by whom it is for. */
const drafts = new Map<string, string>(), waiting = new Map<string, readonly Ready[]>();
/** The card they had before them when they began with it. */
const before = new Map<string, string | undefined>();
const inView = (): boolean => { const [card, all] = [".thread .stack .card:has(em.ask)", ".thread"].map((x) => document.querySelector(x)?.getBoundingClientRect()); return !!card && !!all && card.bottom > all.top && card.top < all.bottom; };
/** Puts something into the box that is open. */
export const typed = new EventTarget();

interface Props {
	readonly id: string;
	readonly known: Known;
	readonly label: string;
	/** Of those who read it: its edge has them while one writes. */
	readonly colours: readonly Colour[];
	/** The only card that asks something there. */
	readonly card: string | undefined;
	readonly send: (said: Pick<Requests["say"], "text" | "pictures" | "files" | "card">) => Promise<unknown>;
	/** What stops what is under way, if something is. */
	readonly stop?: (() => void) | undefined;
	/** It has been told to stop. */
	readonly stopping?: boolean | undefined;
	/** It looks over the edge of the box. */
	readonly peeker?: ReactNode;
	/** Said below while there is nothing else to say. */
	readonly hint?: (text: string) => string;
	/** `put`: writes something where the person was writing. */
	readonly above?: (text: string, put: (words: string) => void) => ReactNode;
	/** Beside what is written. `wrong`: says below why something could not be. */
	readonly beside?: ReactNode;
}

/** Black and white is no colour. One alone goes along the whole edge. */
function edge(colours: readonly Colour[]): CSSProperties | undefined {
	const its = [...new Set(colours)].filter((c) => c !== "ink").map((c) => `color-mix(in srgb, var(--${c}) 62%, var(--card))`);
	return its.length ? { "--of": [...its, its[0]!].slice(0, Math.max(2, its.length)).join(", ") } as CSSProperties : undefined;
}

export function Composer({ id, known, label, colours, card, send, stop, stopping, peeker, hint, above, beside }: Props): ReactNode {
	const [text, setText] = useState(drafts.get(id) ?? ""), write = (now: string): void => { if (!text.trim()) before.set(id, inView() ? card : undefined); setText(now); }, [notSent, setNotSent] = useState(""), sending = useRef(false), box = useRef<HTMLTextAreaElement>(null);
	useEffect(() => { drafts.set(id, text); }, [id, text]);
	const [pictures, setPictures] = useState(waiting.get(id) ?? []), [over, setOver] = useState(false), files = useRef<HTMLInputElement>(null), kept = useRef(pictures), coming = useRef(Promise.resolve());
	const keep = (now: readonly Ready[]): void => { kept.current = now; waiting.set(id, now); setPictures(now); };
	/** They are opened first, which takes a moment. Who sends meanwhile sends them too. */
	const add = (some: readonly File[]): void => {
		if (!some.length) return;
		const opened = Promise.all(some.slice(0, MOST_SENT + 1).map(ready));
		coming.current = coming.current.then(async () => {
			const all = await opened, more = [...kept.current, ...all.filter((p) => p !== undefined)]; let room = MOST_TOGETHER;
			const fit = more.filter((p) => { const its = inBase64(p).length * 3 / 4, ok = its <= room; if (ok) room -= its; return ok; });
			keep(fit.slice(0, MOST_SENT));
			setNotSent(more.length > MOST_SENT ? t.picture.most(MOST_SENT) : fit.length < more.length ? t.picture.large(MOST_TOGETHER / 1e6) : all.includes(undefined) ? t.picture.cannot : "");
		});
		box.current?.focus();
	};
	const adds = useRef(add); adds.current = add;
	// Let go anywhere in the window it is for this line. Else the window would show the file in the place of Oohki.
	useEffect(() => {
		const has = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes("Files") && !document.querySelector("dialog[open]");
		const on = { dragover: (e: DragEvent) => { if (has(e)) { e.preventDefault(); setOver(true); } }, dragleave: (e: DragEvent) => { if (!e.relatedTarget) setOver(false); }, drop: (e: DragEvent) => { setOver(false); if (has(e)) { e.preventDefault(); adds.current([...e.dataTransfer!.files]); } } };
		for (const [name, does] of Object.entries(on)) addEventListener(name, does as (e: Event) => void);
		return () => { for (const [name, does] of Object.entries(on)) removeEventListener(name, does as (e: Event) => void); };
	}, []);
	useEffect(() => {
		const start = (e: Event): void => { setText((e as CustomEvent<string>).detail); box.current?.focus(); };
		typed.addEventListener("start", start);
		return () => typed.removeEventListener("start", start);
	}, []);
	const off = async (): Promise<void> => {
		if (sending.current) return;
		sending.current = true;
		await coming.current;
		const its = kept.current;
		if (!text.trim() && !its.length) { sending.current = false; return; }
		// Taken out of the box only when it is safe on the other side; what was typed meanwhile stays. At once: until the box is
		// drawn without it, another Enter would send it again.
		const seen = before.get(id), slow = setTimeout(() => setNotSent(t.sending), 500);
		try { await send({ text, pictures: its.filter((p) => p.name === undefined).map(inBase64), files: its.flatMap((p) => p.name === undefined ? [] : { name: p.name, data: inBase64(p) }), ...(seen === undefined ? {} : { card: seen }) }); before.delete(id); flushSync(() => { setText((now) => now.startsWith(text) ? now.slice(text.length) : now); keep(kept.current.filter((p) => !its.includes(p))); setNotSent(""); }); } catch (e) { setNotSent(!(e instanceof RefusedError) ? t.notSent : e.code === "too_long" ? t.tooLong : e.code === "no_picture" ? t.picture.cannot : t.notSent); }
		clearTimeout(slow);
		sending.current = false;
		box.current?.focus();
	};
	const put = (words: string): void => {
		const b = box.current!, from = b.selectionStart, gap = from > 0 && words && !/\s/.test(text[from - 1]!) ? " " : "", at = from + gap.length + words.length;
		flushSync(() => write(text.slice(0, from) + gap + words + text.slice(b.selectionEnd)));
		b.focus(); b.setSelectionRange(at, at);
	};
	return (
		<div className="composer">
			{peeker && <div className="peeker" aria-hidden="true">{peeker}</div>}
			{above?.(text, put)}
			<form className={over ? "box over" : "box"} style={edge(colours)} onSubmit={(e) => { e.preventDefault(); void off(); }}>
				{pictures.length > 0 && <div className="waits">{pictures.map((p) => <span key={p.key}>{p.name === undefined ? <img src={p.url} alt={t.picture.one} /> : <span className="paper" title={plain(p.name)}><Icon name="file" /><span>{short(p.name)}</span></span>}<button type="button" aria-label={t.picture.leave} title={t.picture.leave} onClick={() => { keep(kept.current.filter((x) => x !== p)); box.current?.focus(); }}><Icon name="close" /></button></span>)}</div>}
				<textarea ref={box} rows={1} autoFocus value={text} placeholder={label} aria-label={label}
					onChange={(e) => write(e.target.value)}
					// Cells of a table come as words and as a picture of them: the words are meant. With a file comes its name, with a picture from a page its place there.
					onPaste={(e) => { const from = e.clipboardData, some = [...from.files]; if (some.length && !(from.getData("text/plain").trim() && from.getData("text/html"))) { e.preventDefault(); add(some); } }}
					// While an input method is composing, Enter picks a word and must not send.
					onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); void off(); } }} />
				<div className="does">
					<input ref={files} type="file" multiple hidden onChange={(e) => { add([...e.target.files!]); e.target.value = ""; }} />
					<button className="tool" type="button" aria-label={t.picture.add} title={t.picture.add} onClick={() => files.current!.click()}><Icon name="plus" /></button>
					{beside}
					{/* Beside Send and never in its place: the second click of a double click would stop what the first has sent. */}
					{stop && <button className="send stop" type="button" aria-label={t.stop} title={t.stopKey} disabled={stopping || known.link !== "open"} onClick={stop}><i /></button>}
					<button className="send" aria-label={t.send} title={t.send} disabled={!text.trim() && !pictures.length || known.link !== "open"}><Icon name="send" /></button>
				</div>
			</form>
			<div className="word" role="status">{known.link === "lost" ? t.gone : over ? t.picture.drop : notSent || hint?.(text)}</div>
		</div>
	);
}
