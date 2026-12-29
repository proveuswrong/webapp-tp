import { computePoolConfidenceCohort, confidenceViewOf } from "../feed.ts";
import { readBlockClock } from "../projection/clock.ts";
import { readDeploymentEvents } from "../projection/events.ts";
import { projectDeploymentEvents } from "../projection/reducer.ts";
import type { InMemoryDataset } from "../read-source.ts";
import type { ClaimDetail } from "../types.ts";
import { readClaimAdjudication } from "./challenges.ts";
import { readClaim } from "./claims.ts";
import { readPool } from "./pools.ts";
import {
	blockOrHead,
	type ChainSource,
	collectFromDeployment,
} from "./source.ts";

async function projectDeploymentAt(
	source: ChainSource,
	blockNumber: bigint,
): Promise<InMemoryDataset> {
	const [events, asOfClock] = await Promise.all([
		collectFromDeployment(source, blockNumber, async (window) => {
			const { events: batch } = await readDeploymentEvents(
				source.client,
				source.config,
				window.fromBlock,
				window.toBlock,
			);
			return batch;
		}),
		readBlockClock(source.client, blockNumber),
	]);
	return projectDeploymentEvents(source.config, events, {
		asOfBlock: blockNumber,
		asOfClock,
	});
}

/**
 * Claim `claimId` of pool `poolId` as its detail page shows it, as of block `at` (default: head),
 * or null when the pool has no such claim. The claim, pool, challenges, disputes and evidence come
 * from contract views; rounds, appeal chains and the confidence percentile, which only events or
 * the whole pool determine, come from the event projection indexers run, folded over the
 * deployment's logs up to the same block.
 */
export async function readClaimDetail(
	source: ChainSource,
	poolId: bigint,
	claimId: bigint,
	at?: bigint,
): Promise<ClaimDetail | null> {
	const blockNumber = await blockOrHead(source, at);
	const [claim, pool] = await Promise.all([
		readClaim(source, claimId, blockNumber),
		readPool(source, poolId, blockNumber),
	]);
	if (claim === null || pool === null || claim.poolId !== poolId) return null;
	const [adjudication, projection] = await Promise.all([
		readClaimAdjudication(source, claimId, blockNumber),
		projectDeploymentAt(source, blockNumber),
	]);
	const { percentiles } = computePoolConfidenceCohort(
		projection.claims,
		claim.deploymentId,
		poolId,
	);
	return {
		claim,
		pool,
		...adjudication,
		rounds: projection.rounds.filter((round) => round.claimId === claimId),
		appealChains: projection.appealChains.filter(
			(chain) => chain.claimId === claimId,
		),
		confidence: confidenceViewOf(claim, percentiles),
		currentBlock: blockNumber,
	};
}
