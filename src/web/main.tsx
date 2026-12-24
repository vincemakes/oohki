import { memo, StrictMode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { PageBot } from "../app/api.ts";
import "./avatar.ts";
import { Thread } from "./chat.tsx";
import { Hire } from "./hire.tsx";
import { Icon } from "./icons.tsx";
import { ask, listen, look, moved, RefusedError, stand, start, watch, type Known, type Place } from "./live.ts";
import { ChooseModel } from "./model.tsx";
import { justNow, moodOf, type Mood } from "./mood.ts";
import { Panel } from "./panel.tsx";
import { useSeen } from "./seen.ts";
import { Settings } from "./settings.tsx";
import { Figure, Side } from "./side.tsx";
import { t } from "./texts.ts";

/** Whether something beside the conversation is there. In a wide window that is remembered; in a narrow one it lies over the
 *  conversation, for as long as it is needed. */
interface Beside { readonly shown: boolean; readonly over: boolean; readonly show: (yes: boolean) => void }
function useBeside(kept: string, narrow: MediaQueryList): Beside {
	const over = useSyncExternalStore((told) => { narrow.addEventListener("change", told); return () => narrow.removeEventListener("change", told); }, () => narrow.matches);
	const [wide, setWide] = useState(localStorage.getItem(kept) === null), [above, setAbove] = useState(false);
	useEffect(() => { if (!over) setAbove(false); }, [over]);
	const show = (yes: boolean): void => {
		if (over) { setAbove(yes); return; }
		setWide(yes);
		if (yes) localStorage.removeItem(kept); else localStorage.setItem(kept, "1");
	};
	return { shown: over ? above : wide, over, show };
}
const noRoomForSide = matchMedia("(max-width:860px)"), noRoomForPanel = matchMedia("(max-width:1140px)");

function App(): ReactNode {
	const known = useSyncExternalStore(watch, look), side = useBeside("oohki-side-hidden", noRoomForSide), panel = useBeside("oohki-panel-hidden", noRoomForPanel);
	const [at, setAt] = useState<Place>(start), [dialog, setDialog] = useState<"settings" | "model" | "own" | "hire" | null>(null);
	const bot = known.bots.find((b) => b.id === at.bot) ?? known.bots[0], seen = useSeen(bot);
	const own = !!bot?.model, choose = useCallback((): void => setDialog(own ? "own" : "model"), [own]), settings = useCallback((): void => setDialog("settings"), []), away = (): void => { if (side.over) side.show(false); if (panel.over) panel.show(false); };
	// At the document: the button that was pressed may be gone, and with it the place where the keys go.
	useEffect(() => {
		const key = (e: KeyboardEvent): void => { if (e.key === "Escape" && !dialog) away(); };
		document.addEventListener("keydown", key);
		return () => document.removeEventListener("keydown", key);
	});
	useEffect(() => moved(setAt), []);
	const other = bot && bot !== known.bots[0] ? bot.id : undefined, there = !!bot;
	useEffect(() => { if (there) stand(other); }, [there, other]);
	const goals = useMemo(() => other === undefined ? known.goals.filter((g) => g.state === "open") : [], [known.goals, other]);
	// The conversation is drawn anew only when something in it is another: it is given the same function each time.
	const goes = useRef<(id: string, line?: number) => void>(() => {}), goThere = useCallback((id: string, line?: number): void => goes.current(id, line), []);
	if (known.link === "opening") return null;
	if (known.link === "closed" || !bot) return <main className="shut ink"><oohki-avatar size={104} state="sleep" /><h1>{t.noToken}</h1><p>{t.noTokenMore}</p></main>;
	const mood = moodOf(known, bot), first = !bot.turns.length, go = (id: string, line?: number): void => { setAt(line === undefined ? { bot: id } : { bot: id, line }); if (side.over) side.show(false); };
	goes.current = go;
	return (
		<div className={`app ${bot.colour}`}>
			<Side known={known} at={bot.id} full={side.shown} over={side.over} seen={seen} go={go} show={side.show} hire={() => setDialog("hire")} settings={settings} />
			<main className="main">
				<div className="band">
					<button className="pill" title={t.about(bot.name)} aria-expanded={panel.shown} onClick={() => panel.show(!panel.shown)}><Figure mood={mood} size={24} /><b>{bot.name}</b><span className={`stat ${mood}`} role="status"><i /><span>{panel.shown ? t[mood] : justNow(mood, bot)}</span></span></button>
					{!panel.shown && <button className="tool" aria-label={t.showPanel} title={t.showPanel} onClick={() => panel.show(true)}><Icon name="panel" /></button>}
				</div>
				{first ? <Hello bot={bot} chief={bot.id === known.bots[0]!.id} /> : <Talk key={bot.id} bot={bot} goals={goals} line={at.line} canReveal={known.canReveal} choose={choose} settings={settings} go={goThere} />}
				<Composer key={`to ${bot.id}`} known={known} bot={bot} mood={mood} first={first} />
			</main>
			{panel.shown && <Panel key={`of ${bot.id}`} known={known} bot={bot} mood={mood} over={panel.over} go={go} choose={() => setDialog("own")} hide={() => panel.show(false)} />}
			{(side.over && side.shown || panel.over && panel.shown) && <div className="scrim" onClick={away} />}
			{dialog === "settings" && <Settings known={known} choose={() => setDialog("model")} close={() => setDialog((now) => now === "settings" ? null : now)} />}
			{(dialog === "model" || dialog === "own") && <ChooseModel known={known} bot={dialog === "own" ? bot : undefined} close={() => setDialog(null)} />}
			{dialog === "hire" && <Hire bots={known.bots} close={() => setDialog(null)} hired={go} />}
		</div>
	);
}
const Talk = memo(Thread);

/** What was typed and not sent, by whom it is for. */
const drafts = new Map<string, string>();
const typed = new EventTarget();

/** Before anything is said the Bot itself stands in the middle. */
function Hello({ bot, chief }: { readonly bot: PageBot; readonly chief: boolean }): ReactNode {
	return (
		<div className="hello">
			<div className="shelf"><oohki-avatar size={150} state="hello" /></div>
			<h1>{t.hello(bot.name)}</h1><p>{chief ? t.helloMore : bot.does || t.helloOther}</p>
			{chief && <div className="starts">{t.starts.map((s) => <button key={s} className="btn" onClick={() => typed.dispatchEvent(new CustomEvent("start", { detail: s }))}>{s}</button>)}</div>}
		</div>
	);
}

function Composer({ known, bot, mood, first }: { readonly known: Known; readonly bot: PageBot; readonly mood: Mood; readonly first: boolean }): ReactNode {
	const [text, setText] = useState(drafts.get(bot.id) ?? ""), [notSent, setNotSent] = useState(""), sending = useRef(false), box = useRef<HTMLTextAreaElement>(null);
	useEffect(() => { drafts.set(bot.id, text); const b = box.current!; b.style.height = "0"; b.style.height = `${Math.min(b.scrollHeight, 220)}px`; }, [bot.id, text]);
	useEffect(() => {
		const start = (e: Event): void => { setText((e as CustomEvent<string>).detail); box.current?.focus(); };
		typed.addEventListener("start", start);
		return () => typed.removeEventListener("start", start);
	}, []);
	const send = async (): Promise<void> => {
		if (!text.trim() || sending.current) return;
		sending.current = true;
		// Taken out of the box only when it is safe on the other side; what was typed meanwhile stays. At once: until the box is
		// drawn without it, another Enter would send it again.
		try { await ask("say", { bot: bot.id, text }); flushSync(() => { setText((now) => now.startsWith(text) ? now.slice(text.length) : now); setNotSent(""); }); } catch (e) { setNotSent(e instanceof RefusedError && e.code === "too_long" ? t.tooLong : t.notSent); }
		sending.current = false;
		box.current?.focus();
	};
	const busy = bot.turns.find((x) => x.state === "working" || x.state === "waiting"), word = known.link === "lost" ? t.gone : notSent;
	return (
		<div className="composer">
			{!first && <div className="peeker" aria-hidden="true"><Figure mood={mood} size={58} /></div>}
			<form className="box" onSubmit={(e) => { e.preventDefault(); void send(); }}>
				<textarea ref={box} rows={1} autoFocus value={text} placeholder={t.placeholder(bot.name)} aria-label={t.placeholder(bot.name)}
					onChange={(e) => setText(e.target.value)}
					// While an input method is composing, Enter picks a word and must not send.
					onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); void send(); } }} />
				{/* Beside Send and never in its place: the second click of a double click would stop what the first has sent. */}
				{busy && <button className="send stop" type="button" aria-label={t.stop} title={t.stop} disabled={known.link !== "open"} onClick={() => void ask("stop", { bot: bot.id, line: busy.id }).catch(() => {})}><i /></button>}
				<button className="send" aria-label={t.send} title={t.send} disabled={!text.trim() || known.link !== "open"}><Icon name="send" /></button>
			</form>
			<div className="word" role="status">{word}</div>
		</div>
	);
}

document.documentElement.lang = t.lang;
// In its own window there is no title bar: the page leaves room for the three buttons of the Mac.
if (/ Electron\//.test(navigator.userAgent) && navigator.platform.startsWith("Mac")) document.documentElement.classList.add("framed");
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
void listen();
