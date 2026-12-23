// Whether the Mac opens Oohki when the person logs in.

/** `asks`: they have it switched off in the Mac's own settings, and only there can it be allowed again. */
export type AtLogin = "on" | "off" | "asks";

/** There in Oohki's own window only. In a browser nobody can do this. */
export const atLogin = (globalThis as { atLogin?: { get(): Promise<AtLogin>; set(yes: boolean): Promise<AtLogin> } }).atLogin;
