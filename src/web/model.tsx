import { useEffect, useRef, useState, type ReactNode } from "react";
import { ask, RefusedError, type Known } from "./live.ts";
import { t } from "./texts.ts";

const m = t.model;

/** The key is held here only, until it is handed over or this closes. */
export function ChooseModel({ known, close }: { readonly known: Known; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), now = known.model;
	const [source, setSource] = useState(now?.source ?? ""), [address, setAddress] = useState(now?.address), [key, setKey] = useState("");
	const [models, setModels] = useState<readonly string[] | null>(null), [filter, setFilter] = useState(""), [model, setModel] = useState(""), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	useEffect(() => { dialog.current!.showModal(); }, []);
	const from = known.sources.find((s) => s.id === source), at = from?.address === undefined ? {} : { address: address ?? from.address };
	/** What was listed is true only for this place and this key. */
	const anew = (change: () => void): void => { change(); setModels(null); setModel(""); setWrong(""); };
	const tryTo = async (what: () => Promise<void>): Promise<void> => {
		setBusy(true); setWrong("");
		try { await what(); } catch (e) { setWrong(e instanceof RefusedError ? e.message : t.gone); }
		setBusy(false);
	};
	const next = (): Promise<void> => tryTo(models
		? async () => { await ask("connect", { source, ...at, key, model }); close(); }
		: async () => { const found = (await ask("models", { source, ...at, key })).models; setModels(found); setModel(found.length === 1 ? found[0]! : found.includes(now?.model ?? "") ? now!.model : ""); });
	const shown = (models ?? []).filter((x) => x.toLowerCase().includes(filter.trim().toLowerCase()));
	return (
		<dialog className="dlg" ref={dialog} onClose={close} aria-label={m.title}>
			<form onSubmit={(e) => { e.preventDefault(); void next(); }}>
				<h2>{m.title}</h2><p>{m.why}</p>
				<fieldset disabled={busy}>
					<legend>{m.where}</legend>
					{known.sources.map((s) => <label key={s.id} className="pick"><input type="radio" name="source" checked={s.id === source} onChange={() => anew(() => { setSource(s.id); setAddress(undefined); setKey(""); })} />{s.label}</label>)}
				</fieldset>
				{from && <>
					{from.address !== undefined && <label className="field">{m.address}<input value={address ?? from.address} placeholder="https://" spellCheck={false} autoCapitalize="off" readOnly={busy} onChange={(e) => anew(() => setAddress(e.target.value))} /></label>}
					<label className="field">{from.key === "needed" ? m.key : m.keyOptional}<input type="password" value={key} placeholder={m.keyHint} autoComplete="off" readOnly={busy} onChange={(e) => anew(() => setKey(e.target.value))} /></label>
					<p className="small">{known.keysLast ? m.keyLasts : m.keyDoesNotLast}</p>
				</>}
				{models && <fieldset disabled={busy}>
					<legend>{m.which}</legend>
					{models.length > 8 && <input className="filter" value={filter} placeholder={m.filter} aria-label={m.filter} autoFocus onChange={(e) => setFilter(e.target.value)} />}
					<div className="models">{shown.map((x) => <label key={x} className="pick"><input type="radio" name="model" checked={x === model} onChange={() => setModel(x)} />{x}</label>)}{!shown.length && <p className="small">{m.none}</p>}</div>
				</fieldset>}
				{wrong && <p className="wrong" role="alert">{wrong}</p>}
				<footer><button type="button" className="btn" onClick={close}>{m.close}</button><button className="btn acc" disabled={busy || !from || (!!models && !model)}>{busy ? m.looking : models ? m.connect : m.see}</button></footer>
			</form>
		</dialog>
	);
}
