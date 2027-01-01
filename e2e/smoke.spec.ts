import { DEFAULT_NEWS_POOL_SLUG } from "@truth-post/content";
import { expect, test } from "./fixtures.ts";

test("the front page renders seeded claims without a wallet and synthetic wallet fixture connects and disconnects", async ({
	page,
	deployment,
	seed,
	wallet,
	chain,
}) => {
	const pageErrors: Error[] = [];
	page.on("pageerror", (error) => {
		pageErrors.push(error);
	});

	expect(seed.deploymentId).toBe(deployment.deploymentId);
	await chain.waitForIndexers();

	const newsPoolId = seed.poolIds[DEFAULT_NEWS_POOL_SLUG];
	const frontPageClaimId = seed.claimIds.frontPage;

	await page.goto(`/newspapers/${newsPoolId}`);

	const walletRegion = page.getByRole("region", { name: "Wallet" });
	await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Front page", exact: true }),
	).toBeVisible();
	await expect(
		page.locator(
			`a[href="/newspapers/${newsPoolId}/claims/${frontPageClaimId}"]`,
		),
	).toBeVisible();
	await expect(walletRegion.getByRole("button")).toHaveText("Connect wallet");

	const author = await wallet.connectSynthetic("authorAlice");
	await expect(walletRegion.getByRole("button")).toHaveAttribute(
		"title",
		author.address,
	);
	await wallet.disconnect();
	await expect(walletRegion.getByRole("button")).toHaveText("Connect wallet");

	expect(pageErrors).toEqual([]);
});

test("a link from before newspapers got their name opens its page under the present address, with its query", async ({
	page,
	seed,
}) => {
	const newspaper = seed.poolIds[DEFAULT_NEWS_POOL_SLUG];
	await page.goto(
		`/pools/${newspaper}/awaiting-relevance?order=relevance_only`,
	);
	await expect(
		page.getByRole("heading", { name: "Waiting", exact: true }),
	).toBeVisible();
	await expect(page).toHaveURL(
		new RegExp(`/newspapers/${newspaper}/waiting\\?order=relevance_only$`),
	);
});
