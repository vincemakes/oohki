// What the person has connected, and how one more is connected.
import { useEffect, useState, type ReactNode } from "react";
import type { PageService } from "../app/api.ts";
import { ask, RefusedError, type Known } from "./live.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

const s = t.services;

/** How it stands, in a few words. */
function stands({ state, problem, tools = [] }: PageService): string {
	if (state === "ready") { const free = tools.filter((x) => x.reads).length; return s.has(tools.length, free); }
	return [s.states[state], problem && plain(problem)].filter(Boolean).join(" ");
}

function One({ of, busy, act }: { readonly of: PageService; readonly busy: boolean; readonly act: (what: () => Promise<unknown>) => void }): ReactNode {
	const { id, name, on, state, signIn, tools = [], address, command } = of, [sure, setSure] = useState(false);
	return (
		<li>
			<div className="set"><span className="what"><b>{name}</b><small>{stands(of)}</small></span>
				{signIn ? <a className="btn acc" href={signIn} target="_blank" rel="noreferrer">{s.signInAt(new URL(signIn).host)}</a> : state === "sign" ? <button type="button" className="btn acc" disabled={busy} onClick={() => act(() => ask("signIn", { id }))}>{s.signIn}</button>
					: state === "failed" && <button type="button" className="btn" disabled={busy} onClick={() => act(() => ask("turnService", { id, on: true }))}>{t.tryAgain}</button>}
				<button type="button" className="switch" role="switch" aria-checked={on} aria-label={name} disabled={busy} onClick={() => act(() => ask("turnService", { id, on: !on }))} /></div>
			<details><summary>{s.more(name)}</summary>
				<pre>{address ?? command}</pre>
				{tools.length > 0 && <ul>{tools.map((x) => <li key={x.name}><b>{x.name}</b> <em>{x.reads ? s.reads : s.asks}</em><small>{plain(x.says)}</small></li>)}</ul>}
				{sure ? <p>{s.removeSure} <button type="button" className="btn acc" disabled={busy} onClick={() => act(() => ask("removeService", { id }))}>{s.remove}</button> <button type="button" className="btn" onClick={() => setSure(false)}>{t.cancel}</button></p> : <button type="button" className="btn" onClick={() => setSure(true)}>{s.remove}</button>}
			</details>
		</li>
	);
}

/** The key and the secrets are held here only, until they are handed over or this closes. */
function Add({ known, busy, act, cancel, done }: { readonly known: Known; readonly busy: boolean; readonly act: (what: () => Promise<unknown>) => void; readonly cancel: () => void; readonly done: () => void }): ReactNode {
	const [name, setName] = useState(""), [by, setBy] = useState<"address" | "command">("address"), [address, setAddress] = useState(""), [key, setKey] = useState(""), [command, setCommand] = useState(""), [secrets, setSecrets] = useState("");
	const field = { spellCheck: false, autoCapitalize: "off", autoComplete: "off", readOnly: busy } as const;
	return (
		<form onSubmit={(e) => { e.preventDefault(); act(async () => { await ask("addService", { name, ...(by === "address" ? { address, key } : { command, secrets }) }); done(); }); }}>
			<label className="field">{t.name}<input value={name} maxLength={30} placeholder={s.nameHint} {...field} onChange={(e) => setName(e.target.value)} /></label>
			<div className="field">{s.where}<div className="tabs" role="radiogroup" aria-label={s.where}>{(["address", "command"] as const).map((x) => <button key={x} type="button" role="radio" aria-checked={x === by} disabled={busy} onClick={() => setBy(x)}>{s.by[x]}</button>)}</div></div>
			{by === "address" ? <>
				<label className="field">{t.model.address}<input value={address} placeholder="https://" {...field} onChange={(e) => setAddress(e.target.value)} /></label>
				<label className="field">{t.model.keyOptional}<input type="password" value={key} placeholder={s.keyHint} {...field} onChange={(e) => setKey(e.target.value)} /></label>
			</> : <>
				<label className="field">{s.command}<input value={command} placeholder="npx -y …" {...field} onChange={(e) => setCommand(e.target.value)} /></label>
				<label className="field">{s.secrets}<textarea className="secret" rows={2} value={secrets} placeholder="NAME=value" {...field} onChange={(e) => setSecrets(e.target.value)} /></label>
				<p className="wrong">{s.loose}</p>
			</>}
			<p className="small">{known.keysLast ? s.keyLasts : s.keyDoesNotLast}</p>
			<footer><button type="button" className="btn" disabled={busy} onClick={cancel}>{t.cancel}</button><button className="btn acc" disabled={busy || !name.trim() || !(by === "address" ? address : command).trim()}>{busy ? s.connecting : s.connect}</button></footer>
		</form>
	);
}

export function Services({ known }: { readonly known: Known }): ReactNode {
	const { services } = known, [adds, setAdds] = useState(false), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	useEffect(() => { void ask("checkServices", {}).catch(() => {}); }, []);
	const act = (what: () => Promise<unknown>): void => { setBusy(true); setWrong(""); void what().catch((e: unknown) => setWrong(e instanceof RefusedError ? plain(e.message) : t.gone)).finally(() => setBusy(false)); };
	const more = <button type="button" className="btn" onClick={() => setAdds(true)}>{services.length ? s.another : s.connectOne}</button>;
	return (
		<section className="services"><p>{s.why}</p>
			{services.length > 0 ? <ul className="sets">{services.map((x) => <One key={x.id} of={x} busy={busy} act={act} />)}</ul> : !adds && <div className="sets"><div className="set"><span className="what"><small>{s.none}</small></span>{more}</div></div>}
			{adds && <div className="sets form"><Add known={known} busy={busy} act={act} cancel={() => setAdds(false)} done={() => setAdds(false)} /></div>}
			{wrong && <p className="wrong" role="alert">{wrong}</p>}
			{!adds && services.length > 0 && more}
		</section>
	);
}
