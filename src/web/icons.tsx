// Small line drawings, all on a field of 24.
import type { ReactNode } from "react";

const LINES = {
	column: "M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM9 4v16",
	panel: "M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM15 4v16",
	plus: "M12 5v14M5 12h14",
	close: "M6 6l12 12M18 6 6 18",
	settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
	gear: "M9.98 4.72A2.35 2.35 0 0 1 14.02 4.72A2.7 2.7 0 0 0 17.29 6.61A2.35 2.35 0 0 1 19.31 10.11A2.7 2.7 0 0 0 19.31 13.89A2.35 2.35 0 0 1 17.29 17.39A2.7 2.7 0 0 0 14.02 19.28A2.35 2.35 0 0 1 9.98 19.28A2.7 2.7 0 0 0 6.71 17.39A2.35 2.35 0 0 1 4.69 13.89A2.7 2.7 0 0 0 4.69 10.11A2.35 2.35 0 0 1 6.71 6.61A2.7 2.7 0 0 0 9.98 4.72zM12 9.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4z",
	left: "M19.5 12h-15M10.500 6l-6 6 6 6",
	choose: "M8 9.500l4-4 4 4M8 14.500l4 4 4-4",
	gauge: "M5.600 18.400a9 9 0 1 1 12.800 0M12 13l3.600-4.200",
	activity: "M3.500 12.500h3.800L10 5l4 14 2.700-6.500h3.800",
	list: "M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5",
	shield: "M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6zM9 12l2 2 4-4",
	clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.3l2.8 1.7",
	play: "M8.5 6v12l9.5-6z",
	copy: "M10.5 8.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM5.5 15.4a2 2 0 0 1-1-1.700V6.500a2 2 0 0 1 2-2h7.200a2 2 0 0 1 1.700 1",
	check: "M5.5 12.5l4.3 4.3 8.7-9.600",
	hand: "M12 7.5v5.5M12 16.5v.1M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z",
	wrong: "M7.5 7.5l9 9M16.5 7.5l-9 9",
	stopped: "M7.5 7.5h9v9h-9z",
	down: "M12 5v14M5.5 12.5 12 19l6.5-6.5",
	send: "M12 19V5M5.5 11.5 12 5l6.5 6.5",
	folder: "M3.5 7v11h17V8.5h-8L10.5 6h-7z",
	web: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c-5 5.5-5 11.5 0 17M12 3.5c5 5.5 5 11.5 0 17",
	file: "M6.5 3.5h7.5l4 4v13H6.5zM13.5 3.8V8H18",
	change: "M4.5 19.5l1-4L16 5l3 3L8.5 18.5zM13.5 7.5l3 3",
	run: "M5 7l5 5-5 5M12.5 17.5H19",
	give: "M4 12h11M11 7.5l4.5 4.5-4.5 4.5M19.5 5v14",
	keep: "M7 4h10v16l-5-4-5 4z",
	back: "M11 5.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM15 15l5 5",
	model: "M7 7h10v10H7zM10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5",
	more: "M9 6l6 6-6 6",
	dots: "M6 12h.01M12 12h.01M18 12h.01",
	bin: "M4.5 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10.200 10.500v5.500M13.800 10.500v5.500",
	plug: "M9 3.5V8M15 3.5V8M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v3.5",
	aim: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
} as const;
export type IconName = keyof typeof LINES;

export const Icon = ({ name }: { readonly name: IconName }): ReactNode => <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "send" ? 2.6 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={LINES[name]} /></svg>;
