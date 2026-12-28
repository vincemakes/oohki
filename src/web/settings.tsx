// What holds for all of Oohki and not for one Bot: a page of its own, with a list of its parts at the left.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { version } from "../../package.json";
import { GUESS, MOST_CORES, MOST_DOLLARS, MOST_GB } from "../app/api.ts";
import { Icon, type IconName } from "./icons.tsx";
import { ask, type Known } from "./live.ts";
import { atLogin, type AtLogin } from "./login.ts";
import { Choose } from "./model.tsx";
import { Phones } from "./phones.tsx";
import { Services } from "./services.tsx";
import { Skills } from "./skills.tsx";
import { t } from "./texts.ts";
import { THEMES, useTheme } from "./theme.ts";

const s = t.settings;
const PARTS = { general: "gear", models: "model", services: "plug", skills: "keep", phone: "phone", limits: "gauge" } as const satisfies Readonly<Record<string, IconName>>;
/** What the page can be opened at. */
export type Part = keyof typeof PARTS;

/** Lines that belong together, with what they are about. */
const Group = ({ name, more, children }: { readonly name?: string; readonly more?: ReactNode; readonly children: ReactNode }): ReactNode => <section>{name && <h2>{name}</h2>}{more && <p>{more}</p>}<div className="sets">{children}</div></section>;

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

function General({ web }: Known): ReactNode {
	const [theme, setTheme] = useTheme();
	return <>
		<Group name={s.app}>
			<div className="set"><span className="what"><b>{s.look}</b><small>{s.lookMore}</small></span>
				<div className="tabs" role="radiogroup" aria-label={s.look}>{THEMES.map((x) => <button key={x} type="button" role="radio" aria-checked={x === theme} onClick={() => setTheme(x)}>{s.looks[x]}</button>)}</div></div>
			{atLogin && <Login of={atLogin} />}
		</Group>
		<Group name={s.may}><Web on={web} /></Group>
		<p className="version">{s.version(version)}</p>
	</>;
}

const Limits = ({ money, room }: Known): ReactNode => <>
	<Group name={s.spends} more={<>{s.money}{money.guessed.length > 0 && <b>{s.guessed(money.guessed.join(", "), GUESS.read, GUESS.written)}</b>}</>}>
		<Most holds={money.limits.day} most={MOST_DOLLARS} unit="$" name={s.mostInDay} sum={s.today(inDollars(money.today))} keep={(day) => ask("limit", { ...money.limits, day })} />
		<Most holds={money.limits.month} most={MOST_DOLLARS} unit="$" name={s.mostInMonth} sum={s.month(inDollars(money.month))} keep={(month) => ask("limit", { ...money.limits, month })} />
	</Group>
	<Group name={s.computer} more={s.room}>
		<Most holds={room.limits.memory} most={MOST_GB} unit="GB" name={s.mostMemory} sum={s.takes(room.memory)} keep={(memory) => ask("room", { ...room.limits, memory })} />
		<Most holds={room.limits.cores} most={MOST_CORES} unit="cores" name={s.mostCores} sum={s.uses(room.cores)} keep={(cores) => ask("room", { ...room.limits, cores })} />
		<Most holds={room.limits.disk} most={MOST_GB} unit="GB" name={s.mostDisk} sum={s.takes(room.disk)} keep={(disk) => ask("room", { ...room.limits, disk })} />
	</Group>
</>;

const Models = ({ known }: { readonly known: Known }): ReactNode => <section><p>{known.model ? t.model.all : t.model.why}</p><Choose known={known} now={known.model} whom={{}} /></section>;

/** It lies over everything, so what one was reading is still where it was. */
export function Settings({ known, at, go, close }: { readonly known: Known; readonly at: Part; readonly go: (part: Part) => void; readonly close: () => void }): ReactNode {
	const page = useRef<HTMLDialogElement>(null), wants = known.services.some((x) => x.state === "sign" || x.state === "failed");
	useEffect(() => { page.current!.showModal(); }, []);
	return (
		<dialog className="prefs ink" ref={page} onClose={close} aria-label={s.title}>
			<nav className="side" aria-label={s.title}>
				<div className="band" />
				<button type="button" className="go" onClick={close}><Icon name="left" /><span>{s.back}</span></button>
				<h2>{s.title}</h2>
				{(Object.keys(PARTS) as Part[]).map((x) => <button key={x} type="button" className="go" aria-current={x === at ? "page" : undefined} onClick={() => go(x)}><Icon name={PARTS[x]} /><span>{s.parts[x]}</span>{(x === "services" && wants || x === "models" && !known.model) && <i className="dot" />}</button>)}
			</nav>
			<div className="page">
				<div className="band" />
				<div className="inner" key={at}><h1>{s.parts[at]}</h1>
					{at === "general" ? <General {...known} /> : at === "models" ? <Models known={known} /> : at === "services" ? <Services known={known} /> : at === "skills" ? <Skills known={known} /> : at === "phone" ? <Phones of={known.phones} /> : <Limits {...known} />}</div>
			</div>
		</dialog>
	);
}
