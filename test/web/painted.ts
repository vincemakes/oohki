import type { Page } from "playwright-core";

/** Until the first picture is on the screen, the browser throws keys away. A person cannot type before that; a test can. */
export async function painted(page: Page): Promise<void> {
	await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0);
}
