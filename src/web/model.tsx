import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { PageBot, PageModel, PageOffer } from "../app/api.ts";
import { Icon } from "./icons.tsx";
import { ask, RefusedError, type Known } from "./live.ts";
import { plain } from "./plain.ts";
import { Select } from "./select.tsx";
import { t } from "./texts.ts";

const m = t.model;
/** What Claude Code calls the model that the plan comes with. */
const USUAL = "default";
const nameOf = ({ id, name = id }: PageOffer): string => name === USUAL ? m.usual : plain(name);
/** How hard it thinks. Nothing chosen has a word too. */
const inEffort = (effort = ""): string => m.efforts[effort] ?? effort;
/** Which model it is, with its version where that is known, and how hard it thinks. */
export const inShort = ({ source, model, effort }: PageModel, { sources }: Known): string => [nameOf(sources.find((s) => s.id === source)?.models?.find((x) => x.id === model) ?? { id: model }), effort && inEffort(effort)].filter(Boolean).join(" \u00b7 ");
export const inWords = (now: PageModel, known: Known): string => [inShort(now, known), known.sources.find((s) => s.id === now.source)?.label].filter(Boolean).join(" \u00b7 ");

/** `now`: what it runs on. `own`: whether it has that for itself; undefined where there is nobody whose model it could use. `whom`: for a Bot, for one on a card, or for all. */
interface Runs { readonly known: Known; readonly now: PageModel | null; readonly own?: boolean | undefined; readonly whom: { readonly bot?: string; readonly card?: string; readonly name?: string } }

/** What is chosen or typed stands at the end of its line. */
const Line = ({ name, children }: { readonly name: string; readonly children: ReactNode }): ReactNode => <div className="set"><span className="what"><b>{name}</b></span>{children}</div>;
const Typed = ({ name, children }: { readonly name: string; readonly children: ReactNode }): ReactNode => <label className="set"><span className="what"><b>{name}</b></span>{children}</label>;

/** Where a model comes from, which one, and how hard it thinks. What is chosen holds at once. The key is held here only, until it is handed over or this closes. */
export function Choose({ known, now, own, whom }: Runs): ReactNode {
	const [source, setSource] = useState(now?.source ?? ""), [address, setAddress] = useState(now?.address), [key, setKey] = useState(""), [listed, setListed] = useState<readonly PageOffer[]>(), [wanted, setWanted] = useState<PageModel>(), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(""), asked = useRef(0);
	const from = known.sources.find((s) => s.id === source), at = from?.address === undefined ? {} : { address: address ?? from.address }, models = from?.models ?? listed;
	// What was chosen is shown until it holds.
	const held = wanted ?? now, there = held && held.source === source && (held.address ?? "") === (at.address ?? "").trim().replace(/\/+$/, "") ? held : undefined, offer = models?.find((x) => x.id === there?.model), efforts = offer?.efforts ?? [];
	useEffect(() => setWanted(undefined), [now?.source, now?.address, now?.model, now?.effort]);
	const why = (e: unknown): string => e instanceof RefusedError ? e.message : t.gone;
	const see = async (): Promise<void> => {
		const mine = ++asked.current;
		setBusy(true); setWrong("");
		try { const found = await ask("models", { source, ...at, ...(key ? { key } : {}) }); if (mine === asked.current) setListed(found.models); }
		// That it wants a key is seen from the empty field.
		catch (e) { if (mine === asked.current && !(e instanceof RefusedError && e.code === "no_key" && !key)) setWrong(why(e)); }
		if (mine === asked.current) setBusy(false);
	};
	// With a key from before, or without need of one, its models are there at once.
	useEffect(() => { if (from && at.address !== "") void see(); }, [source]);
	/** What was listed is true only for this place and this key. */
	const anew = (change: () => void): void => { asked.current++; change(); setListed(undefined); setBusy(false); setWrong(""); };
	const hold = (model: PageOffer, effort: string | undefined): void => {
		const runs: PageModel = { source, ...at, model: model.id, ...(effort && model.efforts?.includes(effort) ? { effort } : {}) };
		setWanted(runs); setWrong("");
		void ask("connect", { ...whom, ...runs, ...(key ? { key } : {}) }).then(() => setKey(""), (e: unknown) => { setWanted(undefined); setWrong(why(e)); });
	};
	return (
		<div className="choose">
			<div className="sets">
				<Line name={m.where}><Select name={m.where} of={known.sources.map((s) => ({ id: s.id, says: s.label }))} now={source} none={m.choose} pick={(id) => anew(() => { setSource(id); setAddress(undefined); setKey(""); })} /></Line>
				{from && from.key !== "none" && <div className="key" onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void see(); } }}>
					{from.address !== undefined && <Typed name={m.address}><input value={address ?? from.address} placeholder="https://" spellCheck={false} autoCapitalize="off" onChange={(e) => anew(() => setAddress(e.target.value))} /></Typed>}
					<Typed name={from.key === "needed" ? m.key : m.keyOptional}><input type="password" value={key} placeholder={m.keyHint} autoComplete="off" onChange={(e) => anew(() => setKey(e.target.value))} /></Typed>
				</div>}
				{models && <Line name={m.which}><Select name={m.which} of={[...there && !offer ? [{ id: there.model, says: plain(there.model) }] : [], ...models.map((x) => ({ id: x.id, says: x.id === USUAL && x.name && x.name !== USUAL ? m.asUsual(plain(x.name)) : nameOf(x) }))]} now={there?.model} none={models.length ? m.choose : m.none} off={!!wanted || !models.length} pick={(id) => hold(models.find((x) => x.id === id)!, there?.effort)} /></Line>}
				{offer && efforts.length > 0 && <Line name={m.effort}><Select name={m.effort} of={["", ...efforts].map((x) => ({ id: x, says: inEffort(x) }))} now={there?.effort ?? ""} off={!!wanted} pick={(id) => hold(offer, id)} /></Line>}
			</div>
			{from && from.key !== "none" && !models && <button type="button" className="btn acc" disabled={busy} onClick={() => void see()}>{busy ? m.looking : m.see}</button>}
			{wrong && <p className="wrong" role="alert">{wrong}</p>}
			{from && <p className="small">{from.key === "none" ? m.claude : known.keysLast ? m.keyLasts : m.keyDoesNotLast}</p>}
			{own === false && <p className="small">{m.shares}</p>}
			{own && whom.bot !== undefined && <button type="button" className="btn" onClick={() => { setWrong(""); void ask("share", { ...whom, bot: whom.bot! }).then(() => { if (known.model) { const { source: s, address: a } = known.model; anew(() => { setSource(s); setAddress(a); setKey(""); }); } }, (e: unknown) => setWrong(why(e))); }}>{m.share}</button>}
		</div>
	);
}

/** One button that says what somebody runs on, and opens where that is chosen. `means`: how far it goes. */
export function RunsOn({ whose, means, ...runs }: Runs & { readonly whose: string; readonly means: string }): ReactNode {
	const id = useId(), [open, setOpen] = useState(false), { now, known } = runs, says = now ? inShort(now, known) : t.chooseModel;
	return <>
		<button type="button" className="runs" popoverTarget={id} aria-expanded={open} aria-label={`${m.titleOf(whose)}: ${says}`} title={m.titleOf(whose)}><span>{says}</span><Icon name="settings" /></button>
		<div id={id} popover="auto" role="dialog" aria-label={m.titleOf(whose)} className="pop" onToggle={(e) => { if (e.target === e.currentTarget) setOpen(e.newState === "open"); }}>{open && <><h2>{m.titleOf(whose)}</h2><p>{means}</p><Choose {...runs} /></>}</div>
	</>;
}

/** The same in the middle of the page. `bot`: for this one only. */
export function ChooseModel({ known, bot, close }: { readonly known: Known; readonly bot?: PageBot | undefined; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), title = bot ? m.titleOf(bot.name) : m.title;
	useEffect(() => { dialog.current!.showModal(); }, []);
	return (
		<dialog className="dlg" ref={dialog} onClose={close} aria-label={title}>
			<h2>{title}</h2><p>{bot ? m.only(bot.name) : m.why}</p>
			<Choose known={known} now={bot?.model ?? known.model} own={bot && !!bot.model} whom={bot ? { bot: bot.id } : {}} />
			<footer><button type="button" className="btn acc" onClick={close}>{m.close}</button></footer>
		</dialog>
	);
}
