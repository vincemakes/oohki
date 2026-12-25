// What holds for all of Oohki and not for one Bot.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { GUESS, MOST_CORES, MOST_DOLLARS, MOST_GB } from "../app/api.ts";
import { ask, type Known } from "./live.ts";
import { atLogin, type AtLogin } from "./login.ts";
import { inWords } from "./model.tsx";
import { stands } from "./services.tsx";
import { t } from "./texts.ts";
import { THEMES, useTheme } from "./theme.ts";

const s = t.settings;

function Login({ of }: { readonly of: NonNullable<typeof atLogin> }): ReactNode {
	const [now, setNow] = useState<AtLogin | "refused">();
	useEffect(() => { void of.get().then(setNow); }, [of]);
	const on = now === "on", turn = async (): Promise<void> => { const then = await of.set(!on); setNow(!on && then === "off" ? "refused" : then); };
	return now && <div className="set"><span className="what"><b>{s.login}</b><small>{now === "asks" ? s.loginAsks : now === "refused" ? s.loginRefused : s.loginMore}</small></span>
		<button type="button" className="switch" role="switch" aria-checked={on} aria-label={s.login} onClick={() => void turn()} /></div>;
}

/** Every site is open to every Bot. */
const Web = ({ on }: { readonly on: boolean }): ReactNode => (
	<div className="set"><span className="what"><b>{s.web}</b><small>{s.webMore}</small></span>
		<button type="button" className="switch" role="switch" aria-checked={on} aria-label={s.web} onClick={() => void ask("web", { on: !on }).catch(() => {})} /></div>
);

const inDollars = (n: number): string => n > 0 && n < 0.01 ? s.underACent : n.toLocaleString("en", { style: "currency", currency: "USD" });
/** What was typed as an amount. Null: nothing, so no limit. Undefined: not an amount. */
function amountIn(typed: string, most: number): number | null | undefined {
	const plain = typed.replace(/\$|GB|cores?/i, "").trim(), thousands = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(plain), n = Number(thousands ? plain.replaceAll(",", "") : plain.replace(",", "."));
	return plain === "" ? null : n > 0 && n <= most ? n : undefined;
}

/** A limit. Saved on Enter or when the field is left. What is not an amount gives way to what holds. */
function Most({ holds, most, unit, name, sum, keep }: { readonly holds: number | null; readonly most: number; readonly unit: "$" | "GB" | "cores"; readonly name: string; readonly sum: string; readonly keep: (wanted: number | null) => Promise<unknown> }): ReactNode {
	const [typed, setTyped] = useState<string>();
	// What was typed stays until it holds. Put away before that, the old limit would be seen once more; and what was typed since
	// then is not what has come to hold.
	useEffect(() => setTyped((now) => now !== undefined && amountIn(now, most) !== holds ? now : undefined), [holds]);
	const save = (): void => {
		const wanted = typed === undefined ? undefined : amountIn(typed, most);
		if (wanted === undefined || wanted === holds) setTyped(undefined); else void keep(wanted).catch(() => setTyped(undefined));
	};
	return <label className="set"><span className="what"><b>{name}</b><small>{sum}</small></span>
		<span className="amount">{unit === "$" && unit}<input inputMode="decimal" autoComplete="off" value={typed ?? holds ?? ""} placeholder={s.noLimit} aria-label={name} onChange={(e) => setTyped(e.target.value)} onBlur={save}
			onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape" && typed !== undefined) { e.preventDefault(); setTyped(undefined); } }} />{unit !== "$" && unit}</span></label>;
}

export function Settings({ known, choose, services: connect, skills: open, close }: { readonly known: Known; readonly choose: () => void; readonly services: () => void; readonly skills: () => void; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), [theme, setTheme] = useTheme(), { model, money, room, services, skills } = known, wanting = services.find((x) => x.state === "sign" || x.state === "failed");
	useEffect(() => { dialog.current!.showModal(); }, []);
	return (
		<dialog className="dlg ink" ref={dialog} onClose={close} aria-label={s.title}>
			<h2>{s.title}</h2>
			<div className="set"><span className="what"><b>{s.look}</b></span>
				<div className="tabs" role="radiogroup" aria-label={s.look}>{THEMES.map((x) => <button key={x} type="button" role="radio" aria-checked={x === theme} onClick={() => setTheme(x)}>{s.looks[x]}</button>)}</div></div>
			<div className="set"><span className="what"><b>{s.model}</b><small>{model ? inWords(model, known) : t.noModel}</small></span>
				<button type="button" className={model ? "btn" : "btn acc"} onClick={choose}>{model ? s.another : t.chooseModel}</button></div>
			<div className="set"><span className="what"><b>{t.services.title}</b><small>{wanting ? `${wanting.name}: ${stands(wanting)}` : services.map((x) => x.name).join(", ") || t.services.none}</small></span>
				<button type="button" className="btn" onClick={connect}>{services.length ? t.services.manage : t.services.connectOne}</button></div>
			<div className="set"><span className="what"><b>{t.skills.title}</b><small>{skills.there.map((x) => x.name).join(", ") || t.skills.none}</small></span>
				<button type="button" className="btn" onClick={open}>{t.skills.manage}</button></div>
			<Web on={known.web} />
			{atLogin && <Login of={atLogin} />}
			<Most holds={money.limits.day} most={MOST_DOLLARS} unit="$" name={s.mostInDay} sum={s.today(inDollars(money.today))} keep={(day) => ask("limit", { ...money.limits, day })} />
			<Most holds={money.limits.month} most={MOST_DOLLARS} unit="$" name={s.mostInMonth} sum={s.month(inDollars(money.month))} keep={(month) => ask("limit", { ...money.limits, month })} />
			<p className="small">{s.money}{money.guessed.length > 0 && <b>{s.guessed(money.guessed.join(", "), GUESS.read, GUESS.written)}</b>}</p>
			<Most holds={room.limits.memory} most={MOST_GB} unit="GB" name={s.mostMemory} sum={s.takes(room.memory)} keep={(memory) => ask("room", { ...room.limits, memory })} />
			<Most holds={room.limits.cores} most={MOST_CORES} unit="cores" name={s.mostCores} sum={s.uses(room.cores)} keep={(cores) => ask("room", { ...room.limits, cores })} />
			<Most holds={room.limits.disk} most={MOST_GB} unit="GB" name={s.mostDisk} sum={s.takes(room.disk)} keep={(disk) => ask("room", { ...room.limits, disk })} />
			<p className="small">{s.room}</p>
			<footer><button type="button" className="btn" onClick={close}>{s.close}</button></footer>
		</dialog>
	);
}
