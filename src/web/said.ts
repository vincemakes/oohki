// A line in few words: for a row of the list, and for whoever is not looking.
import type { PageTurn } from "../app/api.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

/** The words of a text with marks, without the marks. */
export const bare = (text: string): string => plain(text.slice(0, 400).replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*(#+|[-*>]|\d+\.)\s+/gm, "").replace(/[*_`]{1,3}/g, "").replace(/\s+/g, " ").trim());

/** What its card asks for. */
export const wants = (turn: PageTurn): string => {
	const card = turn.steps.find((s) => s.card), place = plain(card?.site ?? card?.folder ?? card?.place ?? "");
	return card ? (t.wants[card.folder ? "open_folder" : card.tool] ?? t.wantsElse)(place) : "";
};
