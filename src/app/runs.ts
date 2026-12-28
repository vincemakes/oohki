// What a Bot runs on, when the person says it in words instead of choosing it.
import type { Words } from "../bot/index.ts";
import type { PageModel, PageOffer } from "./api.ts";

/** One of a service that is connected. */
export interface There { readonly runs: PageModel; readonly offer: PageOffer }
/** So many are named when what was asked for is not there: some services have hundreds. */
const NAMED = 30;

const bare = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const nameOf = ({ id, name }: PageOffer): string => name ?? id;
const isUsual = ({ id }: PageOffer): boolean => id === "default";

/** `now`: what it runs on so far. A text: why it cannot be, for the chief. */
export function meant({ model, effort }: Words, now: PageModel | undefined, there: readonly There[]): PageModel | string {
	const called = bare(model ?? ""), fits = there.filter(({ runs, offer }) => model === undefined ? runs.source === now?.source && runs.model === now.model : [offer.id, nameOf(offer), `claude ${nameOf(offer)}`].some((n) => bare(n) === called));
	// By its own name rather than as the one that the plan comes with: that is another one some day.
	const found = fits.find(({ offer }) => !isUsual(offer)) ?? fits[0];
	if (!found) {
		if (model === undefined) return "There is no model for it yet.";
		const all = [...new Set(there.map(({ offer }) => nameOf(offer)))], said = model.split(/\s+/).map(bare).filter(Boolean), like = all.filter((n) => said.some((w) => bare(n).includes(w))), some = all.length > NAMED ? (like.length ? like : all).slice(0, NAMED) : all;
		return `There is no model "${model}" here. There ${some.length < all.length ? "are, among others" : "are"}: ${some.join(", ") || "none"}. Tell the person so. Another service they connect themselves, in the settings under Models.`;
	}
	const { efforts = [] } = found.offer, { effort: _, ...runs } = found.runs;
	if (effort !== undefined && !efforts.includes(effort)) return efforts.length ? `${nameOf(found.offer)} does not know the effort "${effort}". It knows: ${efforts.join(", ")}.` : `How hard ${nameOf(found.offer)} thinks cannot be chosen.`;
	const hard = effort ?? (now?.source === runs.source && now.effort !== undefined && efforts.includes(now.effort) ? now.effort : undefined);
	return { ...runs, ...(hard === undefined ? {} : { effort: hard }) };
}
