// What the chief wants to know and goes on without: answered right there, with one of its choices or in any words, or in the
// conversation, where one sees what the chief has taken as the answer.
import { useState, type ReactNode } from "react";
import type { PageQuestion, PageSettled } from "../app/api.ts";
import { Do } from "./chat.tsx";
import { Icon } from "./icons.tsx";
import { ask } from "./live.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

/** What was typed and is not sent. One looks something up elsewhere and comes back. */
const typed = new Map<number, string>();

export function Questions({ of }: { readonly of: readonly PageQuestion[] }): ReactNode {
	// The one they are typing to stays until it is sent, also when it was closed meanwhile: their words are not taken from them.
	const [own, setOwn] = useState(() => of.find((q) => typed.get(q.id)));
	return <div className="questions">{(own && !of.some((q) => q.id === own.id) ? [...of, own] : of).map((q) => <One key={q.id} of={q} own={q.id === own?.id} open={(is) => setOwn(is ? q : undefined)} />)}</div>;
}

function One({ of: { id, ask: asks, note, choices }, own, open }: { readonly of: PageQuestion; readonly own: boolean; readonly open: (is: boolean) => void }): ReactNode {
	const say = (text: string): Promise<unknown> => ask("reply", { question: id, text });
	return (
		<section aria-label={plain(asks)}>
			<p><b>{plain(asks)}</b><small>{plain(note)}</small></p>
			<span className="picks">{choices.map((c) => <Do key={c} what={() => say(c)}>{plain(c)}</Do>)}{!own && <button className="link" onClick={() => open(true)}>{t.reply}</button>}</span>
			{own && <Own id={id} label={t.replyTo(plain(asks))} say={say} close={() => open(false)} />}
		</section>
	);
}

function Own({ id, label, say, close }: { readonly id: number; readonly label: string; readonly say: (text: string) => Promise<unknown>; readonly close: () => void }): ReactNode {
	const [text, setText] = useState(typed.get(id) ?? ""), [off, setOff] = useState(false), keep = (now: string): void => { typed.set(id, now); setText(now); };
	// Taken away only when it is safe on the other side.
	const send = (): void => { if (off || !text.trim()) return; setOff(true); void say(text).then(() => { typed.delete(id); close(); }, () => setOff(false)); };
	return (
		<form className="own" onSubmit={(e) => { e.preventDefault(); send(); }}>
			<input autoFocus value={text} placeholder={t.ownWords} aria-label={label} onChange={(e) => keep(e.target.value)}
				onKeyDown={(e) => { if (e.nativeEvent.isComposing || e.keyCode === 229) return; if (e.key === "Enter") { e.preventDefault(); send(); } if (e.key === "Escape") { e.preventDefault(); typed.delete(id); close(); } }} />
			<button className="send" aria-label={t.send} title={t.send} disabled={off || !text.trim()}><Icon name="send" /></button>
		</form>
	);
}

/** Beneath what they said: what the chief has taken from it. */
export const Settled = ({ of = [] }: { readonly of?: readonly PageSettled[] | undefined }): ReactNode => of.map((q) => (
	<div key={q.id} className="sys mine settled"><span>{t.settled} {plain(q.ask)} <b>{plain(q.answer)}</b></span>{q.open && <button className="link" onClick={() => void ask("reopen", { question: q.id }).catch(() => {})}>{t.undo}</button>}</div>
));
