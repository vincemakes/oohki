// What the person has connected, and how one more is connected.
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import type { PageService } from "../app/api.ts";
import { lookUp, type KnownService } from "../app/known.ts";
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

interface Adding { readonly known: Known; readonly busy: boolean; readonly act: (what: () => Promise<unknown>) => void; readonly cancel: () => void; readonly done: () => void }
const field = { spellCheck: false, autoCapitalize: "off", autoComplete: "off" } as const;

/** By its name: all else is known. What it wants besides is asked for only then: a key here, a sign-in in the person's browser. */
function ByName({ known, busy, act, cancel, done, other }: Adding & { /** It goes on by the address, with what was typed. */ readonly other: (typed: string) => void }): ReactNode {
	const id = useId(), [typed, setTyped] = useState(""), [at, setAt] = useState(0), [chosen, setChosen] = useState<KnownService>(), [key, setKey] = useState("");
	const { found, closed } = lookUp(typed), hot = Math.min(at, found.length - 1);
	const connect = ({ name, address }: KnownService, key?: string): void => act(async () => {
		const { signIn } = await ask("addService", { name, address, ...(key ? { key } : {}) });
		done();
		// Where a browser does not let it open by itself, the same way is on the page.
		if (signIn) window.open(signIn, "_blank", "noopener,noreferrer");
	});
	const pick = (s: KnownService | undefined): void => { if (!s || busy) return; setTyped(s.name); if (s.key) setChosen(s); else connect(s); };
	const keys = (e: KeyboardEvent): void => {
		if (e.nativeEvent.isComposing) return;
		const to = ({ ArrowDown: hot + 1, ArrowUp: hot - 1 } as Readonly<Record<string, number>>)[e.key];
		if (to !== undefined) { e.preventDefault(); setAt(Math.max(0, Math.min(to, found.length - 1))); }
		if (e.key === "Enter") { e.preventDefault(); pick(found[hot]); }
	};
	if (chosen?.key) return (
		<form onSubmit={(e) => { e.preventDefault(); connect(chosen, key); }}>
			<b>{chosen.name}</b>
			<label className="field">{s.key}<input type="password" autoFocus value={key} {...field} readOnly={busy} onChange={(e) => setKey(e.target.value)} /></label>
			<p className="small">{chosen.key.says} <a href={chosen.key.at} target="_blank" rel="noreferrer">{s.getKey(new URL(chosen.key.at).host)}</a></p>
			<p className="small">{known.keysLast ? s.keyLasts : s.keyDoesNotLast}</p>
			<footer><button type="button" className="btn" disabled={busy} onClick={cancel}>{t.cancel}</button><button className="btn acc" disabled={busy || !key.trim()}>{busy ? s.connecting : s.connect}</button></footer>
		</form>
	);
	return (
		<form onSubmit={(e) => e.preventDefault()}>
			<label className="field">{s.what}<input autoFocus role="combobox" aria-expanded={found.length > 0} aria-controls={id} aria-activedescendant={found.length ? `${id}${hot}` : undefined} value={typed} {...field} readOnly={busy} onKeyDown={keys} onChange={(e) => { setTyped(e.target.value); setAt(0); }} /></label>
			{!busy && <div id={id} role="listbox" aria-label={s.what} className="names">{found.map((x, i) => <button key={x.name} id={`${id}${i}`} type="button" role="option" tabIndex={-1} aria-selected={i === hot} onPointerMove={() => setAt(i)} onClick={() => pick(x)}>{x.name}{x.also && <em> · {x.also.join(", ")}</em>}</button>)}</div>}
			{(busy || !found.length || closed.length > 0) && <p className="small" role="status">{busy ? s.connecting : !typed.trim() ? s.such : closed.length ? s.closed(closed) : s.unknown}</p>}
			<footer><button type="button" className="other" disabled={busy} onClick={() => other(typed.trim())}>{s.byAddress}</button><button type="button" className="btn" disabled={busy} onClick={cancel}>{t.cancel}</button></footer>
		</form>
	);
}

/** By its address or a command. The key and the secrets are held here only, until they are handed over or this closes. */
function Add({ known, busy, act, cancel, done, typed }: Adding & { readonly typed: string }): ReactNode {
	const url = /^https?:/i.test(typed), [name, setName] = useState(url ? "" : typed.slice(0, 30)), [by, setBy] = useState<"address" | "command">("address"), [address, setAddress] = useState(url ? typed : ""), [key, setKey] = useState(""), [command, setCommand] = useState(""), [secrets, setSecrets] = useState("");
	return (
		<form onSubmit={(e) => { e.preventDefault(); act(async () => { await ask("addService", { name, ...(by === "address" ? { address, key } : { command, secrets }) }); done(); }); }}>
			<label className="field">{t.name}<input value={name} maxLength={30} placeholder={s.nameHint} {...field} readOnly={busy} onChange={(e) => setName(e.target.value)} /></label>
			<div className="field">{s.where}<div className="tabs" role="radiogroup" aria-label={s.where}>{(["address", "command"] as const).map((x) => <button key={x} type="button" role="radio" aria-checked={x === by} disabled={busy} onClick={() => setBy(x)}>{s.by[x]}</button>)}</div></div>
			{by === "address" ? <>
				<label className="field">{t.model.address}<input value={address} placeholder="https://" {...field} readOnly={busy} onChange={(e) => setAddress(e.target.value)} /></label>
				<label className="field">{t.model.keyOptional}<input type="password" value={key} placeholder={s.keyHint} {...field} readOnly={busy} onChange={(e) => setKey(e.target.value)} /></label>
			</> : <>
				<label className="field">{s.command}<input value={command} placeholder="npx -y …" {...field} readOnly={busy} onChange={(e) => setCommand(e.target.value)} /></label>
				<label className="field">{s.secrets}<textarea className="secret" rows={2} value={secrets} placeholder="NAME=value" {...field} readOnly={busy} onChange={(e) => setSecrets(e.target.value)} /></label>
				<p className="wrong">{s.loose}</p>
			</>}
			<p className="small">{known.keysLast ? s.keyLasts : s.keyDoesNotLast}</p>
			<footer><button type="button" className="btn" disabled={busy} onClick={cancel}>{t.cancel}</button><button className="btn acc" disabled={busy || !name.trim() || !(by === "address" ? address : command).trim()}>{busy ? s.connecting : s.connect}</button></footer>
		</form>
	);
}

export function Services({ known }: { readonly known: Known }): ReactNode {
	const { services } = known, [adds, setAdds] = useState(false), [other, setOther] = useState<string>(), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	useEffect(() => { void ask("checkServices", {}).catch(() => {}); }, []);
	const act = (what: () => Promise<unknown>): void => { setBusy(true); setWrong(""); void what().catch((e: unknown) => setWrong(e instanceof RefusedError ? plain(e.message) : t.gone)).finally(() => setBusy(false)); };
	const shut = (): void => { setAdds(false); setWrong(""); }, adding = { known, busy, act, cancel: shut, done: shut };
	const more = <button type="button" className="btn" onClick={() => { setOther(undefined); setAdds(true); }}>{services.length ? s.another : s.connectOne}</button>;
	return (
		<section className="services"><p>{s.why}</p>
			{services.length > 0 ? <ul className="sets">{services.map((x) => <One key={x.id} of={x} busy={busy} act={act} />)}</ul> : !adds && <div className="sets"><div className="set"><span className="what"><small>{s.none}</small></span>{more}</div></div>}
			{adds && <div className="sets form">{other === undefined ? <ByName {...adding} other={(typed) => { setWrong(""); setOther(typed); }} /> : <Add {...adding} typed={other} />}</div>}
			{wrong && <p className="wrong" role="alert">{wrong}</p>}
			{!adds && services.length > 0 && more}
		</section>
	);
}
