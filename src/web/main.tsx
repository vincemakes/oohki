import { memo, StrictMode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { PageBot } from "../app/api.ts";
import "./avatar.ts";
import { Thread } from "./chat.tsx";
import { Composer, typed } from "./composer.tsx";
import { Hire } from "./hire.tsx";
import { Icon } from "./icons.tsx";
import { ALL, ask, inTeam, listen, look, moved, stand, start, watch, type Place } from "./live.ts";
import { ChooseModel, RunsOn } from "./model.tsx";
import { justNow, moodOf } from "./mood.ts";
import { Delete } from "./more.tsx";
import { Panel, type Tab } from "./panel.tsx";
import { lastIn, lastOf, useSeen } from "./seen.ts";
import { Services } from "./services.tsx";
import { Settings } from "./settings.tsx";
import { Skills } from "./skills.tsx";
import { Figure, Side } from "./side.tsx";
import { asksIn, busyIn, nameOf, NoTalk, Pair, TeamChat, ToTeam } from "./team.tsx";
import { Lines, standing, TeamForm, Teams } from "./teams.tsx";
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
	const [at, setAt] = useState<Place>(start), [dialog, setDialog] = useState<"settings" | "model" | "own" | "hire" | "team" | "delete" | "services" | "skills" | null>(null);
	/** The team that a form is about, or the Bot. None: a new one. */
	const [about, setAbout] = useState<string>();
	/** What is seen beside a Bot. Beside another one begins with its work. */
	const [beside, setBeside] = useState<{ readonly bot: string; readonly tab: Tab }>();
	const several = known.teams.length > 1, all = several && at.bot === ALL, chat = known.teams.map((x) => inTeam(known, x.id)).find((x) => x.place === at.bot), bot = chat?.bots[0] ?? known.bots.find((b) => b.id === at.bot) ?? known.bots[0];
	const mine = bot && inTeam(known, bot.team), together = !!chat && chat.bots.length > 1, place = all ? ALL : together ? chat.place : bot?.id, seen = useSeen(place, all || !bot ? 0 : together ? lastIn(chat.chat) : lastOf(bot));
	const own = !!bot?.model, choose = useCallback((): void => setDialog(own ? "own" : "model"), [own]), settings = useCallback((): void => setDialog("settings"), []), away = (): void => { if (side.over) side.show(false); if (panel.over) panel.show(false); };
	// At the document: the button that was pressed may be gone, and with it the place where the keys go.
	useEffect(() => {
		const key = (e: KeyboardEvent): void => { if (e.key === "Escape" && !dialog) away(); };
		document.addEventListener("keydown", key);
		return () => document.removeEventListener("keydown", key);
	});
	useEffect(() => moved(setAt), []);
	const other = place === known.bots[0]?.id ? undefined : place, there = !!bot;
	useEffect(() => { if (there) stand(other); }, [there, other]);
	const its = mine?.goals, leads = !!bot && bot.team === bot.id, goals = useMemo(() => leads ? its!.filter((g) => g.state === "open") : [], [its, leads]);
	// The conversation is drawn anew only when something in it is another: it is given the same function each time.
	const goes = useRef<(id: string, line?: number) => void>(() => {}), goThere = useCallback((id: string, line?: number): void => goes.current(id, line), []);
	if (known.link === "opening") return null;
	if (known.link === "closed" || !bot || !mine) return <main className="shut ink"><oohki-avatar size={104} state="sleep" /><h1>{t.noToken}</h1><p>{t.noTokenMore}</p></main>;
	const mood = moodOf(known, bot), first = !bot.turns.length, under = bot.turns.find((x) => x.state === "working" || x.state === "waiting"), go = (id: string, line?: number): void => { setAt(line === undefined ? { bot: id } : { bot: id, line }); if (side.over) side.show(false); };
	/** One that is gone has no conversation any more. */
	goes.current = (id, line) => { if (known.bots.some((b) => b.id === id)) go(id, line); };
	const asks = together && asksIn(mine), busy = together ? busyIn(mine) : 0, team = asks ? "needsYou" : known.link !== "open" ? "away" : busy ? "working" : "ready";
	const form = (what: "hire" | "team" | "delete", id?: string): void => { setAbout(id); setDialog(what); };
	/** Beside the three buttons of the window, above the conversation. In the column it would be under them: this area moves the window, and what is said last of a place holds. */
	const unfold = !side.shown && <button className="tool unfold" aria-label={t.showSide} title={t.showSide} onClick={() => side.show(true)}><Icon name="column" /></button>;
	return (
		<div className={`app ${all ? "ink" : together ? several ? mine.bots[0]!.colour : "ink" : bot.colour}`}>
			<Side known={known} at={place!} full={side.shown} over={side.over} seen={seen} go={go} hide={() => side.show(false)} hire={(id) => form("hire", id)} form={(id) => form("team", id)} edit={(id) => { go(id); setBeside({ bot: id, tab: "who" }); panel.show(true); }} drop={(id) => form("delete", id)} settings={settings} />
			{all && <main className="main">
				<div className="band">{unfold}<div className="pill"><Lines known={known} size={24} /><b>{t.teams.all}</b><span className="stat" role="status"><i /><span>{standing(known, known.bots)}</span></span></div></div>
				<Teams known={known} go={go} hire={(id) => form("hire", id)} />
			</main>}
			{!all && together && <main className="main">
				<div className="band">{unfold}<div className="pill"><Pair bots={mine.bots} size={20} /><b>{several ? nameOf(mine) : t.team.title}</b>{several && <small>{t.team.title}</small>}<span className={`stat ${team}`} role="status"><i /><span>{team === "working" ? t.goal.busy(busy) : t[team]}</span></span></div></div>
				{mine.chat.posts.length || mine.goals.some((g) => g.state === "open") || busy || asks ? <TeamChat key={place} known={mine} choose={(b) => { if (b.model) go(b.id); setDialog(b.model ? "own" : "model"); }} settings={settings} go={goThere} /> : <NoTalk known={mine} />}
				<ToTeam key={`to ${place}`} known={mine} />
			</main>}
			{!all && !together && <main className="main">
				<div className="band">
					{unfold}
					<button className="pill" title={t.about(bot.name)} aria-expanded={panel.shown} onClick={() => panel.show(!panel.shown)}><Figure mood={mood} size={24} /><b>{bot.name}</b>{several && <small>{nameOf(mine)}</small>}<span className={`stat ${mood}`} role="status"><i /><span>{panel.shown ? t[mood] : justNow(mood, bot)}</span></span></button>
					{!panel.shown && <button className="tool" aria-label={t.showPanel} title={t.showPanel} onClick={() => panel.show(true)}><Icon name="panel" /></button>}
				</div>
				{first ? <Hello bot={bot} chief={leads} /> : <Talk key={bot.id} bot={bot} goals={goals} line={at.line} canReveal={known.canReveal} choose={choose} settings={settings} go={goThere} />}
				<Composer key={`to ${bot.id}`} id={bot.id} known={known} label={t.placeholder(bot.name)} send={(text) => ask("say", { bot: bot.id, text })} stop={under && (() => ask("stop", { bot: bot.id, line: under.id }))} peeker={!first && <Figure mood={mood} size={58} />}
					beside={<RunsOn key={bot.id} known={known} now={bot.model ?? known.model} whose={bot.name} {...(bot === known.bots[0] && !own ? { means: t.model.all, whom: {} } : { means: t.model.only(bot.name), own, whom: { bot: bot.id } })} />} />
			</main>}
			{!all && !together && panel.shown && <Panel key={`of ${bot.id}`} known={mine} bot={bot} mood={mood} over={panel.over} tab={beside?.bot === bot.id ? beside.tab : "work"} setTab={(tab) => setBeside({ bot: bot.id, tab })} go={go} choose={() => setDialog("own")} hide={() => panel.show(false)} />}
			{(side.over && side.shown || !all && !together && panel.over && panel.shown) && <div className="scrim" onClick={away} />}
			{dialog === "settings" && <Settings known={known} choose={() => setDialog("model")} services={() => setDialog("services")} skills={() => setDialog("skills")} close={() => setDialog((now) => now === "settings" ? null : now)} />}
			{dialog === "skills" && <Skills known={known} close={() => setDialog(null)} />}
			{dialog === "services" && <Services known={known} close={() => setDialog(null)} />}
			{(dialog === "model" || dialog === "own") && <ChooseModel known={known} bot={dialog === "own" ? bot : undefined} close={() => setDialog(null)} />}
			{dialog === "hire" && about && <Hire team={about} bots={inTeam(known, about).bots} close={() => setDialog(null)} hired={go} />}
			{dialog === "delete" && about && <Delete known={known} id={about} close={() => setDialog(null)} />}
			{dialog === "team" && <TeamForm known={known} team={about === undefined ? undefined : inTeam(known, about)} close={() => setDialog(null)} made={go} />}
		</div>
	);
}
const Talk = memo(Thread);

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

document.documentElement.lang = t.lang;
// In its own window there is no title bar: the page leaves room for the three buttons of the Mac.
if (/ Electron\//.test(navigator.userAgent) && navigator.platform.startsWith("Mac")) document.documentElement.classList.add("framed");
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
void listen();
