// The column on the left: the chief, the other Bots, and what was said anywhere.
import { useEffect, useState, type ReactNode } from "react";
import type { PageBot, PageFound } from "../app/api.ts";
import { Job } from "./hire.tsx";
import { Icon } from "./icons.tsx";
import { ALL, ask, inTeam, type Known, type OfTeam } from "./live.ts";
import { asked, brief, moodOf, news, useFace, type Mood } from "./mood.ts";
import { plain } from "./plain.ts";
import { lastIn, lastOf } from "./seen.ts";
import { More } from "./more.tsx";
import { asksIn, lastSaid, nameOf, Pair } from "./team.tsx";
import { Lines, standing } from "./teams.tsx";
import { t } from "./texts.ts";

export const Figure = ({ mood, size }: { readonly mood: Mood; readonly size: number }): ReactNode => <oohki-avatar size={size} state={useFace(mood)} />;

interface Props {
	readonly known: Known;
	/** The Bot in view, or the chat. */
	readonly at: string;
	readonly over: boolean;
	readonly seen: (place: string, last: number) => boolean;
	readonly go: (bot: string, line?: number) => void;
	/** For this team. */
	readonly hire: (team: string) => void;
	/** Another team, or another name for this one. */
	readonly form: (team?: string) => void;
	/** Who a Bot is, beside its conversation. */
	readonly edit: (bot: string) => void;
	/** A Bot, or with its chief a team. */
	readonly drop: (bot: string) => void;
	readonly settings: () => void;
}

/** The teams of which only the name is seen. */
const SHUT = "oohki-teams-shut";

export function Side({ known, at, over, seen, go, hire, form, edit, drop, settings }: Props): ReactNode {
	const [wanted, setWanted] = useState(""), [shut, setShut] = useState(() => JSON.parse(localStorage.getItem(SHUT) ?? "[]") as readonly string[]), looking = wanted.trim() !== "", several = known.teams.length > 1, first = known.teams[0]!.id;
	const fold = (id: string): void => { const now = shut.includes(id) ? shut.filter((x) => x !== id) : [...shut, id]; setShut(now); localStorage.setItem(SHUT, JSON.stringify(now)); };
	return (
		<aside className={`side ${over ? "over" : ""}`} aria-label={t.bots}>
			<div className="band">{!several && <button className="tool" aria-label={t.newBot} title={t.newBot} onClick={() => hire(first)}><Icon name="plus" /></button>}</div>
			<label className="search"><Icon name="back" /><input type="search" value={wanted} placeholder={t.search} aria-label={t.search} onChange={(e) => setWanted(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && wanted) { e.stopPropagation(); setWanted(""); } }} /></label>
			<div className="list">
				{looking ? <Found known={known} wanted={wanted} go={go} /> : several ? <>
					<button className={`bot ink ${at === ALL ? "on" : ""}`} aria-current={at === ALL} onClick={() => go(ALL)}><span className="av"><Lines known={known} size={36} /></span><span className="what"><b>{t.teams.all}</b><small>{standing(known, known.bots)}</small></span></button>
					{known.teams.map((x) => <Group key={x.id} mine={inTeam(known, x.id)} at={at} shut={shut.includes(x.id)} seen={seen} go={go} fold={() => fold(x.id)} hire={() => hire(x.id)} edit={edit} drop={drop} form={() => form(x.id)} {...x.id === first ? {} : { end: () => drop(x.id) }} />)}
				</> : <Only mine={inTeam(known, first)} at={at} seen={seen} go={go} edit={edit} drop={drop} hire={() => hire(first)} />}
				{!looking && known.bots.length > 1 && <button className="add" onClick={() => form()}><Icon name="plus" />{t.teams.make}</button>}
			</div>
			<footer><button className="go" onClick={settings}><Icon name="gear" /><span>{t.settings.title}</span>{!known.model && <small>{t.noModel}</small>}</button></footer>
		</aside>
	);
}

interface Its extends Pick<Props, "at" | "seen" | "go" | "edit" | "drop"> { readonly mine: OfTeam; readonly hire: () => void }

/** While there is one team, its chief stands above the others. */
function Only({ mine, at, seen, go, edit, drop, hire }: Its): ReactNode {
	const [chief, ...others] = mine.bots, mood = moodOf(mine, chief!), questions = asked(mine.goals, chief!);
	return (
		<>
			<button className={`chief ${chief!.colour} ${chief!.id === at ? "on" : ""}`} aria-current={chief!.id === at} onClick={() => go(chief!.id)}>
				<span className="av"><Figure mood={mood} size={60} />{mood !== "needsYou" && <Icon name="star" />}</span>
				<b>{chief!.name}</b>{mood === "needsYou" ? <em className="ask">{t.needsYou}</em> : <small>{questions ? t.goal.questions(questions) : t.chief}</small>}
				{mood !== "needsYou" && !seen(chief!.id, lastOf(chief!)) && <i className="dot" aria-label={t.unread} />}
			</button>
			{others.length > 0 && <Together mine={mine} at={at} seen={seen} go={go} />}
			{others.length > 0 && <div className="grp"><span>{t.bots} · {others.length}</span><button aria-label={t.newBot} title={t.newBot} onClick={hire}><Icon name="plus" /></button></div>}
			{others.map((b) => <Row key={b.id} known={mine} bot={b} on={b.id === at} seen={seen(b.id, lastOf(b))} go={go} edit={edit} drop={drop} />)}
			{!others.length && <button className="add" onClick={hire}><Icon name="plus" />{t.newBot}</button>}
		</>
	);
}

/** One of several. Folded, one still sees who is in it, and who waits for the person. */
function Group({ mine, at, shut, seen, go, fold, hire, form, edit, drop, end }: Its & { readonly shut: boolean; readonly fold: () => void; readonly form: () => void; /** Absent for the first: it stays. */ readonly end?: () => void }): ReactNode {
	const { bots } = mine, name = nameOf(mine), [chief, ...others] = bots, waits = bots.filter((b) => moodOf(mine, b) === "needsYou"), fresh = !seen(mine.place, lastIn(mine.chat)) || bots.some((b) => !seen(b.id, lastOf(b)));
	return (
		<section className={`group ${chief!.colour}`} aria-label={name}>
			<header>
				<button className="fold" aria-expanded={!shut} onClick={fold}><Icon name="more" /><b>{name}</b>
					{shut && <><span className="faces">{(waits.length ? waits : bots).slice(0, 4).map((b) => <span key={b.id} className={b.colour}><Figure mood={moodOf(mine, b)} size={22} /></span>)}</span>{waits.length ? <em className={`ask ${waits[0]!.colour}`}>{t.needsYou}</em> : fresh && <i className="dot" aria-label={t.unread} />}</>}
				</button>
				<More of={name} ways={[{ icon: "change", says: t.rename, does: form }, ...end ? [{ icon: "bin", says: t.delete, does: end } as const] : []]} />
				<button aria-label={t.teams.newBot(name)} title={t.newBot} onClick={hire}><Icon name="plus" /></button>
			</header>
			{!shut && <Row known={mine} bot={chief!} chief on={chief!.id === at} seen={seen(chief!.id, lastOf(chief!))} go={go} edit={edit} />}
			{!shut && others.length > 0 && <Together mine={mine} at={at} seen={seen} go={go} />}
			{!shut && others.map((b) => <Row key={b.id} known={mine} bot={b} on={b.id === at} seen={seen(b.id, lastOf(b))} go={go} edit={edit} drop={drop} />)}
		</section>
	);
}

function Row({ known, bot, chief = false, on, seen, go, edit, drop }: { readonly known: Known; readonly bot: PageBot; readonly chief?: boolean; readonly on: boolean; readonly seen: boolean; readonly edit: Props["edit"]; /** Absent for a chief: it goes with its team. */ readonly drop?: Props["drop"]; readonly go: Props["go"] }): ReactNode {
	const mood = moodOf(known, bot), last = bot.turns.at(-1), asks = mood === "needsYou";
	return (
		<div className="row">
			<button className={`bot ${chief ? "leads" : ""} ${bot.colour} ${on ? "on" : ""}`} aria-current={on} onClick={() => go(bot.id)}>
				<span className="av"><Figure mood={mood} size={chief ? 44 : 36} />{chief && !asks && <Icon name="star" />}</span>
				<span className="what"><b>{bot.name}{chief ? <em>{t.chief}</em> : <Job of={bot} />}</b><small>{news(bot, asked(known.goals, bot))}</small></span><span className="end">{last && <time>{brief(last.at)}</time>}{asks ? <em className="ask">{t.needsYou}</em> : !seen && <i className="dot" aria-label={t.unread} />}</span>
			</button>
			<More of={bot.name} ways={[{ icon: "change", says: t.edit, does: () => edit(bot.id) }, ...drop ? [{ icon: "bin", says: t.delete, does: () => drop(bot.id) } as const] : []]} />
		</div>
	);
}

/** Where all of them talk. */
function Together({ mine, at, seen: seenAt, go }: Omit<Its, "hire" | "edit" | "drop">): ReactNode {
	const { bots, chat, place } = mine, last = chat.posts.at(-1), asks = asksIn(mine), on = at === place, seen = seenAt(place, lastIn(chat));
	return (
		<button className={`bot ink ${on ? "on" : ""}`} aria-current={on} onClick={() => go(place)}>
			<span className="av"><Pair bots={bots} size={24} /></span>
			<span className="what"><b>{t.team.title}</b><small>{lastSaid(chat)}</small></span><span className="end">{last && <time>{brief(last.at)}</time>}{asks ? <em className="ask">{t.needsYou}</em> : !seen && <i className="dot" aria-label={t.unread} />}</span>
		</button>
	);
}

/** Bots by their name, and lines by their words. */
function Found({ known, wanted, go }: { readonly known: Known; readonly wanted: string; readonly go: Props["go"] }): ReactNode {
	const [found, setFound] = useState<readonly PageFound[] | null>(null), its = (b: PageBot): ReactNode => known.teams.length > 1 && <i className="job">{nameOf(inTeam(known, b.team))}</i>, word = wanted.trim(), named = known.bots.filter((b) => b.name.toLowerCase().includes(word.toLowerCase()));
	useEffect(() => {
		let on = true;
		const soon = setTimeout(() => void ask("find", { text: word }).then((a) => { if (on) setFound(a.found); }).catch(() => {}), 150);
		return () => { on = false; clearTimeout(soon); };
	}, [word]);
	return (
		<>
			{named.map((b) => <button key={b.id} className={`bot ${b.colour}`} onClick={() => go(b.id)}><span className="av"><Figure mood={moodOf(known, b)} size={34} /></span><span className="what"><b>{b.name}{its(b)}</b><small>{news(b)}</small></span></button>)}
			{found?.map((f) => {
				const b = known.bots.find((x) => x.id === f.bot), at = f.text.toLowerCase().indexOf(word.toLowerCase());
				return b && <button key={`${f.line} ${f.byBot}`} className={`bot line ${b.colour}`} onClick={() => go(b.id, f.line)}>
					<span className="av"><oohki-avatar size={26} /></span>
					<span className="what"><b>{f.byBot ? b.name : t.toBot(b.name)}{its(b)}</b><small>{at < 0 ? plain(f.text) : <>{plain(f.text.slice(0, at))}<mark>{plain(f.text.slice(at, at + word.length))}</mark>{plain(f.text.slice(at + word.length))}</>}</small></span>
					<span className="end"><time>{brief(f.at)}</time></span>
				</button>;
			})}
			{found && !found.length && !named.length && <p className="none">{t.foundNone}</p>}
		</>
	);
}
