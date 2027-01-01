import { formatUnits } from "@truth-post/sdk";
import { etherUnits } from "viem";
import {
	ETHER_SYMBOL,
	UTILITY_TOKEN_DECIMALS,
	WEI_SYMBOL,
} from "../copy/score.ts";

const ONE_TOKEN = 10n ** BigInt(UTILITY_TOKEN_DECIMALS);

/**
 * An exact amount of `unit`, given in base units with `decimals` places; the title and the
 * machine-readable value keep the raw base-unit integer.
 */
export function UnitAmount({
	value,
	decimals,
	unit,
	baseUnit,
}: {
	value: bigint;
	decimals: number;
	unit: string;
	baseUnit: string;
}) {
	return (
		<data
			className="amount"
			value={value.toString()}
			title={`${value.toString()} ${baseUnit}`}
		>
			{formatUnits(value, decimals)}
			<span className="amount__unit"> {unit}</span>
		</data>
	);
}

export function EthAmount({ wei }: { wei: bigint }) {
	return (
		<UnitAmount
			value={wei}
			decimals={etherUnits.wei}
			unit={ETHER_SYMBOL}
			baseUnit={WEI_SYMBOL}
		/>
	);
}

/** What a full ordinary round costs its newspaper. */
export function RoundCost({ reserveWei }: { reserveWei: bigint }) {
	return (
		<>
			<EthAmount wei={reserveWei} /> for curator pay and the tax on it, and the
			price of a random number
		</>
	);
}

/** An amount of the token, which curators stake. */
export function TokenAmount({ amount }: { amount: bigint }) {
	return (
		<UnitAmount
			value={amount}
			decimals={UTILITY_TOKEN_DECIMALS}
			unit={amount === ONE_TOKEN ? "token" : "tokens"}
			baseUnit="smallest units"
		/>
	);
}
