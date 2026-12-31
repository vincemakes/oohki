// Services that a person can connect by name. Every address is from the maker's own documentation (31 Dec 2026), and each lets a
// program in that it does not know yet. Whose maker wants to know the program first is under `CLOSED`. The page has this list
// and nobody else: no Bot is told of it, so it costs no request anything.

/** `also`: what else people call it, or a part of it. `key`: it takes one instead of a sign-in; which, and where to get it. */
export interface KnownService { readonly name: string; readonly address: string; readonly also?: readonly string[]; readonly key?: { readonly says: string; readonly at: string } }

export const KNOWN: readonly KnownService[] = [
	{ name: "Airtable", address: "https://mcp.airtable.com/mcp" },
	{ name: "Atlassian", address: "https://mcp.atlassian.com/v2/mcp", also: ["Jira", "Confluence"] },
	{ name: "Cloudflare", address: "https://mcp.cloudflare.com/mcp" },
	{ name: "GitHub", address: "https://api.githubcopilot.com/mcp/", key: { says: "A personal access token. When you make it, you choose what it may read and change.", at: "https://github.com/settings/personal-access-tokens/new" } },
	{ name: "Linear", address: "https://mcp.linear.app/mcp" },
	{ name: "Notion", address: "https://mcp.notion.com/mcp" },
	{ name: "Resend", address: "https://mcp.resend.com/mcp" },
	{ name: "Sentry", address: "https://mcp.sentry.dev/mcp" },
	{ name: "Stripe", address: "https://mcp.stripe.com" },
	{ name: "Supabase", address: "https://mcp.supabase.com/mcp" },
	{ name: "vidIQ", address: "https://mcp.vidiq.com/mcp" },
];
/** These let in only programs that are registered with them. */
const CLOSED: readonly string[] = ["Asana", "Canva", "Figma", "Gmail", "Google Calendar", "Google Drive", "HubSpot", "Slack", "Vercel"];
/** Also found by the maker's name. */
const MAKER: Readonly<Record<string, string>> = { Gmail: "Google" };

const begins = (typed: string, ...names: readonly string[]): boolean => names.some((n) => { const name = n.toLowerCase(); return name.startsWith(typed) || name.split(" ").some((w) => w.startsWith(typed)); });

/** What the person may mean. `closed`: only from the third letter on, since what is typed until then may still become anything. */
export function lookUp(typed: string): { readonly found: readonly KnownService[]; readonly closed: readonly string[] } {
	const words = typed.trim().toLowerCase();
	return { found: words ? KNOWN.filter((s) => begins(words, s.name, ...(s.also ?? []))) : [], closed: words.length > 2 ? CLOSED.filter((n) => begins(words, n, MAKER[n] ?? n)) : [] };
}
