import type { Hex, PublicClient } from "viem";

/** What contracts read as `block.timestamp` and `block.number` in one block. */
export interface BlockClock {
	readonly timestamp: bigint;
	readonly contractBlock: bigint;
}

/**
 * The clock of block `blockNumber`. Where the header carries `l1BlockNumber`, as on Arbitrum,
 * contracts read that Ethereum block number; otherwise they read the block's own number.
 */
export async function readBlockClock(
	client: Pick<PublicClient, "getBlock">,
	blockNumber: bigint,
): Promise<BlockClock> {
	const block = await client.getBlock({ blockNumber });
	const { l1BlockNumber } = block as { readonly l1BlockNumber?: Hex };
	return {
		timestamp: block.timestamp,
		contractBlock:
			l1BlockNumber === undefined ? blockNumber : BigInt(l1BlockNumber),
	};
}
