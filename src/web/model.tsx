// What somebody runs on: the words for it, and the one list it is chosen from, wherever that is.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { PageModel, PageOffer, PageProvider } from "../app/api.ts";
import { Icon } from "./icons.tsx";
import { ask, RefusedError, type Known } from "./live.ts";
import { plain } from "./plain.ts";
import { Select } from "./select.tsx";
import { t } from "./texts.ts";

const m = t.model;
/** What a program calls the model that the plan comes with. It is another one's second name, so it is offered only where it holds. */
export const USUAL = "default";
const nameOf = ({ id, name = id }: PageOffer): string => id === USUAL ? name === USUAL ? m.plan : m.asPlan(plain(name)) : plain(name);
/** How hard it thinks. Nothing chosen has a word too. */
const inEffort = (effort = ""): string => m.efforts[effort] ?? effort;
/** Whether it comes from there. */
export const from = ({ source, address }: Pick<PageProvider, "source" | "address">, of: PageModel | null): boolean => of?.source === source && of.address === address;
const offerOf = (of: PageModel | null, { providers }: Known): PageOffer | undefined => providers.find((p) => from(p, of))?.models.find((x) => x.id === of!.model);
/** Which model it is, with its version where that is known, and how hard it thinks. */
export const inShort = (now: PageModel, known: Known): string => { const { id, name } = offerOf(now, known) ?? { id: now.model }; return [name === USUAL ? m.plan : plain(name ?? id), now.effort && inEffort(now.effort)].filter(Boolean).join(" \u00b7 "); };

/** Told when somebody wants to connect a service, which is done in the settings. */
export const connects = new EventTarget();

/** `now`: what it runs on. `own`: whether it has that for itself or as all the others; undefined where there is nothing it could share. `whom`: for a Bot, for one on a card, or for all. */
interface Runs { readonly known: Known; readonly now: PageModel | null; readonly own?: boolean | undefined; readonly whom: { readonly bot?: string; readonly card?: string; readonly name?: string } }
/** One line of the list. Without `runs`: what all the others use. */
interface Line { readonly key: string; readonly says: string; readonly runs?: PageModel; readonly efforts?: readonly string[] | undefined; readonly of?: PageProvider }

function linesOf({ known, now, own }: Runs): Line[] {
	return [
		...(own !== undefined && known.model ? [{ key: "", says: m.usual }] : []),
		...known.providers.flatMap((of) => of.models.flatMap((x) => { const { source, address } = of, runs = { source, ...(address === undefined ? {} : { address }), model: x.id }; return x.id === USUAL && !(from(of, now) && now!.model === USUAL) ? [] : [{ key: JSON.stringify([source, address, x.id]), says: nameOf(x), runs, efforts: x.efforts, of }]; })),
	];
}

/** A button that says what holds, and under it all the models there are, by where they come from. What is chosen holds at once. `look`: of the button. */
function Pick({ name, look, icon, says, ...runs }: Runs & { readonly name: string; readonly look: string; readonly icon: "choose" | "settings"; /** Instead of the model's name, while it has none of its own. */ readonly says?: string }): ReactNode {
	const { known, now, own, whom } = runs, id = useId(), list = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), [text, setText] = useState(""), [at, setAt] = useState<number>(), [wanted, setWanted] = useState<{ readonly runs?: PageModel }>(), [wrong, setWrong] = useState("");
	// What was chosen is shown until it holds.
	useEffect(() => setWanted(undefined), [own, now?.source, now?.address, now?.model, now?.effort]);
	// An answer ends on the model that it was begun with, unless that one does not answer. Then the new one takes over at once.
	const later = !whom.card && known.bots.some((b) => (whom.bot ? b.id === whom.bot : !b.model) && b.turns.some((x) => (x.state === "working" || x.state === "waiting") && !x.trying));
	const held = wanted ? wanted.runs ?? known.model : now, shares = wanted ? !wanted.runs : own === false, all = open ? linesOf(runs) : [], words = text.toLowerCase().split(/\s+/).filter(Boolean);
	const lines = all.filter((x) => words.every((w) => `${x.of?.name ?? ""} ${x.says} ${x.runs?.model ?? ""}`.toLowerCase().includes(w))), holds = lines.findIndex((x) => x.runs ? !shares && x.of && from(x.of, held) && x.runs.model === held?.model : shares);
	const hot = Math.min(at ?? (words.length ? 0 : Math.max(0, holds)), lines.length - 1), offer = offerOf(held, known), efforts = offer?.efforts ?? [];
	const show = (block: "nearest" | "center"): void => list.current!.querySelector(".on")?.scrollIntoView({ block });
	useEffect(() => { if (open) show("nearest"); }, [open, hot, text]);
	const put = (to: PageModel | undefined): void => {
		setWanted(to ? { runs: to } : {}); setWrong("");
		// It is shut by then, and says at the same place why it could not be.
		void (to ? ask("connect", { ...whom, ...to }) : ask("share", { ...whom, bot: whom.bot! })).catch((e: unknown) => { setWanted(undefined); setWrong(e instanceof RefusedError ? e.message : t.gone); list.current?.showPopover({ source: button.current! }); });
	};
	const pick = (x: Line | undefined): void => {
		if (!x) return;
		list.current!.hidePopover();
		if (x !== lines[holds]) put(x.runs && { ...x.runs, ...(held?.effort && x.efforts?.includes(held.effort) ? { effort: held.effort } : {}) });
	};
	const keys = (e: KeyboardEvent): void => {
		if (e.nativeEvent.isComposing) return;
		const to = ({ ArrowDown: hot + 1, ArrowUp: hot - 1 } as Readonly<Record<string, number>>)[e.key];
		if (to !== undefined) { e.preventDefault(); setAt(Math.max(0, Math.min(to, lines.length - 1))); }
		if (e.key === "Enter") { e.preventDefault(); pick(lines[hot]); }
	};
	const said = held && !(says && shares) ? inShort(held, known) : says ?? t.chooseModel;
	return <>
		<button ref={button} type="button" className={`${look} ${says && shares ? "as" : ""}`} popoverTarget={id} aria-haspopup="listbox" aria-expanded={open} aria-label={`${name}: ${said}`} title={look === "runs" ? name : undefined}><span>{said}</span><Icon name={icon} /></button>
		<div id={id} ref={list} popover="auto" role="dialog" aria-label={name} className="options pick"
			onBeforeToggle={(e) => { if (e.target === e.currentTarget && e.newState === "open") { setOpen(true); setText(""); setAt(undefined); void ask("models", {}).catch(() => {}); } }}
			onToggle={(e) => { if (e.target !== e.currentTarget) return; e.stopPropagation(); if (e.newState === "open") { list.current!.querySelector("input")?.focus(); show("center"); } else { setOpen(false); setWrong(""); } }}>
			{open && (all.some((x) => x.runs) ? <>
				<label className="find"><Icon name="back" />{/* The browser goes there as the list opens. A moment later, and a quick first word would still go to the button. */}<input ref={(e) => e?.setAttribute("autofocus", "")} role="combobox" aria-expanded="true" aria-controls={`${id}all`} aria-activedescendant={lines.length ? `${id}${hot}` : undefined} value={text} placeholder={m.search} aria-label={m.search} spellCheck={false} autoComplete="off" onChange={(e) => { setText(e.target.value); setAt(undefined); }} onKeyDown={keys} /></label>
				<div className="all" id={`${id}all`} role="listbox" aria-label={name}>
					{lines.map((x, i) => <div key={x.key} role="presentation">
						{x.of && x.of !== lines[i - 1]?.of && <h5>{x.of.name}</h5>}
						<button type="button" id={`${id}${i}`} role="option" tabIndex={-1} aria-selected={i === holds} className={i === hot ? "on" : ""} onPointerMove={() => setAt(i)} onClick={() => pick(x)}><span>{x.says}{!x.runs && <em> · {inShort(known.model!, known)}</em>}</span><Icon name="check" /></button>
					</div>)}
					{!lines.length && <p>{t.foundNone}</p>}
				</div>
				{offer && efforts.length > 0 && <div className="hard"><span>{m.effort}</span><Select name={m.effort} of={["", ...efforts].map((x) => ({ id: x, says: inEffort(x) }))} now={held!.effort ?? ""} off={!!wanted} pick={(hard) => { const { effort: _, ...same } = held!; put({ ...same, ...(hard ? { effort: hard } : {}) }); }} /></div>}
				{later && <p className="later">{m.later}</p>}
			</> : <div className="none"><p>{m.noProvider}</p><button type="button" className="btn acc" onClick={() => { list.current!.hidePopover(); connects.dispatchEvent(new Event("connect")); }}>{m.connect}</button></div>)}
			{wrong && <p className="wrong" role="alert">{wrong}</p>}
		</div>
	</>;
}

/** Beside somebody: what it runs on. */
export const RunsOn = ({ whose, ...runs }: Runs & { readonly whose: string }): ReactNode => <Pick {...runs} name={m.titleOf(whose)} look="runs" icon="settings" />;
/** In a list of all of them: who has nothing of its own only says so. */
export const RunsIn = ({ whose, ...runs }: Runs & { readonly whose: string }): ReactNode => <Pick {...runs} name={m.titleOf(whose)} look="select" icon="choose" {...(runs.own === false ? { says: m.usual } : {})} />;
