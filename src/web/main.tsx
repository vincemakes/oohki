import { StrictMode, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./avatar.ts";
import type { AvatarState } from "./avatar.ts";
import { Thread } from "./chat.tsx";
import { ask, listen, look, RefusedError, watch, type Known } from "./live.ts";
import { ChooseModel } from "./model.tsx";
import { t } from "./texts.ts";

type Mood = "ready" | "working" | "needsYou" | "noModel" | "away";
const moodOf = ({ link, turns, model }: Known): Mood => {
	const states = new Set(turns.slice(-40).map((x) => x.state));
	return link !== "open" ? "away" : states.has("waiting") ? "needsYou" : states.has("working") ? "working" : !model ? "noModel" : "ready";
};
const FACE: Readonly<Record<Mood, AvatarState>> = { ready: "idle", working: "working", needsYou: "ask", noModel: "idle", away: "sleep" };

function App(): ReactNode {
	const known = useSyncExternalStore(watch, look), [choosing, setChoosing] = useState(false), mood = moodOf(known);
	if (known.link === "opening") return null;
	if (known.link === "closed") return <main className="shut"><oohki-avatar size={96} state="sleep" /><h1>{t.noToken}</h1><p>{t.noTokenMore}</p></main>;
	const choose = (): void => setChoosing(true);
	return (
		<main className="main">
			<header className="top">
				<div className="pill" role="status"><oohki-avatar size={28} state={FACE[mood]} /><b>{known.name}</b><span className={`stat ${mood}`}><i />{t[mood]}</span></div>
				<div className="right">{known.canReveal && <button className="btn" onClick={() => void ask("files", {}).catch(() => {})}>{t.itsFiles}</button>}<button className="btn" onClick={choose}>{known.model?.model ?? t.chooseModel}</button></div>
			</header>
			<Thread known={known} choose={choose} />
			<Composer known={known} mood={mood} />
			{choosing && <ChooseModel known={known} close={() => setChoosing(false)} />}
		</main>
	);
}

/** Pleased for a moment whenever something was finished. */
function useFace(mood: Mood): AvatarState {
	const [pleased, setPleased] = useState(false), last = useRef(mood);
	useEffect(() => {
		const finished = last.current === "working" && mood === "ready";
		last.current = mood;
		setPleased(finished);
		if (!finished) return;
		const end = setTimeout(() => setPleased(false), 2000);
		return () => clearTimeout(end);
	}, [mood]);
	return pleased ? "done" : FACE[mood];
}

function Composer({ known, mood }: { readonly known: Known; readonly mood: Mood }): ReactNode {
	const [text, setText] = useState(""), [notSent, setNotSent] = useState(""), sending = useRef(false), box = useRef<HTMLTextAreaElement>(null), face = useFace(mood);
	useEffect(() => { const b = box.current!; b.style.height = "0"; b.style.height = `${Math.min(b.scrollHeight, 220)}px`; }, [text]);
	const send = async (): Promise<void> => {
		if (!text.trim() || sending.current) return;
		sending.current = true;
		// Taken out of the box only when it is safe on the other side; what was typed meanwhile stays.
		try { await ask("say", { text }); setText((now) => now.startsWith(text) ? now.slice(text.length) : now); setNotSent(""); } catch (e) { setNotSent(e instanceof RefusedError && e.code === "too_long" ? t.tooLong : t.notSent); }
		sending.current = false;
		box.current?.focus();
	};
	const busy = known.turns.find((x) => x.state === "working" || x.state === "waiting"), word = known.link === "lost" ? t.gone : notSent;
	return (
		<div className="composer-wrap">
			<div className="composer">
				<div className="word" role="status">{word}</div>
				<div className="peeker"><oohki-avatar size={66} state={face} follow /></div>
				<form className="box" onSubmit={(e) => { e.preventDefault(); void send(); }}>
					<textarea ref={box} rows={1} autoFocus value={text} placeholder={t.placeholder(known.name)} aria-label={t.placeholder(known.name)}
						onChange={(e) => setText(e.target.value)}
						// While an input method is composing, Enter picks a word and must not send.
						onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); void send(); } }} />
					{/* Beside Send and never in its place: the second click of a double click would stop what the first has sent. */}
					{busy && <button className="send stop" type="button" aria-label={t.stop} title={t.stop} disabled={known.link !== "open"} onClick={() => void ask("stop", { line: busy.id }).catch(() => {})}>
						<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
					</button>}
					<button className="send" aria-label={t.send} title={t.send} disabled={!text.trim() || known.link !== "open"}>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
					</button>
				</form>
			</div>
		</div>
	);
}

document.documentElement.lang = t.lang;
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
void listen();
