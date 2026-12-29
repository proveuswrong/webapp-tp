import type { ContractDecodedLogEvent } from "./reducer.ts";

type SafeguardsEvent = ContractDecodedLogEvent<"safeguards">;

/** A block's own clock: its timestamp and the block number contracts read in it. */
export interface BlockClock {
	readonly timestamp: bigint;
	readonly contractBlock: bigint;
}

type ArgsOf<Name extends SafeguardsEvent["eventName"]> = Extract<
	SafeguardsEvent,
	{ eventName: Name }
>["args"];

/** What the safeguards contract has recorded about emergency stops, and the last one until it is settled. */
export type StopRecord = ArgsOf<"StopSettled"> & {
	readonly stop: ArgsOf<"StopStarted"> | null;
};

const ZERO = 0n;
export const NO_STOPS: StopRecord = {
	skippedSeconds: ZERO,
	skippedBlocks: ZERO,
	stop: null,
};

const earlier = (a: bigint, b: bigint) => (a < b ? a : b);

export function recordSafeguardsEvent(
	record: StopRecord,
	event: SafeguardsEvent,
): StopRecord {
	switch (event.eventName) {
		case "StopStarted":
			return { ...record, stop: event.args };
		case "StopRenewed":
			return record.stop === null
				? record
				: { ...record, stop: { ...record.stop, endsAt: event.args.endsAt } };
		case "StopSettled":
			return { ...event.args, stop: null };
		default:
			return record;
	}
}

/** Giving up the release power at `timestamp` ends a stop that still runs. */
export function recordPowerEnd(
	record: StopRecord,
	timestamp: bigint,
): StopRecord {
	const { stop } = record;
	if (stop === null) return record;
	return {
		...record,
		stop: { ...stop, endsAt: earlier(stop.endsAt, timestamp) },
	};
}

/** What `Safeguards.time` answers in a block with `timestamp`. */
export function protocolTime(
	{ skippedSeconds, stop }: StopRecord,
	timestamp: bigint,
): bigint {
	const stoppedSeconds =
		stop === null ? ZERO : earlier(timestamp, stop.endsAt) - stop.at;
	return timestamp - skippedSeconds - stoppedSeconds;
}

/** What `Safeguards.countedBlocks` answers in a block where contracts read `contractBlock`. */
export function countedBlocks(
	{ skippedBlocks, stop }: StopRecord,
	contractBlock: bigint,
): bigint {
	return (stop?.atBlock ?? contractBlock) - skippedBlocks;
}
