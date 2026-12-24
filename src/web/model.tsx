import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PageBot, PageModel, PageSource } from "../app/api.ts";
import { ask, RefusedError, type Known } from "./live.ts";
import { t } from "./texts.ts";

const m = t.model;
/** What Claude Code calls the model that nobody chose. */
const calledFor = (source: string, model: string): string => source === "claude" && model === "default" ? m.usual : model;
/** How hard it thinks. Nothing chosen has a word too. */
const inEffort = (effort = ""): string => m.efforts[effort] ?? effort;
export const inWords = ({ source, model, effort }: PageModel, { sources }: Known): string => [calledFor(source, model), effort && inEffort(effort), sources.find((s) => s.id === source)?.label].filter(Boolean).join(" \u00b7 ");
/** Among the sources: none of its own. */
const SHARE = "share";

/** A model of a place whose models are known, and how hard it thinks. */
export type Runs = Pick<PageModel, "model" | "effort">;
/** Among the models: the way to all that there is. */
const MORE = "more\u2026";
/** Both at hand, without a dialog. `whose`: named to who does not see where it stands. `means`: how far it goes. */
export function Quick({ source, now, whose, means, off = false, pick, more }: { readonly source: PageSource; readonly now: Runs; readonly whose: string; readonly means?: string; readonly off?: boolean; readonly pick: (runs: Runs) => void; readonly more?: () => void }): ReactNode {
	const { models = [], efforts } = source, all = models.includes(now.model) ? models : [now.model, ...models];
	const some = all.map((x) => <option key={x} value={x}>{source.id === "claude" && x === "default" ? m.usualShort : x}</option>);
	return (
		<span className="quick">
			<label><select value={now.model} disabled={off} aria-label={m.modelOf(whose)} title={means} onChange={(e) => { if (e.target.value === MORE) more!(); else pick({ ...now, model: e.target.value }); }}>
				{means ? <optgroup label={means}>{some}</optgroup> : some}{more && <option value={MORE}>{m.more}</option>}
			</select></label>
			{efforts && <label><select value={now.effort ?? ""} disabled={off} aria-label={m.effortOf(whose)} title={means} onChange={(e) => pick({ model: now.model, ...(e.target.value ? { effort: e.target.value } : {}) })}>
				{["", ...efforts].map((x) => <option key={x} value={x}>{inEffort(x)}</option>)}
			</select></label>}
		</span>
	);
}

/** Beside what is written to a Bot: what it runs on. For the chief it is what all others run on that have nothing of their own. */
export function RunsOn({ known, bot, chief, choose, wrong }: { readonly known: Known; readonly bot: PageBot; readonly chief: boolean; readonly choose: () => void; readonly wrong: (why: string) => void }): ReactNode {
	const now = bot.model ?? known.model, source = known.sources.find((s) => s.id === now?.source), own = !chief || !!bot.model, [wanted, setWanted] = useState<Runs>();
	// What was chosen is shown until it holds.
	useEffect(() => setWanted(undefined), [now?.source, now?.model, now?.effort]);
	if (!now || !source?.models) return <button type="button" className="quick" title={now ? m.modelOf(bot.name) : undefined} onClick={choose}>{now ? now.model : t.chooseModel}</button>;
	const pick = (runs: Runs): void => {
		setWanted(runs); wrong("");
		void ask("connect", { ...(own ? { bot: bot.id } : {}), source: source.id, ...runs }).catch((e: unknown) => { setWanted(undefined); wrong(e instanceof RefusedError ? e.message : t.gone); });
	};
	return <Quick source={source} now={wanted ?? now} whose={bot.name} means={own ? m.only(bot.name) : m.all} off={!!wanted} pick={pick} more={choose} />;
}

/** `bot`: for this one only. The key is held here only, until it is handed over or this closes. */
export function ChooseModel({ known, bot, close }: { readonly known: Known; readonly bot?: PageBot | undefined; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), now = bot ? bot.model : known.model;
	const [source, setSource] = useState(now?.source ?? (bot ? SHARE : "")), [address, setAddress] = useState(now?.address), [key, setKey] = useState("");
	const [models, setModels] = useState<readonly string[] | null>(null), [filter, setFilter] = useState(""), [model, setModel] = useState(""), [effort, setEffort] = useState(now?.effort ?? ""), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	useEffect(() => { dialog.current!.showModal(); }, []);
	const from = known.sources.find((s) => s.id === source), at = from?.address === undefined ? {} : { address: address ?? from.address };
	/** What was listed is true only for this place and this key. */
	const anew = (change: () => void): void => { change(); setModels(null); setModel(""); setWrong(""); };
	const tryTo = async (what: () => Promise<void>): Promise<void> => {
		setBusy(true); setWrong("");
		try { await what(); } catch (e) { setWrong(e instanceof RefusedError ? e.message : t.gone); }
		setBusy(false);
	};
	const next = (): Promise<void> => tryTo(source === SHARE ? async () => { await ask("share", { bot: bot!.id }); close(); } : models
		? async () => { await ask("connect", { ...(bot ? { bot: bot.id } : {}), source, ...at, key, model, ...(from?.efforts && effort ? { effort } : {}) }); close(); }
		: async () => { const found = (await ask("models", { source, ...at, key })).models; setModels(found); setModel(found.length === 1 ? found[0]! : found.includes(now?.model ?? "") ? now!.model : ""); });
	const shown = (models ?? []).filter((x) => x.toLowerCase().includes(filter.trim().toLowerCase()));
	return (
		<dialog className="dlg" ref={dialog} onClose={close} aria-label={bot ? m.titleOf(bot.name) : m.title}>
			<form onSubmit={(e) => { e.preventDefault(); void next(); }}>
				<h2>{bot ? m.titleOf(bot.name) : m.title}</h2><p>{bot ? m.whyOf : m.why}</p>
				<fieldset disabled={busy}>
					<legend>{m.where}</legend>
					{bot && <label className="pick"><input type="radio" name="source" checked={source === SHARE} onChange={() => anew(() => { setSource(SHARE); setKey(""); })} />{t.asOthers}{known.model && ` (${calledFor(known.model.source, known.model.model)})`}</label>}
					{known.sources.map((s) => <label key={s.id} className="pick"><input type="radio" name="source" checked={s.id === source} onChange={() => anew(() => { setSource(s.id); setAddress(undefined); setKey(""); })} />{s.label}</label>)}
				</fieldset>
				{from?.key === "none" && <p className="small">{m.claude}</p>}
				{from && from.key !== "none" && <>
					{from.address !== undefined && <label className="field">{m.address}<input value={address ?? from.address} placeholder="https://" spellCheck={false} autoCapitalize="off" readOnly={busy} onChange={(e) => anew(() => setAddress(e.target.value))} /></label>}
					<label className="field">{from.key === "needed" ? m.key : m.keyOptional}<input type="password" value={key} placeholder={m.keyHint} autoComplete="off" readOnly={busy} onChange={(e) => anew(() => setKey(e.target.value))} /></label>
					<p className="small">{known.keysLast ? m.keyLasts : m.keyDoesNotLast}</p>
				</>}
				{models && <fieldset disabled={busy}>
					<legend>{m.which}</legend>
					{models.length > 8 && <input className="filter" value={filter} placeholder={m.filter} aria-label={m.filter} autoFocus onChange={(e) => setFilter(e.target.value)} />}
					<div className="models">{shown.map((x) => <label key={x} className="pick"><input type="radio" name="model" checked={x === model} onChange={() => setModel(x)} />{calledFor(source, x)}</label>)}{!shown.length && <p className="small">{m.none}</p>}</div>
					{from?.efforts && <label className="field">{m.effort}<select value={effort} onChange={(e) => setEffort(e.target.value)}>{["", ...from.efforts].map((x) => <option key={x} value={x}>{inEffort(x)}</option>)}</select></label>}
				</fieldset>}
				{wrong && <p className="wrong" role="alert">{wrong}</p>}
				<footer><button type="button" className="btn" onClick={close}>{m.close}</button><button className="btn acc" disabled={busy || (source !== SHARE && !from) || (!!models && !model)}>{busy ? m.looking : source === SHARE ? m.share : models ? m.connect : m.see}</button></footer>
			</form>
		</dialog>
	);
}
