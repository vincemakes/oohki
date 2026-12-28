// One out of a few: what holds, and under it the list to choose another from.
import { Fragment, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "./icons.tsx";

/** `more`: about it, in a word or two. `group`: what it stands under, with those beside it. */
export interface Choice { readonly id: string; readonly says: string; readonly more?: string | undefined; readonly group?: string }
/** What is typed belongs together for so long. */
const PAUSE = 700;

/** `none`: said while nothing holds. `face`: of a button that says what it does, and not what holds. */
export function Select({ name, of, now, none = "", face, off = false, pick }: { readonly name: string; readonly of: readonly Choice[]; readonly now: string | undefined; readonly none?: string; readonly face?: ReactNode; readonly off?: boolean; readonly pick: (id: string) => void }): ReactNode {
	const id = useId(), list = useRef<HTMLDivElement>(null), typed = useRef({ text: "", at: 0 }), [open, setOpen] = useState(false);
	const keys = (e: KeyboardEvent): void => {
		const all = [...list.current!.querySelectorAll<HTMLElement>("[role=option]")], at = all.indexOf(document.activeElement as HTMLElement), last = all.length - 1;
		const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: last } as Readonly<Record<string, number>>)[e.key];
		if (to !== undefined) { e.preventDefault(); all[Math.max(0, Math.min(to, last))]?.focus(); return; }
		if (e.key === "Tab") { list.current!.hidePopover(); return; }
		if (e.key.length !== 1 || e.key === " " || e.metaKey || e.ctrlKey || e.altKey) return;
		const t = typed.current; t.text = (e.timeStamp - t.at < PAUSE ? t.text : "") + e.key.toLowerCase(); t.at = e.timeStamp;
		all.find((x) => x.textContent!.toLowerCase().startsWith(t.text))?.focus();
	};
	return <>
		<button type="button" className={face ? "btn plus" : "select"} role="combobox" aria-haspopup="listbox" aria-controls={id} aria-expanded={open} aria-label={name} popoverTarget={id} disabled={off}
			onKeyDown={(e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !list.current!.matches(":popover-open")) { e.preventDefault(); e.currentTarget.click(); } }}>{face ?? <><span>{of.find((x) => x.id === now)?.says ?? none}</span><Icon name="choose" /></>}</button>
		<div id={id} ref={list} popover="auto" role="listbox" aria-label={name} className={face ? "options from" : "options"} onKeyDown={keys}
			onBeforeToggle={(e) => { if (e.newState === "open") setOpen(true); }}
			onToggle={(e) => { e.stopPropagation(); if (e.newState === "open") (list.current!.querySelector<HTMLElement>("[aria-selected=true]") ?? list.current!.querySelector<HTMLElement>("[role=option]"))?.focus(); else setOpen(false); }}>
			{open && of.map((x, i) => <Fragment key={x.id}>{x.group && x.group !== of[i - 1]?.group && <h5>{x.group}</h5>}<button type="button" role="option" tabIndex={-1} aria-selected={x.id === now} onPointerMove={(e) => e.currentTarget.focus()} onClick={() => { list.current!.hidePopover(); if (x.id !== now) pick(x.id); }}><span>{x.says}{x.more && <em> · {x.more}</em>}</span><Icon name="check" /></button></Fragment>)}
		</div>
	</>;
}
