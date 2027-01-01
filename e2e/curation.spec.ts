import type { Page } from "@playwright/test";
import { DEFAULT_NEWS_POOL_SLUG } from "@truth-post/content";
import * as sdk from "@truth-post/sdk";
import {
	appealChainsAbi,
	cancelReasonCode,
	contracts,
	roundStatusCode,
	seatOutcomeCode,
} from "@truth-post/sdk/abis";
import { getSyntheticAccount } from "@truth-post/stack/config";
import { setIndexerFaults } from "@truth-post/stack/faults";
import type { SeedManifest } from "@truth-post/stack/seed";
import { RUNTIME_CONFIG_ROUTE } from "@truth-post/stack/services";
import {
	type Address,
	createPublicClient,
	createTestClient,
	createWalletClient,
	encodeAbiParameters,
	encodeFunctionData,
	encodeFunctionResult,
	formatEther,
	type Hex,
	http,
	keccak256,
	parseEther,
	stringToHex,
	zeroAddress,
} from "viem";
import { foundry } from "viem/chains";
import {
	expect,
	type IsolatedStackHandle,
	startIsolatedStack,
	test,
} from "./fixtures.ts";

const OPEN_ALL_DUE = 32n;
const NEXT_BLOCK_SECONDS = 1;
const CONNECT_WALLET = "Connect wallet";
const SWITCH_ACCOUNT = "Switch account";
const PROPOSE_SCORE = "Propose score";
const CANCEL_QUEUED = "Cancel queued challenge";
const TOP_UP_FEE = "Top up court fee";
const SCORE = {
	committed: "0.600",
	forged: "0.100",
	leaked: "0.420",
	upheld: "0.25",
	contested: "0.85",
} as const;
const thousandths = (score: string) =>
	Math.round(Number(score) * sdk.REPORT_GRID);
const hundredths = (score: string) =>
	Math.round(Number(score) * sdk.PROPOSAL_GRID);

const DECIMALS = {
	abi: contracts.utilityToken,
	functionName: "decimals",
} as const;
const ASK_DECIMALS = encodeFunctionData(DECIMALS);
const SIX_DECIMALS = encodeFunctionResult({ ...DECIMALS, result: 6 });

const STACK_BOOT_MS = 300_000;
const JOURNEY_MS = 180_000;
const SERVICE_READY_MS = 90_000;
const JUROR_CHECK_TIMEOUT_MS = 70_000;

let stack: IsolatedStackHandle;
let seed: SeedManifest;

test.describe.configure({ mode: "serial", timeout: JOURNEY_MS });
test.beforeAll(async () => {
	test.setTimeout(STACK_BOOT_MS);
	stack = await startIsolatedStack({ readyTimeoutMs: SERVICE_READY_MS });
	if (!stack.seed) throw new Error("The isolated stack was not seeded.");
	seed = stack.seed;
});
test.afterAll(async () => {
	await stack?.stop();
});

function protocol() {
	const transport = http(stack.urls.rpc);
	const publicClient = createPublicClient({ chain: foundry, transport });
	const { deployment } = stack;
	const read = sdk.createContractReads({ publicClient, deployment });
	async function send(call: sdk.PreparedCall, from: Address) {
		const walletClient = createWalletClient({
			account: from,
			chain: foundry,
			transport,
		});
		const tx = await sdk.submitPreparedCall({
			publicClient,
			walletClient,
			call,
		});
		const receipt = await tx.waitForReceipt();
		expect(receipt.status, tx.hash).toBe("success");
		return receipt;
	}
	async function travelTo(deadline: bigint) {
		const { timestamp } = await publicClient.getBlock();
		if (deadline > timestamp)
			await stack.chain.advanceTime(Number(deadline - timestamp), {
				waitForIndexers: true,
			});
	}
	return { deployment, publicClient, read, send, travelTo };
}

const salted = (roundId: bigint, curator: Address) =>
	keccak256(stringToHex(`curation/${roundId}/${curator}`));

async function commitDirectly(
	roundId: bigint,
	curator: Address,
	score: string,
) {
	const { deployment, send } = protocol();
	const opening = {
		salt: salted(roundId, curator),
		reportThousandths: thousandths(score),
	};
	const commitment = sdk.computeCommitmentHash({
		chainId: deployment.chainId,
		engine: deployment.addresses.relevanceEngine,
		curator,
		roundId,
		...opening,
	});
	await send(sdk.prepareCommit({ deployment, roundId, commitment }), curator);
	return opening;
}

type Opening = Awaited<ReturnType<typeof commitDirectly>>;

async function rule(roundId: bigint, score: string, caller: Address) {
	const { deployment, read, send, travelTo } = protocol();
	const drafted = await read.draftedCurators(roundId);
	const openings = new Map<Address, Opening>();
	for (const curator of drafted)
		openings.set(curator, await commitDirectly(roundId, curator, score));
	await travelTo((await read.round(roundId)).timetable.commitDeadline);
	for (const [curator, opening] of openings)
		await send(sdk.prepareReveal({ deployment, roundId, ...opening }), curator);
	await travelTo((await read.round(roundId)).timetable.proofCutoff);
	await send(sdk.prepareComplete({ deployment, roundId }), caller);
}

function roundPath(poolId: bigint, claimId: bigint, roundId: bigint) {
	return `/newspapers/${poolId}/claims/${claimId}/rounds/${roundId}`;
}

function twoOrMore(curators: readonly Address[]) {
	const [first, second, ...rest] = curators;
	if (!first || !second)
		throw new Error("The jury drew fewer than two curators.");
	return [first, second, ...rest] as const;
}

async function freshRound() {
	const { deployment, read, send } = protocol();
	const template = BigInt(seed.claimIds.noAssessment);
	const [{ poolId, author, authorBondWei, currentRevision }] =
		await read.claim(template);
	const { content } = await read.revision(template, currentRevision);
	const params = (await read.pool(poolId)).config.relevance;
	await send(
		sdk.prepareTopUp({
			deployment,
			poolId,
			value: sdk.deriveRoundRewardFloorWei(
				params.roundTargetSize,
				params.ethFeePerSeatWei,
			),
		}),
		author,
	);
	const receipt = await send(
		sdk.prepareCreateClaim({
			deployment,
			poolId,
			content,
			value: authorBondWei,
		}),
		author,
	);
	const claimId = sdk.publishedClaimId(deployment, receipt);
	if (claimId === undefined) throw new Error("The claim was not published.");
	await send(
		sdk.prepareProcessDue({ deployment, poolId, maxItems: OPEN_ALL_DUE }),
		author,
	);
	const roundId = await read.activeOrdinaryRound(poolId, claimId);
	expect(roundId).toBeGreaterThan(0n);
	await stack.chain.advanceTime(NEXT_BLOCK_SECONDS);
	await send(sdk.prepareDraft({ deployment, roundId }), author);
	await stack.chain.waitForIndexers();
	return {
		roundId,
		poolId,
		author,
		drafted: twoOrMore(await read.draftedCurators(roundId)),
		path: roundPath(poolId, claimId, roundId),
		timetable: async () => (await read.round(roundId)).timetable,
	};
}

async function transact(
	page: Page,
	label: string,
	scope = page.locator("main"),
) {
	const form = scope.getByRole("form", { name: label });
	await form.getByRole("button", { name: label, exact: true }).click();
	const dialog = page.getByRole("dialog", { name: label });
	const confirm = dialog.getByRole("button", { name: "Confirm transaction" });
	const refusal = form.getByRole("alert").or(dialog.getByRole("alert"));
	await expect(confirm.or(refusal)).toBeVisible();
	if (await refusal.isVisible())
		throw new Error(`${label} was refused: ${await refusal.innerText()}`);
	await confirm.click();
	await expect(dialog.getByText("Transaction confirmed")).toBeVisible();
	await dialog.getByRole("button", { name: "Done" }).click();
	await stack.chain.waitForIndexers();
	await refresh(page);
}

async function refresh(page: Page) {
	const account = await page
		.getByRole("button", { name: SWITCH_ACCOUNT, exact: true })
		.getAttribute("title");
	await page.reload();
	if (account) await switchTo(page, account as Address);
}

async function visitAs(page: Page, path: string, account: Address) {
	await page.goto(`${stack.baseURL}${path}`);
	await switchTo(page, account);
}

async function switchTo(page: Page, account: Address) {
	const connect = page.getByRole("button", {
		name: CONNECT_WALLET,
		exact: true,
	});
	const switcher = page.getByRole("button", {
		name: SWITCH_ACCOUNT,
		exact: true,
	});
	await expect(connect.or(switcher)).toBeVisible();
	await stack.wallet(page).connectSynthetic(account);
}

test("appeal backers fund a contest, and the upheld position's backer collects the settled payout", async ({
	page,
}) => {
	const { deployment, read, send, travelTo } = protocol();
	const levelId = BigInt(seed.levelIds.admission);
	const level = await read.level(levelId);
	const target = formatEther(level.positionTargetWei);
	const claimId = BigInt(seed.claimIds.admission);
	const [{ poolId }] = await read.claim(claimId);
	const originPath = roundPath(
		poolId,
		claimId,
		BigInt(seed.roundIds.admission),
	);
	const kofi = getSyntheticAccount("backerKofi").address;
	const lina = getSyntheticAccount("backerLina").address;

	const position = (score: string) =>
		page
			.getByRole("list", { name: /^Proposed scores at level / })
			.getByRole("listitem")
			.filter({ hasText: `Proposed score ${score}` });

	await visitAs(page, originPath, kofi);
	const proposal = page.getByRole("form", { name: PROPOSE_SCORE });
	await proposal.getByLabel("Proposed score").fill(SCORE.upheld);
	const firstContribution = proposal.getByLabel("Contribution (ETH)");
	await firstContribution.fill(formatEther(level.minFirstContributionWei - 1n));
	await expect(transact(page, PROPOSE_SCORE)).rejects.toThrow(
		`at least ${formatEther(level.minFirstContributionWei)} ETH`,
	);
	await firstContribution.fill(target);
	await transact(page, PROPOSE_SCORE);
	await switchTo(page, lina);
	const contested = position(SCORE.contested);
	await contested.getByLabel("Contribution (ETH)").fill(target);
	await transact(page, "Contribute", contested);

	await travelTo(level.admissionClosesAt);
	await send(
		sdk.prepareTopUp({
			deployment,
			poolId,
			value: level.feeCeilingWei,
		}),
		kofi,
	);
	await refresh(page);
	await transact(page, "Schedule appeal jury");
	const appealRoundId = await read.currentAttempt(
		(await read.level(levelId)).juryId,
	);
	await stack.chain.advanceTime(NEXT_BLOCK_SECONDS);
	await send(sdk.prepareDraft({ deployment, roundId: appealRoundId }), kofi);
	await rule(appealRoundId, SCORE.upheld, kofi);
	const next = await read.level(await read.levelReferencing(appealRoundId));
	await travelTo(next.admissionClosesAt);

	await refresh(page);
	const [accepted] = await protocol().publicClient.getContractEvents({
		address: deployment.addresses.appealChains,
		abi: appealChainsAbi,
		eventName: "ContributionAccepted",
		args: {
			backer: kofi,
			positionId: await read.positionOf(levelId, hundredths(SCORE.upheld)),
		},
		fromBlock: BigInt(deployment.deploymentBlock),
	});
	const contribution = accepted?.args.contributionId;
	if (contribution === undefined)
		throw new Error("The upheld position has no contribution from Kofi.");
	const owed = await read.contributionEntitlement(contribution);
	expect(owed.kind).toBe("Payout");
	await switchTo(page, kofi);
	await transact(page, "Collect payout", position(SCORE.upheld));
	expect((await read.contributionEntitlement(contribution)).collected).toBe(
		true,
	);
	expect((await read.level(levelId)).settled).toBe(true);
});

test("a drafted curator commits a score and reveals it after the commit window", async ({
	page,
}) => {
	const round = await freshRound();
	const [curator] = round.drafted;
	const due = page.getByRole("banner").locator("..").getByRole("status");
	const ownVote = due.getByRole("listitem").filter({
		has: page.locator(`a[href="${round.path}"]`),
	});
	await visitAs(page, "/", curator);
	await expect(ownVote).toContainText("commit your vote before");
	await page.goto(`${stack.baseURL}${round.path}`);
	await expect(
		page.getByRole("button", { name: SWITCH_ACCOUNT, exact: true }),
	).toHaveAttribute("title", curator);
	await page.getByLabel("Your vote", { exact: true }).fill(SCORE.committed);
	await transact(page, "Commit vote");
	await expect(ownVote).toContainText("your vote is sealed");
	await expect(
		ownVote.getByRole("link", { name: /calendar reminder/ }),
	).toHaveAttribute("href", /^data:text\/calendar/);
	await protocol().travelTo((await round.timetable()).commitDeadline);
	await refresh(page);
	await expect(ownVote).toContainText("reveal your sealed vote now");
	await transact(page, "Reveal vote");
	await expect(
		page.getByText("Vote revealed. It is your only vote in this round."),
	).toBeVisible();
	expect(await protocol().read.seat(round.roundId, curator)).toMatchObject({
		revealed: true,
		reportThousandths: thousandths(SCORE.committed),
	});
});

test("a forged opening is refused, and no reveal is offered after the reveal deadline", async ({
	page,
}) => {
	const { read, travelTo } = protocol();
	const round = await freshRound();
	const [curator] = round.drafted;
	const { salt } = await commitDirectly(
		round.roundId,
		curator,
		SCORE.committed,
	);
	await travelTo((await round.timetable()).commitDeadline);
	await visitAs(page, round.path, curator);
	const passphrase = "opening backup passphrase";
	const commitment = (await read.seat(round.roundId, curator)).commitment;
	const restore = async (score: string) => {
		const backup = await page.evaluate(
			async ({ path, ref, vote, passphrase }) => {
				const vault: typeof import("../apps/web/src/actions/openings.ts") =
					await import(path);
				return vault.exportOpening(ref, vote, passphrase);
			},
			{
				path: "/src/actions/openings.ts",
				ref: {
					deploymentId: stack.deployment.deploymentId,
					roundId: round.roundId,
					account: curator,
					commitment,
				},
				vote: { score: thousandths(score), salt },
				passphrase,
			},
		);
		await page.getByLabel("Encrypted backup", { exact: true }).setInputFiles({
			name: "opening.json",
			mimeType: "application/json",
			buffer: Buffer.from(backup),
		});
		await page.getByLabel("Backup passphrase").fill(passphrase);
		await page.getByRole("button", { name: "Restore backup" }).click();
	};
	const reveal = page.getByRole("button", { name: "Reveal vote" });

	await restore(SCORE.forged);
	await expect(page.getByRole("alert")).toContainText("do not match");
	await expect(reveal).toHaveCount(0);
	await restore(SCORE.committed);
	await expect(reveal).toBeVisible();

	await travelTo((await round.timetable()).revealDeadline);
	await refresh(page);
	await expect(page.getByText("Reporting has closed.")).toBeVisible();
	await expect(reveal).toHaveCount(0);
	expect((await read.seat(round.roundId, curator)).revealed).toBe(false);
});

test("a round without quorum is cancelled and returns only the revealers' locks", async ({
	page,
}) => {
	const { deployment, read, send, travelTo } = protocol();
	const round = await freshRound();
	const [revealer, absent] = round.drafted;
	const opening = await commitDirectly(
		round.roundId,
		revealer,
		SCORE.committed,
	);
	await travelTo((await round.timetable()).commitDeadline);
	await send(
		sdk.prepareReveal({ deployment, roundId: round.roundId, ...opening }),
		revealer,
	);
	await travelTo((await round.timetable()).proofCutoff);
	await visitAs(page, round.path, round.author);
	await transact(page, "Issue score");
	await expect(
		page.getByText(
			"Reason: Quorum failed. Votes were revealed in time for too few seats.",
		),
	).toBeVisible();
	await transact(page, "Settle seats");
	expect(await read.round(round.roundId)).toMatchObject({
		status: roundStatusCode.Cancelled,
		cancelReason: cancelReasonCode.QuorumFailed,
	});
	expect((await read.seat(round.roundId, revealer)).outcome).toBe(
		seatOutcomeCode.ReturnedAfterFailedRound,
	);
	expect((await read.seat(round.roundId, absent)).outcome).toBe(
		seatOutcomeCode.NonParticipant,
	);
});

test("a reporter proves a leaked opening and is credited the penalty at seat settlement", async ({
	page,
}) => {
	const { read, travelTo } = protocol();
	const round = await freshRound();
	const [accused] = round.drafted;
	const { salt } = await commitDirectly(round.roundId, accused, SCORE.leaked);
	await stack.chain.waitForIndexers();
	const reporter = getSyntheticAccount("reporterMarco").address;
	const before = await read.rewardBalance(round.poolId, reporter);
	await visitAs(page, round.path, reporter);
	const enterOpening = async () => {
		await page.getByText("Report a leaked vote").click();
		await page.getByLabel("Accused curator").fill(accused);
		await page.getByLabel("Leaked vote", { exact: true }).fill(SCORE.leaked);
		await page.getByLabel("Secret of the leaked vote").fill(salt);
	};
	await enterOpening();
	await transact(page, "Register a leak report");
	expect((await read.seat(round.roundId, accused)).leakReporter).toBe(
		zeroAddress,
	);
	await travelTo((await round.timetable()).commitDeadline);
	await refresh(page);
	await enterOpening();
	await expect(page.getByLabel("Reporting method")).toBeHidden();
	const savedSeals = page.getByLabel("Seal saved on this device");
	const sealAgainstAccused = await savedSeals
		.locator("option", { hasText: accused })
		.getAttribute("value");
	await savedSeals.selectOption(sealAgainstAccused);
	await page.getByLabel("Original reporter").fill(reporter);
	await transact(page, "Prove a leak report");
	const seat = await read.seat(round.roundId, accused);
	expect(seat.leakReporter).toBe(reporter);
	await travelTo((await round.timetable()).proofCutoff);
	await refresh(page);
	await transact(page, "Issue score");
	const { relevance } = (await read.pool(round.poolId)).config;
	await transact(page, "Settle seats");
	expect((await read.rewardBalance(round.poolId, reporter)) - before).toBe(
		BigInt(relevance.leakSlashMultiplier) * seat.seats * relevance.seatSize,
	);
});

const abiWord = (value: bigint) =>
	encodeAbiParameters([{ type: "uint256" }], [value]).replace("0x", "");

async function reprice(claimId: bigint, risenFeeWei: bigint) {
	const { deployment, publicClient, read } = protocol();
	const { arbitrator } = deployment.addresses;
	const code = await publicClient.getCode({ address: arbitrator });
	const current = abiWord(
		(await read.quoteChallenge(claimId)).arbitrationFeeWei,
	);
	if (!code?.includes(current))
		throw new Error("The mock arbitrator does not embed the expected fee.");
	await createTestClient({
		mode: "anvil",
		chain: foundry,
		transport: http(stack.urls.rpc),
	}).setCode({
		address: arbitrator,
		bytecode: code.replaceAll(current, abiWord(risenFeeWei)) as Hex,
	});
}

test("a bystander covers a risen court fee, then cancels the queue head once a further rise leaves it short", async ({
	page,
}) => {
	const { deployment, read, send, travelTo } = protocol();
	const active = BigInt(seed.challengeIds.underDispute);
	const queued = BigInt(seed.challengeIds.queued);
	const { claimId, quote, challenger } = await read.challenge(queued);
	const [{ poolId }] = await read.claim(claimId);
	const fee = quote.arbitrationFeeWei;
	const aboveEscrow = fee * 2n;
	const aboveEscrowAndTopUp = aboveEscrow + fee;
	const bystander = getSyntheticAccount("backerKofi").address;

	const { externalDisputeId } = await read.dispute(active);
	const dispute = { deployment, externalDisputeId };
	await send(sdk.prepareAdvancePhase(dispute), bystander);
	await send(sdk.prepareAdvancePhase(dispute), bystander);
	await send(
		sdk.prepareGiveRuling({
			...dispute,
			ruling: "ChallengeFailed",
			appealWindowSeconds: 0n,
		}),
		bystander,
	);
	await send(sdk.prepareExecuteRuling(dispute), bystander);
	await reprice(claimId, aboveEscrow);
	await stack.chain.waitForIndexers();

	await visitAs(page, `/newspapers/${poolId}/claims/${claimId}`, bystander);
	const cancel = page.getByRole("form", { name: CANCEL_QUEUED });
	const topUp = page.getByRole("form", { name: TOP_UP_FEE });
	const activate = page.getByRole("form", {
		name: "Activate queued challenge",
	});
	await expect(topUp).toBeVisible();
	await expect(cancel).toBeHidden();
	await transact(page, TOP_UP_FEE);
	expect(await read.feeTopUp(queued)).toEqual({
		payer: bystander,
		amountWei: fee,
	});

	await travelTo((await read.challenge(queued)).cancellationWindowEndsAt);
	await refresh(page);
	await expect(activate).toBeVisible();
	await expect(topUp).toBeHidden();

	await reprice(claimId, aboveEscrowAndTopUp);
	await refresh(page);
	await expect(topUp).toBeVisible();
	await expect(activate).toBeHidden();
	const [bystanderBefore, challengerBefore] = await Promise.all(
		[bystander, challenger].map(read.creditOf),
	);
	await transact(page, CANCEL_QUEUED);
	expect(await read.creditOf(bystander)).toBe((bystanderBefore ?? 0n) + fee);
	expect(await read.creditOf(challenger)).toBe(
		(challengerBefore ?? 0n) +
			quote.counterStakeWei +
			quote.challengeTaxWei +
			fee,
	);
	const [, queue] = await read.claim(claimId);
	expect(queue.queuedChallengeCount).toBe(0n);
});

test("a challenge waits until jurors can open its documents, then appears with its evidence once indexed", async ({
	page,
}) => {
	const publicGatewayUrl = "https://public-gateway.example";
	const [localGateway] = stack.urls.gateways;
	let jurorsCanOpen = false;
	await page.route(`**${RUNTIME_CONFIG_ROUTE}`, async (route) => {
		const response = await route.fetch();
		const config = { ...(await response.json()), publicGatewayUrl };
		await route.fulfill({ response, json: config });
	});
	await page.route(`${publicGatewayUrl}/**`, async (route) => {
		if (!jurorsCanOpen) return route.abort();
		const { pathname } = new URL(route.request().url());
		return route.fulfill({
			response: await route.fetch({ url: `${localGateway}${pathname}` }),
		});
	});
	const poolId = seed.poolIds[DEFAULT_NEWS_POOL_SLUG];
	const challenger = getSyntheticAccount("participantNora").address;
	const { publicClient } = protocol();
	const transactionsSent = () =>
		publicClient.getTransactionCount({ address: challenger });
	const before = await transactionsSent();
	await visitAs(
		page,
		`/newspapers/${poolId}/claims/${seed.claimIds.routine}`,
		challenger,
	);
	const form = page.getByRole("form", { name: "File challenge" });
	const dialog = page.getByRole("dialog");
	const file = async () => {
		for (const [label, answer] of Object.entries({
			"Challenged statement": "The service has not run since Friday.",
			"Evidence title": "Station log",
			"Evidence text": "No train was recorded.",
			"Quoted passage": "No train was recorded.",
		}))
			await form.getByLabel(label, { exact: true }).fill(answer);
		await form
			.getByLabel("Source class", { exact: true })
			.selectOption("In my own words, not a source");
		await form.getByRole("button", { name: "File challenge" }).click();
		await dialog.getByRole("button", { name: "Confirm transaction" }).click();
	};

	await file();
	await expect(dialog).toContainText(
		"Court jurors could not open these documents",
		{
			timeout: JUROR_CHECK_TIMEOUT_MS,
		},
	);
	for (const document of ["evidence policy", "claim", "your evidence"])
		await expect(dialog).toContainText(document);
	await expect(dialog).toContainText("No transaction was sent");
	expect(await transactionsSent()).toBe(before);

	jurorsCanOpen = true;
	await page.keyboard.press("Escape");
	const evidence = page.getByRole("region", { name: "Evidence", exact: true });
	await Promise.all(
		stack.urls.indexers.map((url) =>
			setIndexerFaults(url, { stopFollowing: true }),
		),
	);
	const rereadWhileBehind = page.waitForResponse((response) =>
		new URL(response.url()).pathname.endsWith(
			`/claims/${seed.claimIds.routine}`,
		),
	);
	try {
		await file();
		await expect(dialog).toContainText(/Challenge #\d+ filed/);
		await rereadWhileBehind;
		expect(await transactionsSent()).toBe(before + 1);
		await expect(evidence).not.toContainText("No train was recorded.");
	} finally {
		await stack.faults.resetIndexers();
	}
	await expect(evidence).toContainText("Station log");
	await expect(evidence).toContainText("No train was recorded.");
	const filed = evidence
		.getByRole("listitem")
		.filter({ hasText: "Station log" });
	await expect(filed).toContainText("found in the text below");
	await expect(filed).toContainText("own words");
});

test("a curator stakes the tokens they enter, which count once they have waited and are activated, and cannot when the token has another precision", async ({
	page,
}) => {
	const { deployment, read, send } = protocol();
	const curator = getSyntheticAccount("participantNora").address;
	const entered = "2.5";
	const amount = parseEther(entered);
	const { stakeLedger } = deployment.addresses;
	await send(sdk.prepareMint({ deployment, to: curator, amount }), curator);
	await send(
		sdk.prepareApprove({ deployment, spender: stakeLedger, amount }),
		curator,
	);
	const inWallet = await read.balanceOf(curator);
	const path = `/curate?poolId=${seed.poolIds[DEFAULT_NEWS_POOL_SLUG]}`;
	const form = page.getByRole("form", { name: "Deposit stake" });
	const enterAmount = () =>
		page.getByLabel("Amount (tokens)", { exact: true }).fill(entered);

	await page.route(`${stack.urls.rpc}/**`, async (route) => {
		const request = route.request().postDataJSON();
		return request.params?.[0]?.data === ASK_DECIMALS
			? route.fulfill({
					json: { jsonrpc: "2.0", id: request.id, result: SIX_DECIMALS },
				})
			: route.fallback();
	});
	await visitAs(page, path, curator);
	await enterAmount();
	await form.getByRole("button", { name: "Deposit stake" }).click();
	await expect(form.getByRole("alert")).toContainText("staking is off");
	await expect(page.getByRole("dialog")).toHaveCount(0);

	await page.unrouteAll();
	await visitAs(page, path, curator);
	await expect(page.getByText("so staking is off")).toHaveCount(0);
	await enterAmount();
	await transact(page, "Deposit stake");
	expect(await read.balanceOf(curator)).toBe(inWallet - amount);

	const ticketsShown = page
		.locator("dl > div")
		.filter({ has: page.getByText("Tickets", { exact: true }) })
		.getByRole("definition");
	const activate = page.getByRole("form", { name: "Activate stake" });
	await expect(page.getByText("can be activated from")).toBeVisible();
	await expect(ticketsShown).toHaveText("0");
	await expect(activate).toHaveCount(0);

	await stack.chain.advanceTime(Number(await read.stakeWaitSeconds()));
	await refresh(page);
	await transact(page, "Activate stake");
	await expect(page.getByText("can be activated from")).toHaveCount(0);
	await expect(ticketsShown).toHaveText(/^[1-9]\d*$/);
});

test("a jury that reached no score is settled too, and the newspaper keeps what nobody may share", async ({
	page,
}) => {
	const { deployment, publicClient, read } = protocol();
	const poolId = BigInt(deployment.newsPoolId);
	const roundId = BigInt(seed.roundIds.quorumFailure);
	const { seatSize } = (await read.pool(poolId)).config.relevance;
	const { drawnSeats, committeeDone } = await read.round(roundId);
	expect(committeeDone).toBe(false);
	const kept = () =>
		publicClient.readContract({
			address: deployment.addresses.stakeLedger,
			abi: contracts.stakeLedger,
			functionName: "poolTokenBalance",
			args: [poolId],
		});
	const before = await kept();
	await visitAs(
		page,
		roundPath(poolId, BigInt(seed.claimIds.quorumFailure), roundId),
		getSyntheticAccount("participantNora").address,
	);
	while (!(await read.round(roundId)).committeeDone)
		await transact(page, "Settle jury");
	await expect(
		page.getByText(
			"The jury is settled: grading and distribution are complete.",
		),
	).toBeVisible();
	expect((await kept()) - before).toBe(BigInt(drawnSeats) * seatSize);
});

test("a sponsor announces a withdrawal, makes it once the notice has run, and keeps the rest", async ({
	page,
}) => {
	const { deployment, read, publicClient } = protocol();
	const sponsor = getSyntheticAccount("participantNora").address;
	const poolId = BigInt(deployment.newsPoolId);
	const paid = "0.5";
	const back = "0.2";
	const openActions = () =>
		page.locator("summary").filter({ hasText: "Newspaper actions" }).click();
	const withdraw = page.getByRole("form", { name: "Withdraw sponsorship" });

	await visitAs(page, `/newspapers/${poolId}`, sponsor);
	await openActions();
	await expect(
		page.getByRole("form", { name: "Schedule due round" }),
	).toBeVisible();
	await expect(page.getByText("Your sponsorship")).toHaveCount(0);
	await page.getByLabel("Budget top-up (ETH)").fill(paid);
	await transact(page, "Top up budget");
	const { reservedWei } = await read.sponsorFund(poolId);
	const { shares, withdrawableWei } = await read.sponsorship(poolId, sponsor);
	expect(reservedWei).toBeGreaterThan(0n);
	expect(withdrawableWei).toBeLessThan(parseEther(paid));
	await openActions();
	await expect(page.getByText("set aside for running rounds")).toBeVisible();

	const announce = page.getByRole("form", { name: "Announce withdrawal" });
	await page.getByLabel("Amount to take back (ETH)").fill(paid);
	await announce.getByRole("button", { name: "Announce withdrawal" }).click();
	await expect(announce.getByRole("alert")).toContainText(
		"more than you can take back",
	);
	await page.getByLabel("Amount to take back (ETH)").fill(back);
	await transact(page, "Announce withdrawal");
	await openActions();
	await expect(page.getByText("You announced a withdrawal.")).toBeVisible();
	await expect(withdraw).toHaveCount(0);

	await stack.chain.advanceTime(Number(await read.sponsorNoticeSeconds()));
	await refresh(page);
	await openActions();
	const before = await publicClient.getBalance({ address: sponsor });
	await transact(page, "Withdraw sponsorship");
	const gained = (await publicClient.getBalance({ address: sponsor })) - before;
	const gasAllowance = parseEther("0.01");
	expect(gained).toBeGreaterThan(parseEther(back) - gasAllowance);
	expect(gained).toBeLessThanOrEqual(parseEther(back));
	const rest = await read.sponsorship(poolId, sponsor);
	const keptPart = Number(rest.shares) / Number(shares);
	const expectedPart = 1 - Number(parseEther(back)) / Number(parseEther(paid));
	expect(keptPart).toBeCloseTo(expectedPart);
	expect(rest.noticedShares).toBe(0n);
});
