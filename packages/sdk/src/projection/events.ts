import type { Address, PublicClient } from "viem";
import type { DeploymentConfig } from "../deployment.ts";
import { readBlockClock } from "./clock.ts";
import type { BlockClock } from "./protocol-clock.ts";
import {
	compareLogOrder,
	type DecodedLogEvent,
	decodeRawContractLog,
	INDEXED_CONTRACTS,
} from "./reducer.ts";

export type DeploymentEventRpcClient = Pick<
	PublicClient,
	"getLogs" | "getBlock"
>;

export type BlockClockLookup = (
	blockNumber: bigint,
) => Promise<BlockClock | null>;

export interface ReadDeploymentEventsOptions {
	readonly addresses?: readonly Address[];
	readonly resolveBlockClock?: BlockClockLookup;
}

export interface ReadDeploymentEventsResult {
	readonly events: readonly DecodedLogEvent[];
	/** The clocks of `toBlock` and of every block with an event. */
	readonly blockClocks: ReadonlyMap<bigint, BlockClock>;
}

export function indexedDeploymentAddresses(
	deployment: DeploymentConfig,
): Address[] {
	const seen = new Set<string>();
	const addresses: Address[] = [];
	for (const name of INDEXED_CONTRACTS) {
		const address = deployment.addresses[name];
		const key = address.toLowerCase();
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		addresses.push(address);
	}
	return addresses;
}

async function resolveRequiredClock(
	client: Pick<PublicClient, "getBlock">,
	blockNumber: bigint,
	lookup?: BlockClockLookup,
): Promise<BlockClock> {
	if (lookup !== undefined) {
		const resolved = await lookup(blockNumber);
		if (resolved === null) {
			throw new Error(
				`Block ${blockNumber.toString()} clock unavailable from RPC`,
			);
		}
		return resolved;
	}
	return readBlockClock(client, blockNumber);
}

export async function readDeploymentEvents(
	client: DeploymentEventRpcClient,
	deployment: DeploymentConfig,
	fromBlock: bigint,
	toBlock: bigint,
	options?: ReadDeploymentEventsOptions,
): Promise<ReadDeploymentEventsResult> {
	const addresses = options?.addresses
		? [...options.addresses]
		: indexedDeploymentAddresses(deployment);
	const rawLogs = await client.getLogs({
		address: addresses,
		fromBlock,
		toBlock,
	});

	const blockNumbers = new Set([toBlock]);
	for (const log of rawLogs) {
		if (log.blockNumber !== null) {
			blockNumbers.add(log.blockNumber);
		}
	}
	const blockClocks = new Map(
		await Promise.all(
			Array.from(
				blockNumbers,
				async (blockNumber) =>
					[
						blockNumber,
						await resolveRequiredClock(
							client,
							blockNumber,
							options?.resolveBlockClock,
						),
					] as const,
			),
		),
	);
	const clockOf = (blockNumber: bigint) =>
		blockClocks.get(blockNumber) as BlockClock;

	const events: DecodedLogEvent[] = [];
	for (const rawLog of rawLogs) {
		if (rawLog.blockNumber === null) {
			continue;
		}
		const { timestamp } = clockOf(rawLog.blockNumber);
		const event = decodeRawContractLog(deployment, rawLog, timestamp);
		if (event !== null) {
			events.push(event);
		}
	}
	events.sort(compareLogOrder);

	return { events, blockClocks };
}
