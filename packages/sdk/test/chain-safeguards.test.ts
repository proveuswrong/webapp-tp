import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { type Address, parseEther } from "viem";
import { readClaim, readSafeguards } from "../src/chain/index.ts";
import {
	applyProjectedEvent,
	createEmptyProjectionState,
	materializeDeploymentDataset,
	prepareEndStop,
	preparePause,
	prepareSettleStop,
	prepareStop,
	protocolTime,
	readBlockClock,
	readDeploymentEvents,
	SECONDS_PER_DAY,
} from "../src/index.ts";
import {
	CHAIN_SUITE,
	type LocalChain,
	startLocalChain,
} from "./chain-harness.ts";
import { driveProtocol, type Protocol } from "./chain-protocol.ts";

const BOND = parseEther("1");
const LATE_IN_THE_STOP = 6n * SECONDS_PER_DAY;
const PAST_THE_STOP = 8n * SECONDS_PER_DAY;
const LONGEST_STOP = 7n * SECONDS_PER_DAY;

describe("reads across an emergency stop", CHAIN_SUITE, () => {
	let local: LocalChain;
	let protocol: Protocol;
	let claimId: bigint;

	before(async () => {
		local = await startLocalChain();
		const accounts = (await local.wallet.getAddresses()) as Address[];
		protocol = driveProtocol(local, accounts);
		claimId = await protocol.publish("stopped", BOND);
	});

	after(() => local.stop());

	async function wait(seconds: bigint) {
		const { timestamp } = await local.source.client.getBlock();
		await protocol.until(timestamp + seconds);
	}

	async function claimAgreedByViewsAndEvents() {
		const { client, config } = local.source;
		const head = await client.getBlockNumber();
		const { events } = await readDeploymentEvents(
			client,
			config,
			BigInt(config.deploymentBlock),
			head,
		);
		const asOfClock = await readBlockClock(client, head);
		const state = createEmptyProjectionState(config);
		for (const event of events) applyProjectedEvent(state, event);
		const { behindSeconds } = await readSafeguards(local.source);
		assert.equal(
			protocolTime(state.stops, asOfClock.timestamp),
			asOfClock.timestamp - behindSeconds,
		);
		const { claims } = materializeDeploymentDataset(state, {
			asOfBlock: head,
			asOfClock,
		});
		const projected = claims.find((claim) => claim.claimId === claimId);
		const fromViews = await readClaim(local.source, claimId);
		assert.ok(projected && fromViews);
		assert.deepEqual(
			[projected.confidenceIntegral, projected.lastConfidenceAccrualBlock],
			[fromViews.confidenceIntegral, fromViews.lastConfidenceAccrualBlock],
		);
		return fromViews;
	}

	it("holds confidence and the clock while stopped, and resumes both once settled", async () => {
		const { deployment, send, mine } = protocol;
		await send(preparePause({ deployment }));
		await send(prepareStop({ deployment }));
		const started = await readSafeguards(local.source);
		assert.deepEqual([started.paused, started.stopped], [true, true]);
		const frozen = await claimAgreedByViewsAndEvents();
		await wait(LATE_IN_THE_STOP);
		const { behindSeconds } = await readSafeguards(local.source);
		assert.ok(behindSeconds >= LATE_IN_THE_STOP);
		assert.deepEqual(await claimAgreedByViewsAndEvents(), frozen);

		await send(prepareStop({ deployment }));
		await wait(PAST_THE_STOP);
		const expired = await readSafeguards(local.source);
		assert.equal(expired.stopped, false);
		assert.ok(expired.behindSeconds >= LATE_IN_THE_STOP + LONGEST_STOP);
		assert.ok(expired.behindSeconds < LATE_IN_THE_STOP + PAST_THE_STOP);
		assert.deepEqual(await claimAgreedByViewsAndEvents(), frozen);

		await send(prepareSettleStop({ deployment }));
		await mine();
		const resumed = await claimAgreedByViewsAndEvents();
		assert.ok(resumed.confidenceIntegral > frozen.confidenceIntegral);

		await send(prepareStop({ deployment }));
		await send(prepareEndStop({ deployment }));
		await mine();
		const again = await claimAgreedByViewsAndEvents();
		assert.ok(again.confidenceIntegral > resumed.confidenceIntegral);
	});
});
