// What a phone is told of a line. It is far away and has a small screen: of what was done it gets a few words, and all of a step
// only when that waits for a yes. The words are the page's own, so that they need not be written again for the app.
import type { PageRunning, PageStep, PageTurn, PhoneStep, PhoneTurn, PhoneWork } from "./api.ts";
import { doing, isAnswer, isTold, says, staysBefore, wants } from "../web/said.ts";

const step = (turn: PageTurn, s: PageStep): PhoneStep[] => {
	const before = s.before && (staysBefore(s) || isAnswer(turn, s)) ? { before: s.before } : {};
	if (s.card) return [{ ...s, words: wants(turn) }];
	return isTold(s) || "before" in before ? [{ id: s.id, tool: s.tool, state: s.state, words: isTold(s) ? says(s, { short: true }) : "", ...before, ...(s.ended ? { ended: s.ended } : {}), ...(s.back ? { back: s.back } : {}), ...(s.instead ? { instead: s.instead } : {}) }] : [];
};
export function forPhone(turn: PageTurn): PhoneTurn {
	const { steps, work, meanwhile, ...rest } = turn;
	const told = steps.map((s) => step(turn, s));
	// Where something was said in between is counted in steps, and here there are fewer of them.
	const between = meanwhile?.map((m) => ({ ...m, steps: told.slice(0, m.steps).flat().length }));
	return { ...rest, ...(between ? { meanwhile: between } : {}), steps: told.flat(), ...(work ? { work: { by: work.by, title: work.title, state: work.state } } : {}), ...(turn.state === "working" ? { doing: doing(turn) } : {}) };
}
export const workForPhone = ({ id, title, by, state, asks }: PageRunning): PhoneWork => ({ id, title, by, state, asks });
