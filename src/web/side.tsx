// The column on the left: the chief, the other Bots, and what was said anywhere.
import { useEffect, useState, type ReactNode } from "react";
import type { PageBot, PageFound } from "../app/api.ts";
import { Job } from "./hire.tsx";
import { Icon } from "./icons.tsx";
import { inShort, inWords } from "./model.tsx";
import { ask, CHAT, type Known } from "./live.ts";
import { brief, moodOf, news, useFace, type Mood } from "./mood.ts";
import { plain } from "./plain.ts";
import { lastIn, lastOf } from "./seen.ts";
import { asksIn, lastSaid, Pair } from "./team.tsx";
import { t } from "./texts.ts";

export const Figure = ({ mood, size }: { readonly mood: Mood; readonly size: number }): ReactNode => <oohki-avatar size={size} state={useFace(mood)} />;

interface Props {
	readonly known: Known;
	/** The Bot in view. */
	readonly at: string;
	/** Not only the figures. */
	readonly full: boolean;
	readonly over: boolean;
	readonly seen: (place: string, last: number) => boolean;
	readonly go: (bot: string, line?: number) => void;
	readonly show: (yes: boolean) => void;
	readonly hire: () => void;
	readonly settings: () => void;
}

export function Side({ known, at, full, over, seen, go, show, hire, settings }: Props): ReactNode {
	const [wanted, setWanted] = useState(""), [chief, ...others] = known.bots, looking = full && wanted.trim() !== "", mood = moodOf(known, chief!), toggle = full ? t.hideSide : t.showSide;
	return (
		<aside className={`side ${full ? over ? "over" : "" : "slim"}`} aria-label={t.bots}>
			<div className="band">
				<button className="tool" aria-label={toggle} title={toggle} onClick={() => show(!full)}><Icon name="column" /></button>
				{full && <button className="tool" aria-label={t.newBot} title={t.newBot} onClick={hire}><Icon name="plus" /></button>}
			</div>
			{full && <label className="search"><Icon name="back" /><input type="search" value={wanted} placeholder={t.search} aria-label={t.search} onChange={(e) => setWanted(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && wanted) { e.stopPropagation(); setWanted(""); } }} /></label>}
			<div className="list">
				{looking ? <Found known={known} wanted={wanted} go={go} /> : <>
					<button className={`chief ${chief!.colour} ${chief!.id === at ? "on" : ""}`} aria-current={chief!.id === at} title={full ? undefined : chief!.name} onClick={() => go(chief!.id)}>
						<span className="av"><Figure mood={mood} size={full ? 60 : 36} /><Icon name="star" /></span>
						{full && <><b>{chief!.name}</b>{mood === "needsYou" ? <em className="ask">{t.needsYou}</em> : <small>{t.chief}</small>}</>}
						{!full && (mood === "needsYou" || !seen(chief!.id, lastOf(chief!))) && <i className="dot" />}
					</button>
					{others.length > 0 && <Together known={known} on={at === CHAT} full={full} seen={seen(CHAT, lastIn(known.chat))} go={go} />}
					{full && others.length > 0 && <div className="grp"><span>{t.bots} · {others.length}</span><button aria-label={t.newBot} title={t.newBot} onClick={hire}><Icon name="plus" /></button></div>}
					{others.map((b) => <Row key={b.id} known={known} bot={b} on={b.id === at} full={full} seen={seen(b.id, lastOf(b))} go={go} />)}
					{full ? !others.length && <button className="add" onClick={hire}><Icon name="plus" />{t.newBot}</button> : <button className="tool" aria-label={t.newBot} title={t.newBot} onClick={hire}><Icon name="plus" /></button>}
				</>}
			</div>
			<footer>
				{full && <span title={known.model ? inWords(known.model, known) : undefined}>{known.model ? `${t.local} · ${inShort(known.model, known)}` : t.noModel}</span>}
				<button className={known.model ? "tool" : "tool wanted"} aria-label={t.settings.title} title={t.settings.title} onClick={settings}><Icon name="settings" /></button>
			</footer>
		</aside>
	);
}

function Row({ known, bot, on, full, seen, go }: { readonly known: Known; readonly bot: PageBot; readonly on: boolean; readonly full: boolean; readonly seen: boolean; readonly go: Props["go"] }): ReactNode {
	const mood = moodOf(known, bot), last = bot.turns.at(-1), asks = mood === "needsYou";
	return (
		<button className={`bot ${bot.colour} ${on ? "on" : ""}`} aria-current={on} title={full ? undefined : bot.name} onClick={() => go(bot.id)}>
			<span className="av"><Figure mood={mood} size={36} /></span>
			{full && <><span className="what"><b>{bot.name}<Job of={bot} /></b><small>{news(bot)}</small></span><span className="end">{last && <time>{brief(last.at)}</time>}{asks ? <em className="ask">{t.needsYou}</em> : !seen && <i className="dot" aria-label={t.unread} />}</span></>}
			{!full && (asks || !seen) && <i className="dot" />}
		</button>
	);
}

/** Where all of them talk. */
function Together({ known, on, full, seen, go }: { readonly known: Known; readonly on: boolean; readonly full: boolean; readonly seen: boolean; readonly go: Props["go"] }): ReactNode {
	const { bots, chat } = known, last = chat.posts.at(-1), asks = asksIn(known);
	return (
		<button className={`bot ink ${on ? "on" : ""}`} aria-current={on} title={full ? undefined : t.team.title} onClick={() => go(CHAT)}>
			<span className="av"><Pair bots={bots} size={24} /></span>
			{full && <><span className="what"><b>{t.team.title}</b><small>{lastSaid(chat)}</small></span><span className="end">{last && <time>{brief(last.at)}</time>}{asks ? <em className="ask">{t.needsYou}</em> : !seen && <i className="dot" aria-label={t.unread} />}</span></>}
			{!full && (asks || !seen) && <i className="dot" />}
		</button>
	);
}

/** Bots by their name, and lines by their words. */
function Found({ known, wanted, go }: { readonly known: Known; readonly wanted: string; readonly go: Props["go"] }): ReactNode {
	const [found, setFound] = useState<readonly PageFound[] | null>(null), word = wanted.trim(), named = known.bots.filter((b) => b.name.toLowerCase().includes(word.toLowerCase()));
	useEffect(() => {
		let on = true;
		const soon = setTimeout(() => void ask("find", { text: word }).then((a) => { if (on) setFound(a.found); }).catch(() => {}), 150);
		return () => { on = false; clearTimeout(soon); };
	}, [word]);
	return (
		<>
			{named.map((b) => <button key={b.id} className={`bot ${b.colour}`} onClick={() => go(b.id)}><span className="av"><Figure mood={moodOf(known, b)} size={34} /></span><span className="what"><b>{b.name}</b><small>{news(b)}</small></span></button>)}
			{found?.map((f) => {
				const b = known.bots.find((x) => x.id === f.bot), at = f.text.toLowerCase().indexOf(word.toLowerCase());
				return b && <button key={`${f.line} ${f.byBot}`} className={`bot line ${b.colour}`} onClick={() => go(b.id, f.line)}>
					<span className="av"><oohki-avatar size={26} /></span>
					<span className="what"><b>{f.byBot ? b.name : t.toBot(b.name)}</b><small>{at < 0 ? plain(f.text) : <>{plain(f.text.slice(0, at))}<mark>{plain(f.text.slice(at, at + word.length))}</mark>{plain(f.text.slice(at + word.length))}</>}</small></span>
					<span className="end"><time>{brief(f.at)}</time></span>
				</button>;
			})}
			{found && !found.length && !named.length && <p className="none">{t.foundNone}</p>}
		</>
	);
}
