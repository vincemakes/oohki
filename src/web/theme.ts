// Light or dark: as the computer is, until the person says otherwise.
import { useState } from "react";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
const KEPT = "oohki-theme", root = document.documentElement;
const kept = (): Theme => { const said = localStorage.getItem(KEPT); return said === "light" || said === "dark" ? said : "system"; };

function show(theme: Theme): void {
	if (theme === "system") delete root.dataset["theme"]; else root.dataset["theme"] = theme;
}
show(kept());

export function useTheme(): readonly [Theme, (theme: Theme) => void] {
	const [theme, setTheme] = useState(kept);
	return [theme, (to) => { if (to === "system") localStorage.removeItem(KEPT); else localStorage.setItem(KEPT, to); show(to); setTheme(to); }];
}
