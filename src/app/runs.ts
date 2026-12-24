// What a Bot runs on, when the person says it in words instead of choosing it.
import type { Words } from "../bot/index.ts";
import type { PageModel, PageOffer } from "./api.ts";

/** One that can be had without asking its service first. */
export interface There<M extends PageModel = PageModel> { readonly runs: M; readonly offer: PageOffer }

const bare = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const nameOf = ({ id, name }: PageOffer): string => name ?? id;
const isUsual = ({ id }: PageOffer): boolean => id === "default";

/** `now`: what it runs on so far. A text: why it cannot be, for the chief. */
export function meant<M extends PageModel>({ model, effort }: Words, now: M | undefined, there: readonly There<M>[]): M | string {
	const called = bare(model ?? ""), fits = there.filter(({ runs, offer }) => model === undefined ? runs.source === now?.source && runs.model === now.model : [offer.id, nameOf(offer), `claude ${nameOf(offer)}`].some((n) => bare(n) === called));
	// By its own name rather than as the one that the plan comes with: that is another one some day.
	const found = fits.find(({ offer }) => !isUsual(offer)) ?? fits[0];
	if (!found) return model === undefined ? "There is no model for it yet." : `There is no model "${model}" here. There are: ${[...new Set(there.map(({ offer }) => nameOf(offer)))].join(", ") || "none"}. Tell the person so. One of another service they choose themselves, with the button beside the Bot.`;
	const { efforts = [] } = found.offer, { effort: _, ...runs } = found.runs;
	if (effort !== undefined && !efforts.includes(effort)) return efforts.length ? `${nameOf(found.offer)} does not know the effort "${effort}". It knows: ${efforts.join(", ")}.` : `How hard ${nameOf(found.offer)} thinks cannot be chosen.`;
	const hard = effort ?? (now?.source === runs.source && now.effort !== undefined && efforts.includes(now.effort) ? now.effort : undefined);
	return { ...runs, ...(hard === undefined ? {} : { effort: hard }) } as M;
}
