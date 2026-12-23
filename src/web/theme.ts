// Light or dark: as the computer is, until the person says otherwise.
const KEPT = "oohki-theme", system = matchMedia("(prefers-color-scheme:dark)"), root = document.documentElement;
const said = localStorage.getItem(KEPT);
if (said === "light" || said === "dark") root.dataset["theme"] = said;

export function flip(): void {
	const dark = (root.dataset["theme"] ?? (system.matches ? "dark" : "light")) === "dark", to = dark ? "light" : "dark";
	// Back to what the computer has: from here on it is followed again.
	if ((to === "dark") === system.matches) { delete root.dataset["theme"]; localStorage.removeItem(KEPT); } else { root.dataset["theme"] = to; localStorage.setItem(KEPT, to); }
}
