// Where the person writes.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Colour } from "../app/api.ts";
import { Icon } from "./icons.tsx";
import { RefusedError, type Known } from "./live.ts";
import { t } from "./texts.ts";

/** What was typed and not sent, by whom it is for. */
const drafts = new Map<string, string>();
/** Puts something into the box that is open. */
export const typed = new EventTarget();

interface Props {
	readonly id: string;
	readonly known: Known;
	readonly label: string;
	/** Of those who read it: its edge has them while one writes. */
	readonly colours: readonly Colour[];
	readonly send: (text: string) => Promise<unknown>;
	/** What stops what is under way, if something is. */
	readonly stop?: (() => Promise<unknown>) | undefined;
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

export function Composer({ id, known, label, colours, send, stop, peeker, hint, above, beside }: Props): ReactNode {
	const [text, setText] = useState(drafts.get(id) ?? ""), [notSent, setNotSent] = useState(""), sending = useRef(false), box = useRef<HTMLTextAreaElement>(null);
	useEffect(() => { drafts.set(id, text); }, [id, text]);
	useEffect(() => {
		const start = (e: Event): void => { setText((e as CustomEvent<string>).detail); box.current?.focus(); };
		typed.addEventListener("start", start);
		return () => typed.removeEventListener("start", start);
	}, []);
	const off = async (): Promise<void> => {
		if (!text.trim() || sending.current) return;
		sending.current = true;
		// Taken out of the box only when it is safe on the other side; what was typed meanwhile stays. At once: until the box is
		// drawn without it, another Enter would send it again.
		try { await send(text); flushSync(() => { setText((now) => now.startsWith(text) ? now.slice(text.length) : now); setNotSent(""); }); } catch (e) { setNotSent(e instanceof RefusedError && e.code === "too_long" ? t.tooLong : t.notSent); }
		sending.current = false;
		box.current?.focus();
	};
	const put = (words: string): void => {
		const b = box.current!, from = b.selectionStart, gap = from > 0 && words && !/\s/.test(text[from - 1]!) ? " " : "", at = from + gap.length + words.length;
		flushSync(() => setText(text.slice(0, from) + gap + words + text.slice(b.selectionEnd)));
		b.focus(); b.setSelectionRange(at, at);
	};
	return (
		<div className="composer">
			{peeker && <div className="peeker" aria-hidden="true">{peeker}</div>}
			{above?.(text, put)}
			<form className="box" style={edge(colours)} onSubmit={(e) => { e.preventDefault(); void off(); }}>
				<textarea ref={box} rows={1} autoFocus value={text} placeholder={label} aria-label={label}
					onChange={(e) => setText(e.target.value)}
					// While an input method is composing, Enter picks a word and must not send.
					onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); void off(); } }} />
				<div className="does">
					{beside}
					{/* Beside Send and never in its place: the second click of a double click would stop what the first has sent. */}
					{stop && <button className="send stop" type="button" aria-label={t.stop} title={t.stop} disabled={known.link !== "open"} onClick={() => void stop().catch(() => {})}><i /></button>}
					<button className="send" aria-label={t.send} title={t.send} disabled={!text.trim() || known.link !== "open"}><Icon name="send" /></button>
				</div>
			</form>
			<div className="word" role="status">{known.link === "lost" ? t.gone : notSent || hint?.(text)}</div>
		</div>
	);
}
