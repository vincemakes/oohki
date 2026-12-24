// Beside the conversation: who the Bot is, what it does, what it may, what it remembers, and how it looks.
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { LONGEST, type PageBot, type PageFace, type PageHolds, type PageTurn, type PageWork } from "../app/api.ts";
import { Do, isSpent } from "./chat.tsx";
import { standing } from "./goal.tsx";
import { Job, Swatches } from "./hire.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { ask, RefusedError, type Known } from "./live.ts";
import { Made } from "./made.tsx";
import { inShort } from "./model.tsx";
import { justNow, moodOf, news, when, type Mood } from "./mood.ts";
import { plain } from "./plain.ts";
import { wants } from "./said.ts";
import { Figure } from "./side.tsx";
import { Steps } from "./steps.tsx";
import { t } from "./texts.ts";
import { Times } from "./times.tsx";

type Go = (bot: string, line?: number) => void;
type Fact = PageHolds["kept"][number];
const TABS = { work: "list", access: "shield", memory: "book", look: "look" } as const satisfies Record<string, IconName>;
type Tab = keyof typeof TABS;
/** How many lines of its work are listed. */
const FEW = 12;
/** And how many of the things that were made. */
const MADE = 5;

export function Panel({ known, bot, mood, over, go, choose, hide }: { readonly known: Known; readonly bot: PageBot; readonly mood: Mood; readonly over: boolean; readonly go: Go; readonly choose: () => void; readonly hide: () => void }): ReactNode {
	const [tab, setTab] = useState<Tab>("work"), chief = bot.id === known.bots[0]!.id, asking = bot.turns.filter((x) => x.state === "waiting"), stuck = bot.works.filter((w) => w.asks.length);
	return (
		<aside className={`panel ${over ? "over" : ""}`} aria-label={t.about(bot.name)}>
			<div className="band"><button className="tool" aria-label={t.hidePanel} title={t.hidePanel} onClick={hide}><Icon name="close" /></button></div>
			<div className="who">
				<div className="tile"><Figure mood={mood} size={86} /></div>
				<h2>{bot.name}</h2>{!chief && <Job of={bot} />}<p>{chief ? t.chiefDoes : bot.does || t.doesNothing}</p>
				<span className={`stat ${mood}`} title={justNow(mood, bot)}><i /><span>{justNow(mood, bot)}</span></span>
			</div>
			<div className="tabs" role="tablist">
				{(Object.keys(TABS) as Tab[]).map((k) => <button key={k} role="tab" aria-selected={k === tab} aria-label={t.tabs[k]} title={t.tabs[k]} onClick={() => setTab(k)}><Icon name={TABS[k]} />{k === "access" && asking.length + stuck.length > 0 && <em>{asking.length + stuck.length}</em>}</button>)}
			</div>
			<div className="inside" role="tabpanel" aria-label={t.tabs[tab]}>
				{tab === "work" ? <Work known={known} bot={bot} chief={chief} go={go} /> : tab === "access" ? <Access web={known.web} bot={bot} asking={asking} stuck={stuck} go={go} /> : tab === "memory" ? <Memory bot={bot} /> : <Look known={known} bot={bot} chief={chief} choose={choose} />}
			</div>
		</aside>
	);
}

const Head = ({ children, end }: { readonly children: string; readonly end?: string | number }): ReactNode => <h3>{children}{end !== undefined && <small>{end}</small>}</h3>;
/** `open`: whether what belongs to it is seen below. */
const Item = ({ icon, title, more, does, open }: { readonly icon: ReactNode; readonly title: string; readonly more: string; readonly does?: () => void; readonly open?: boolean | undefined }): ReactNode => {
	const inside = <><span className="ic">{icon}</span><span className="what"><b>{title}</b><small>{more}</small></span></>;
	return does ? <button className="item" aria-expanded={open} onClick={does}>{inside}</button> : <div className="item">{inside}</div>;
};

const STATE: Readonly<Record<PageTurn["state"], IconName>> = { queued: "clock", working: "play", waiting: "hand", failed: "wrong", done: "check", stopped: "stopped", limit: "stopped" };
/** What one line has come to. */
const standsAt = (x: PageTurn): string => `${x.problem?.code === "no_model" ? t.waitsForModel : x.problem?.again !== undefined ? t.goesOn(when(x.problem.again)) : isSpent(x.problem?.code) ? t.goal.atLimit : t.states[x.state]} \u00b7 ${when(x.at)}`;
function Work({ known, bot, chief, go }: { readonly known: Known; readonly bot: PageBot; readonly chief: boolean; readonly go: Go }): ReactNode {
	const lines = bot.turns.slice(-FEW).reverse(), others = known.bots.slice(1), newest = lines[0]?.id, [chosen, setChosen] = useState<number>();
	// The steps of one line are seen: of the one it is at, or else of the newest, until the person chooses another.
	useEffect(() => setChosen(undefined), [newest]);
	const open = chosen ?? lines.find((x) => x.state === "working" || x.state === "waiting")?.id ?? newest;
	return (
		<>
			{chief && known.goals.length > 0 && <><Head end={known.goals.length}>{t.goal.title}</Head>{known.goals.toReversed().map((g) => <Item key={g.id} icon={<Icon name={g.state === "open" ? "aim" : g.state === "done" ? "check" : "stopped"} />} title={plain(g.title)} more={g.state === "open" ? standing(g, bot.turns.some((x) => x.state === "failed" && x.problem?.again === undefined)) : `${standing(g)} \u00b7 ${when(g.endedAt!)}`} does={() => go(bot.id, g.line)} />)}</>}
			{bot.works.length > 0 && <><Head end={bot.works.length}>{t.work.running}</Head>{bot.works.map((w) => <Item key={w.id} icon={<Icon name={w.asks.length ? "hand" : "give"} />} title={plain(w.title)} more={`${w.by} · ${w.asks.length ? t.work.waits : t.work.doing[w.doing.kind](plain(w.doing.what))}`} />)}</>}
			<Made key={bot.id} bot={bot.id} few={MADE} head={(n) => <Head end={n}>{t.made.title}</Head>} />
			<Times bot={bot} go={go} />
			<Head>{t.lately}</Head>
			{lines.length ? lines.map((x) => <Fragment key={x.id}>
				<Item icon={<Icon name={x.problem && (x.problem.code === "no_model" || x.problem.again !== undefined) ? "clock" : STATE[x.state]} />} title={plain(x.said)} more={standsAt(x)} open={x.steps.length ? x.id === open : undefined} does={() => { setChosen(x.id === open && x.steps.length ? 0 : x.id); go(bot.id, x.id); }} />
				{x.id === open && x.steps.length > 0 && <Steps turn={x} />}
			</Fragment>) : <p>{t.latelyNone}</p>}
			{known.canReveal && <><Head>{t.itsFiles}</Head><Item icon={<Icon name="folder" />} title={t.itsFolder} more={t.itsFolderMore} does={() => void ask("files", { bot: bot.id }).catch(() => {})} /></>}
			{chief && others.length > 0 && <><Head end={others.length}>{t.bots}</Head>{others.map((b) => <div key={b.id} className={b.colour}><Item icon={<Figure mood={moodOf(known, b)} size={28} />} title={b.name} more={news(b)} does={() => go(b.id)} /></div>)}</>}
		</>
	);
}

function Access({ web, bot, asking, stuck, go }: { readonly web: boolean; readonly bot: PageBot; readonly asking: readonly PageTurn[]; readonly stuck: readonly PageWork[]; readonly go: Go }): ReactNode {
	const { open, sites } = bot.holds;
	const row = (icon: IconName, name: string, more: string, close: () => Promise<unknown>): ReactNode => <div key={name} className="item"><span className="ic"><Icon name={icon} /></span><span className="what"><b title={name}>{plain(name)}</b><small>{more}</small></span><button className="btn" aria-label={t.closeIt(name)} onClick={() => void close().catch(() => {})}>{t.close}</button></div>;
	return (
		<>
			{asking.length + stuck.length > 0 && <><Head end={asking.length + stuck.length}>{t.waitsForYou}</Head>{stuck.map((w) => <Item key={`work ${w.id}`} icon={<Icon name="hand" />} title={t.work.wants(w.by)} more={plain(w.title)} />)}{asking.map((x) => <Item key={x.id} icon={<Icon name="hand" />} title={wants(x)} more={plain(x.said)} does={() => go(bot.id, x.id)} />)}</>}
			<Head>{t.opened}</Head>
			{open.map((folder) => row("folder", folder, t.openedMore, () => ask("close", { bot: bot.id, folder })))}
			<p>{open.length ? t.openedHow : t.openedNone}</p>
			{web ? <><Head>{t.sites}</Head><p>{t.sitesAll}</p></> : sites.length > 0 && <><Head>{t.sites}</Head>{sites.map((site) => row("web", site, t.sitesMore, () => ask("close", { bot: bot.id, site })))}<p>{t.sitesHow}</p></>}
		</>
	);
}

function Memory({ bot }: { readonly bot: PageBot }): ReactNode {
	const { kept } = bot.holds, [dropped, setDropped] = useState<readonly Fact[]>([]);
	// What was dropped just now stays where it was, so that it can be had again.
	const shown = [...kept, ...dropped.filter((f) => !kept.some((k) => k.n === f.n))].sort((a, b) => b.n - a.n);
	return (
		<>
			<Head {...(kept.length ? { end: kept.length } : {})}>{t.keeps(bot.name)}</Head>
			{shown.map((f) => kept.includes(f)
				? <Kept key={f.n} bot={bot.id} fact={f} drop={async () => { if ((await ask("forget", { bot: bot.id, fact: f.n })).ok) setDropped((all) => [...all.filter((x) => x.n !== f.n), f]); }} />
				: <div key={f.n} className="kept"><div><s>{plain(f.quote)}</s><small>{t.forgot}</small></div><Do what={() => ask("restore", { bot: bot.id, fact: f.n })}>{t.undo}</Do></div>)}
			<p>{kept.length ? t.keepsHow : t.keepsNone}</p>
		</>
	);
}

const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();
function Kept({ bot, fact: { n, quote, note }, drop }: { readonly bot: string; readonly fact: Fact; readonly drop: () => Promise<void> }): ReactNode {
	const [words, setWords] = useState<string>(), [more, setMore] = useState("");
	const save = async (): Promise<void> => {
		if (!words?.trim()) return;
		if (oneLine(words) === quote && oneLine(more) === (note ?? "")) setWords(undefined);
		// It stays until this fact is gone and the new one there. Closed before that, the old words would be seen once more.
		else await ask("correct", { bot, fact: n, quote: words, note: more });
	};
	const key = (e: React.KeyboardEvent): void => {
		if (e.nativeEvent.isComposing) return;
		if (e.key === "Enter") { e.preventDefault(); void save().catch(() => {}); }
		// Only the writing is left, not all that lies over the conversation.
		if (e.key === "Escape") { e.stopPropagation(); setWords(undefined); }
	};
	if (words === undefined) return (
		<div className="kept"><div><q>{plain(quote)}</q>{note && <small>{plain(note)}</small>}</div>
			<button aria-label={t.changeIt(plain(quote))} title={t.change} onClick={() => { setWords(quote); setMore(note ?? ""); }}><Icon name="change" /></button>
			<button aria-label={t.dropIt(plain(quote))} title={t.dropKept} onClick={() => void drop().catch(() => {})}><Icon name="close" /></button></div>
	);
	return (
		<div className="kept open" onKeyDown={key}>
			<label className="field">{t.inYourWords}<textarea autoFocus value={words} maxLength={LONGEST} onFocus={(e) => e.target.setSelectionRange(words.length, words.length)} onChange={(e) => setWords(e.target.value)} /></label>
			{note && <label className="field">{t.itsNote}<textarea value={more} maxLength={LONGEST} onChange={(e) => setMore(e.target.value)} /></label>}
			<footer><button className="btn" onClick={() => setWords(undefined)}>{t.cancel}</button><Do acc off={!words.trim()} what={save}>{t.save}</Do></footer>
		</div>
	);
}

function Look({ known, bot, chief, choose }: { readonly known: Known; readonly bot: PageBot; readonly chief: boolean; readonly choose: () => void }): ReactNode {
	const called = bot.name === bot.job ? "" : bot.name, [name, setName] = useState(called), [does, setDoes] = useState(bot.does), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	const save = (change: Partial<PageFace>): void => {
		const now = { id: bot.id, name: name.trim() || bot.job, does, colour: bot.colour, ...change };
		setName(now.name === bot.job ? "" : now.name); setWrong("");
		// Another has this name: it keeps its own, and says why.
		if (now.name !== bot.name || now.does !== bot.does || now.colour !== bot.colour) void ask("change", now).catch((e: unknown) => { if (e instanceof RefusedError) { setWrong(e.message); setName(called); } });
	};
	const enter = (e: React.KeyboardEvent<HTMLElement>): void => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } };
	return (
		<>
			<Head>{t.colour}</Head><Swatches colour={bot.colour} pick={(colour) => save({ colour })} />
			<label className="field">{t.nickname}<input value={name} maxLength={30} placeholder={bot.job} onChange={(e) => setName(e.target.value)} onBlur={() => save({})} onKeyDown={enter} /></label>
			{wrong && <p role="alert">{wrong}</p>}
			{!chief && <div className="field">{t.job}<output>{bot.job}</output></div>}
			{!chief && <label className="field">{t.does}<textarea rows={3} value={does} maxLength={400} placeholder={t.doesHint} onChange={(e) => setDoes(e.target.value)} onBlur={() => save({})} onKeyDown={enter} /></label>}
			<Head>{t.runsOn}</Head><Item icon={<Icon name="model" />} title={bot.model ?? known.model ? inShort((bot.model ?? known.model)!, known) : t.noModel} more={bot.model ? known.sources.find((s) => s.id === bot.model!.source)?.label ?? "" : t.asOthers} does={choose} />
			{!chief && (sure
				? <div className="sure"><p>{t.letGoSure(bot.name)}</p><Do what={async () => { setBusy(!(await ask("dismiss", { bot: bot.id })).ok); }}>{t.letGo}</Do><button className="btn" onClick={() => setSure(false)}>{t.cancel}</button>{busy && <p>{t.letGoBusy}</p>}</div>
				: <button className="btn" onClick={() => setSure(true)}>{t.letGo}</button>)}
		</>
	);
}
