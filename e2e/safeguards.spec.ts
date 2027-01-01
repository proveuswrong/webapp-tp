import {
	type PreparedCall,
	prepareEndStop,
	prepareStop,
	SECONDS_PER_HOUR,
	submitPreparedCall,
} from "@truth-post/sdk";
import { poolFor } from "@truth-post/stack/seed";
import { createPublicClient, createWalletClient, http } from "viem";
import { foundry } from "viem/chains";
import { expect, test } from "./fixtures.ts";

const STOPPED_HOURS = 5n;
const STOPPED_SECONDS = Number(STOPPED_HOURS * SECONDS_PER_HOUR);
const MS_PER_SECOND = 1_000;

test("an emergency stop is announced, and moves deadlines ahead by its length", async ({
	page,
	deployment,
	seed,
	chain,
	wallet,
	stack,
}) => {
	const transport = http(stack.urls.rpc);
	const publicClient = createPublicClient({ chain: foundry, transport });
	const walletClient = createWalletClient({
		account: wallet.getAccount("deployer").address,
		chain: foundry,
		transport,
	});
	async function send(call: PreparedCall) {
		const tx = await submitPreparedCall({ publicClient, walletClient, call });
		expect((await tx.waitForReceipt()).status).toBe("success");
	}
	const notice = (name: string) => page.getByRole("region", { name });
	const status = (name: string) => page.getByRole("status", { name });

	const story = "withdrawalPending";
	const withdrawalDate = async () => {
		const row = page
			.locator("dl > div")
			.filter({ hasText: "Withdrawal available" });
		const shown = await row.locator("time").getAttribute("datetime");
		return Date.parse(shown ?? "") / MS_PER_SECOND;
	};

	await page.goto(
		`/newspapers/${seed.poolIds[poolFor(story)]}/claims/${seed.claimIds[story]}`,
	);
	await expect(
		notice("Early version under the operator’s control"),
	).toBeVisible();
	await expect(status("Everything is stopped")).toHaveCount(0);

	const dateBefore = await withdrawalDate();

	const snapshot = await chain.snapshot();
	try {
		await send(prepareStop({ deployment }));
		await page.reload();
		await expect(status("Everything is stopped")).toBeVisible();

		await chain.advanceTime(STOPPED_SECONDS);
		await send(prepareEndStop({ deployment }));
		await page.reload();
		await expect(notice("Dates after an emergency stop")).toContainText(
			`${STOPPED_HOURS} hours`,
		);
		await expect(status("Everything is stopped")).toHaveCount(0);
		expect(await withdrawalDate()).toBeGreaterThanOrEqual(
			dateBefore + STOPPED_SECONDS,
		);
	} finally {
		await chain.revert(snapshot);
	}
});
