import type { Page } from "@playwright/test";
import { DEFAULT_NEWS_POOL_SLUG, GATEWAY_ROUTES } from "@truth-post/content";
import type { SeedManifest } from "@truth-post/stack/seed";
import { RUNTIME_CONFIG_ROUTE } from "@truth-post/stack/services";
import { expect, test } from "./fixtures.ts";

const RAW_CONFIDENCE = /[\d.,]+\s*(ETH|wei)·blocks/;

const newsPool = (seed: SeedManifest) => seed.poolIds[DEFAULT_NEWS_POOL_SLUG];
const poolPath = (seed: SeedManifest) => `/pools/${newsPool(seed)}`;
const claimPath = (seed: SeedManifest, story: keyof SeedManifest["claimIds"]) =>
	`${poolPath(seed)}/claims/${seed.claimIds[story]}`;
const region = (page: Page, name: string) =>
	page.getByRole("main").getByRole("region", { name });
const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });

const MINIMUM_BOND = "0.1";
const BELOW_MINIMUM_BOND = "0.0999";

test("without a wallet forms ask to connect and pages stay readable; with one, any reader is offered posting, challenging and staking", async ({
	page,
	seed,
	wallet,
}) => {
	const forms = [
		{
			path: `/author?poolId=${newsPool(seed)}`,
			ask: "Connect wallet to post claim",
			act: "Post claim",
		},
		{
			path: claimPath(seed, "routine"),
			ask: "Connect wallet to file challenge",
			act: "File challenge",
		},
		{
			path: `/curate?poolId=${newsPool(seed)}`,
			ask: "Connect wallet to see assignments and manage stake",
			act: "Deposit stake",
		},
	];
	for (const { path, ask, act } of forms) {
		await page.goto(path);
		expect(await page.evaluate(() => "ethereum" in window)).toBe(false);
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		await expect(button(page, ask)).toBeVisible();
		await expect(button(page, act)).toHaveCount(0);
	}
	await wallet.connectSynthetic("participantNora");
	await expect(button(page, "Deposit stake")).toBeEnabled();
	for (const { path, act } of forms) {
		await page.goto(path);
		await wallet.connectSynthetic("participantNora");
		await expect(button(page, act)).toBeEnabled();
	}
});

test("a claim shows its raw confidence always and its percentile only while in the main feed", async ({
	page,
	seed,
}) => {
	const onlyInFeed = "Shown only while the claim is in the main feed";
	await page.goto(claimPath(seed, "routine"));
	await expect(region(page, "Scores")).toContainText(RAW_CONFIDENCE);
	const percentileValue = /Percentile in this pool\s*[\d.]+/;
	await expect(region(page, "Scores")).toContainText(percentileValue);
	for (const story of ["debunked", "underDispute", "noAssessment"] as const) {
		await page.goto(claimPath(seed, story));
		await expect(region(page, "Scores")).toContainText(RAW_CONFIDENCE);
		await expect(region(page, "Scores")).toContainText(onlyInFeed);
		await expect(region(page, "Scores")).not.toContainText(percentileValue);
	}
	await expect(region(page, "Scores")).toContainText(
		"It measures exposure to challenge, not accuracy.",
	);
});

test("the main feed names the order it uses before and after the reader changes it", async ({
	page,
	seed,
}) => {
	await page.goto(poolPath(seed));
	const main = page.getByRole("main");
	await expect(
		page.getByRole("radio", { name: "Relevance weighted by confidence" }),
	).toBeChecked();
	await expect(main).toContainText(
		"ordered by relevance weighted by confidence",
	);
	await page.getByRole("radio", { name: "Relevance only" }).check();
	await expect(main).toContainText("ordered by relevance only");
	await page.getByRole("link", { name: "Under Dispute" }).click();
	await expect(
		page.getByRole("heading", { name: "Under Dispute" }),
	).toBeVisible();
});

test("choosing the feed's order with the keyboard leaves the focus on the choice", async ({
	page,
	seed,
}) => {
	await page.goto(poolPath(seed));
	await page.getByRole("radio", { checked: true }).focus();
	await page.keyboard.press("ArrowRight");
	await expect(page.getByRole("main")).toContainText(
		"ordered by relevance only",
	);
	await expect(
		page.getByRole("radio", { name: "Relevance only" }),
	).toBeFocused();
});

test("a disputed claim's page shows the court dispute and the phase it is in", async ({
	page,
	seed,
}) => {
	await page.goto(claimPath(seed, "underDispute"));
	const challenges = region(page, "Challenges");
	await expect(challenges).toContainText("Before the court");
	const phases = challenges.getByRole("list", { name: /^Dispute \d+ phases$/ });
	await expect(phases.getByRole("listitem")).toHaveText([
		/Dispute opened/,
		/Evidence/,
		/Juror commit/,
		/Juror reveal/,
		/Court appeal window/,
		/Ruling executable/,
		/Ruling final/,
	]);
	await expect(
		phases.getByRole("listitem").filter({ hasText: "In progress" }),
	).toHaveText([/^Evidence/]);
	await expect(challenges).toContainText(
		"Simulated by the development mock arbitrator",
	);
	const heldEvidence = challenges
		.getByRole("listitem")
		.filter({ hasText: /^Evidence item \d+/ });
	await expect(
		heldEvidence.filter({
			hasText: "added by the author before the challenge",
		}),
	).toHaveCount(2);
});

test("the pool dashboard reports budget, indexers, gateways and block freshness, and names a failed gateway", async ({
	page,
	seed,
	faults,
}) => {
	await page.goto(`${poolPath(seed)}/health`);
	const budget = region(page, "Service budget and curators");
	await expect(budget).toContainText("Unencumbered");
	await expect(budget).toContainText(
		/Indexer block freshness\s*Block [\d,]+ of/,
	);
	const service = (name: string) =>
		page.getByRole("row").filter({ hasText: name });
	for (const indexer of ["Indexer 1 (", "Indexer 2 ("]) {
		await expect(service(indexer)).toContainText(
			/Answering\s*Block [\d,]+ of [\d,]+/,
		);
	}
	for (const gateway of ["Gateway 1 (", "Gateway 2 ("]) {
		await expect(service(gateway)).toContainText(/Answering\s*\d+ ms/);
	}
	await faults.setGateway("primary", { failRequests: true });
	await button(page, "Check again").click();
	await expect(service("Gateway 1 (")).toContainText("Unreachable");
	await expect(service("Gateway 2 (")).toContainText("Answering");
});

test("a deprecated deployment is labeled and keeps its records readable", async ({
	page,
	deployment,
	seed,
}) => {
	await page.route(`**${RUNTIME_CONFIG_ROUTE}`, async (route) => {
		const response = await route.fetch();
		await route.fulfill({
			response,
			json: { ...(await response.json()), deprecated: true },
		});
	});
	await page.goto(claimPath(seed, "debunked"));
	await expect(
		page.getByRole("region", { name: "Deprecated deployment" }),
	).toContainText("new activity should use its successor");
	await expect(region(page, "Challenges")).toBeVisible();
	const footer = page.getByRole("contentinfo");
	await expect(footer).toContainText(deployment.label ?? "Unnamed deployment");
	await expect(footer).toContainText(deployment.deploymentId);
	await expect(footer).toContainText("illustrative, not validated economics");
});

test("the directory lists every pool and points from a deprecated one to its successor", async ({
	page,
	seed,
}) => {
	await page.goto("/");
	const pools = page.getByRole("main").getByRole("article");
	await expect(pools).toHaveCount(Object.keys(seed.poolIds).length);
	const deprecated = pools.filter({ hasText: "Deprecated" });
	await expect(deprecated).toHaveCount(1);
	await deprecated
		.getByRole("link", { name: `pool ${newsPool(seed)}` })
		.click();
	await expect(page).toHaveURL(new RegExp(`${poolPath(seed)}$`));
});

test("rules and pool forms say the economics are unvalidated, suggest seeding the budget and show warnings that do not block posting", async ({
	page,
	seed,
	wallet,
}) => {
	await page.goto(`${poolPath(seed)}/policies`);
	await expect(
		page.getByRole("region", { name: "Not validated economics" }),
	).toBeVisible();
	await page.goto("/pools/new");
	await expect(
		page.getByRole("region", { name: "Illustrative reference defaults" }),
	).toContainText("not validated values");
	await expect(page.getByRole("form", { name: "Create pool" })).toContainText(
		"optionally seed the pool",
	);

	await page.goto(`/author?poolId=${newsPool(seed)}`);
	await wallet.connectSynthetic("participantNora");
	const form = page.getByRole("form", { name: "Post claim" });
	const answers = {
		Headline: "Harborline ferry service may be the best",
		Summary: "An opinion that a careful template would question.",
		"Article body": "The ferry is probably the best in the region.",
		Timeframe: "2026",
		"Proposition 1": "The ferry is probably the best.",
		"Evidence title": "Note",
		"Evidence text": "A synthetic note.",
		"Author bond (ETH)": BELOW_MINIMUM_BOND,
	};
	for (const [label, answer] of Object.entries(answers)) {
		await form.getByLabel(label, { exact: true }).fill(answer);
	}
	const sourceClass = form.getByLabel("Source class", { exact: true });
	await expect(sourceClass).toHaveValue("");
	await expect(sourceClass).not.toContainText("own statement");
	await sourceClass.selectOption("press release");
	await button(page, "Post claim").click();
	await expect(
		page.getByRole("alert").filter({ hasText: /bond of at least 0\.1 ETH/ }),
	).toBeVisible();
	const secondProposition = "It is late.";
	await button(page, "Add another proposition").click();
	await button(page, "Add another piece of evidence").click();
	await form
		.getByLabel("Proposition 2", { exact: true })
		.fill(secondProposition);
	await page.reload();
	await expect(form.getByLabel("Headline", { exact: true })).toHaveValue(
		answers.Headline,
	);
	await expect(form.getByLabel("Proposition 2", { exact: true })).toHaveValue(
		secondProposition,
	);
	await expect(sourceClass).toHaveValue("press-release");
	const secondClass = form.getByLabel("Source class 2", { exact: true });
	await expect(secondClass).toHaveValue("");
	await button(page, "Start over").click();
	await expect(secondClass).toHaveCount(0);
	await expect(form.getByLabel("Headline", { exact: true })).toHaveValue("");
	for (const [label, answer] of Object.entries(answers))
		await form.getByLabel(label, { exact: true }).fill(answer);
	await sourceClass.selectOption("press release");
	await form
		.getByLabel("Author bond (ETH)", { exact: true })
		.fill(MINIMUM_BOND);
	await button(page, "Post claim").click();
	await expect(
		page.getByRole("alert").filter({ hasText: /accepted source/ }),
	).toContainText("does not check that the record is genuine");
	await sourceClass.selectOption("municipal register");
	await button(page, "Post claim").click();
	await expect(
		page.getByRole("alert").filter({ hasText: /accepted source/ }),
	).toContainText("contains the passage quoted from it");
	const passage = form.getByLabel("Quoted passage", { exact: true });
	await passage.fill("An invented note.");
	await button(page, "Post claim").click();
	await expect(
		page.getByRole("alert").filter({ hasText: /is not in its text/ }),
	).toContainText("Copy it word for word");
	await passage.fill("synthetic note");
	await button(page, "Post claim").click();
	const review = page.getByRole("dialog");
	await expect(review).toContainText("Warnings, not editorial approval");
	await expect(review).toContainText("falsifiability criteria");
	await button(page, "Back").click();
	await page.reload();
	await expect(form.getByLabel("Headline", { exact: true })).toHaveValue(
		answers.Headline,
	);
	await button(page, "Post claim").click();
	await button(page, "Confirm transaction").click();
	await expect(review).toContainText("Transaction confirmed");
	await button(page, "Done").click();
	await expect(form.getByLabel("Headline", { exact: true })).toHaveValue("");
	await page.reload();
	await expect(form.getByLabel("Headline", { exact: true })).toHaveValue("");
});

test("evidence can still be classed in free text while no gateway serves the pool's policy", async ({
	page,
	seed,
}) => {
	await page.route(`**${GATEWAY_ROUTES.ipfsPrefix}**`, (route) =>
		route.abort(),
	);
	await page.goto(claimPath(seed, "routine"));
	const form = page.getByRole("form", { name: "File challenge" });
	await expect(
		form.getByRole("textbox", { name: "Source class" }),
	).toBeVisible();
	await expect(form).toContainText("Evidence policy not verified");
});
