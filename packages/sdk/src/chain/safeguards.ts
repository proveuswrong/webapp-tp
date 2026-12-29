import { releaseDirectoryAbi, safeguardsAbi } from "../../generated/abis.ts";
import { blockOrHead, type ChainSource } from "./source.ts";

function safeguardsCall(source: ChainSource, blockNumber: bigint) {
	return {
		address: source.config.addresses.safeguards,
		abi: safeguardsAbi,
		blockNumber,
	} as const;
}

/** The block number claims accrue confidence over, as of block `blockNumber`. */
export function readCountedBlocks(
	source: ChainSource,
	blockNumber: bigint,
): Promise<bigint> {
	return source.client.readContract({
		...safeguardsCall(source, blockNumber),
		functionName: "countedBlocks",
	});
}

/**
 * Whether the protocol is paused or stopped, its deposit caps, and until when its owner can change
 * it, as of block `at` (default: head). Caps are null once that power has ended, when none applies. Deadlines run on protocol time, which `behindSeconds` puts
 * behind the block's own time: a deadline ahead falls that much later on a calendar, and later still by
 * every further second a stop in force lasts.
 */
export async function readSafeguards(source: ChainSource, at?: bigint) {
	const blockNumber = await blockOrHead(source, at);
	const safeguards = safeguardsCall(source, blockNumber);
	const directory = {
		address: source.config.addresses.releaseDirectory,
		abi: releaseDirectoryAbi,
		blockNumber,
	} as const;
	const { client } = source;
	const [paused, stopped, caps, time, powerActive, powerEndsAt, block] =
		await Promise.all([
			client.readContract({ ...safeguards, functionName: "paused" }),
			client.readContract({ ...safeguards, functionName: "stopped" }),
			client.readContract({ ...safeguards, functionName: "caps" }),
			client.readContract({ ...safeguards, functionName: "time" }),
			client.readContract({ ...directory, functionName: "powerActive" }),
			client.readContract({ ...directory, functionName: "powerEndsAt" }),
			client.getBlock({ blockNumber }),
		]);
	return {
		paused,
		stopped,
		caps: powerActive ? caps : null,
		time,
		behindSeconds: block.timestamp - time,
		powerEndsAt,
	};
}
export type SafeguardsStatus = Awaited<ReturnType<typeof readSafeguards>>;
