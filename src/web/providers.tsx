// Where models come from, and who runs on which: a part of the settings, and the only place where a key is typed.
import { useEffect, useState, type ReactNode } from "react";
import type { PageProvider, PageSource } from "../app/api.ts";
import { Do } from "./chat.tsx";
import { Job } from "./hire.tsx";
import { Icon } from "./icons.tsx";
import { ask, inTeam, RefusedError, type Known } from "./live.ts";
import { from, RunsIn, USUAL } from "./model.tsx";
import { More } from "./more.tsx";
import { plain } from "./plain.ts";
import { Select, type Choice } from "./select.tsx";
import { isTeam, nameOf } from "./team.tsx";
import { t } from "./texts.ts";

const m = t.model;
const begins = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const why = (e: unknown): string => e instanceof RefusedError ? e.message : t.gone;

/** How it is paid, or where it is, and how much there is to choose from. */
function about({ source, address, models }: PageProvider, sources: readonly PageSource[]): string {
	const { pays } = sources.find((s) => s.id === source) ?? {}, n = models.filter((x) => x.id !== USUAL).length;
	return `${pays ? begins(m.pays[pays]) : source === "local" ? new URL(address!).host : source === "other" ? m.yours : m.yourPlan} \u00b7 ${m.count(n)}`;
}

function One({ of, known, rekey }: { readonly of: PageProvider; readonly known: Known; readonly rekey: () => void }): ReactNode {
	const [asks, setAsks] = useState(false), [wrong, setWrong] = useState(""), { source, address, name, problem } = of, at = { source, ...(address === undefined ? {} : { address }) }, on = known.bots.filter((b) => from(of, b.model)).map((b) => b.name), usual = from(of, known.model);
	if (asks) return <li className="set prov"><span className="what"><b>{m.removes(name)}</b><small role={wrong ? "alert" : undefined}>{wrong || (usual ? m.inUse : m.gone(on))}</small></span><button type="button" className="btn" autoFocus onClick={() => { setAsks(false); setWrong(""); }}>{t.cancel}</button>{!usual && <Do acc what={() => ask("withdraw", at).catch((e: unknown) => setWrong(why(e)))}>{m.remove}</Do>}</li>;
	return (
		<li className="set prov"><span className="what"><b>{name}</b><small>{problem ? plain(problem.message) : about(of, known.sources)}</small></span>
			{problem && /^(auth|no_key)$/.test(problem.code) && <button type="button" className="btn" onClick={rekey}>{m.newKey}</button>}
			{!of.program && <More of={name} ways={[{ icon: "change", says: m.changeKey, does: rekey }, { icon: "bin", says: m.remove, does: () => setAsks(true) }]} />}</li>
	);
}

/** What can be connected still: of a service with one address there is only one. */
const choices = ({ sources, providers }: Known): Choice[] => sources.filter((s) => s.address !== undefined || !providers.some((p) => p.source === s.id)).map((s) => ({ id: s.id, says: s.label, more: s.pays ? m.pays[s.pays] : s.id === "local" ? m.local : undefined, group: s.address !== undefined ? m.own : s.many ? m.many : m.one }));

/** `of`: one that is there and gets another key. The key is held here only, until it is handed over or this closes. */
function Connect({ known, id, of, close }: { readonly known: Known; readonly id: string; readonly of?: PageProvider | undefined; readonly close: () => void }): ReactNode {
	const [source, setSource] = useState(id), its = known.sources.find((s) => s.id === source)!, [address, setAddress] = useState(of?.address ?? its.address), [key, setKey] = useState(""), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	const field = { spellCheck: false, autoCapitalize: "off", autoComplete: "off", readOnly: busy } as const, send = (): void => {
		setBusy(true); setWrong("");
		ask("provide", { source, ...(address === undefined ? {} : { address }), ...(key ? { key } : {}) }).then(close, (e: unknown) => { setWrong(why(e)); setBusy(false); });
	};
	return (
		<div className="sets form"><form aria-label={of ? m.keyFor(of.name) : m.connect} onSubmit={(e) => { e.preventDefault(); send(); }}>
			{of ? <b>{m.keyFor(of.name)}</b> : <div className="field">{m.where}<Select name={m.where} of={choices(known)} now={source} off={busy} pick={(next) => { setSource(next); setAddress(known.sources.find((s) => s.id === next)!.address); setKey(""); setWrong(""); }} /></div>}
			{!of && address !== undefined && <label className="field">{m.address}<input value={address} placeholder="https://" {...field} onChange={(e) => setAddress(e.target.value)} /></label>}
			<label className="field">{its.key === "needed" ? m.key : m.keyOptional}<input key={source} type="password" value={key} autoFocus {...field} onChange={(e) => setKey(e.target.value)} /></label>
			{wrong && <p className="wrong" role="alert">{wrong}</p>}
			<footer><button type="button" className="btn" disabled={busy} onClick={close}>{t.cancel}</button><button className="btn acc" disabled={busy || its.key === "needed" && !key.trim() || address?.trim() === ""}>{busy ? m.looking : of ? t.save : t.services.connect}</button></footer>
		</form></div>
	);
}

export function Models({ known }: { readonly known: Known }): ReactNode {
	const { providers, teams, model } = known, [form, setForm] = useState<{ readonly id: string; readonly of?: PageProvider }>();
	useEffect(() => { void ask("models", {}).catch(() => {}); }, []);
	return <>
		<section><h2>{m.providers}</h2><p>{known.keysLast ? m.keysLast : m.keysDoNotLast}</p>
			{providers.length > 0 && <ul className="sets">{providers.map((p) => <One key={`${p.source} ${p.address}`} of={p} known={known} rekey={() => setForm({ id: p.source, of: p })} />)}</ul>}
			{form ? <Connect key={`${form.id} ${form.of?.address}`} known={known} {...form} close={() => setForm(undefined)} /> : <Select name={m.connect} face={<><Icon name="plus" />{m.connect}</>} of={choices(known)} now={undefined} pick={(id) => setForm({ id })} />}
		</section>
		<section><h2>{m.who}</h2>
			<div className="sets">
				<div className="set"><span className="what"><b>{m.usual}</b><small>{m.all}</small></span><RunsIn known={known} now={model} whose={m.usual} whom={{}} /></div>
				{teams.map((x) => inTeam(known, x.id)).flatMap((mine) => mine.bots.map((b, i) => <div key={b.id} className={`set one ${b.colour}`}><oohki-avatar size={24} /><span className="what"><b>{b.name}</b>{isTeam(known, b.team) && !i ? <i className="job">{nameOf(mine)}</i> : <Job of={b} />}</span><RunsIn known={known} now={b.model ?? model} own={model ? !!b.model : undefined} whose={b.name} whom={{ bot: b.id }} /></div>))}
			</div>
		</section>
	</>;
}
