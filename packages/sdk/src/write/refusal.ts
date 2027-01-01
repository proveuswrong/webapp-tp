import { contractErrorsAbi } from "@truth-post/sdk/abis";
import { BaseError, decodeErrorResult, type Hex, isHex } from "viem";

function attachedData(error: unknown) {
	return typeof error === "object" && error !== null && "data" in error
		? error.data
		: undefined;
}

function revertData(cause: unknown): Hex | undefined {
	if (!(cause instanceof BaseError)) return undefined;
	let found: Hex | undefined;
	cause.walk((inner) => {
		const data = attachedData(inner);
		found = [data, attachedData(data)].find((entry) => isHex(entry));
		return found !== undefined;
	});
	return found;
}

export function contractErrorName(cause: unknown) {
	const data = revertData(cause);
	if (!data) return undefined;
	try {
		return decodeErrorResult({ abi: contractErrorsAbi, data }).errorName;
	} catch {
		return undefined;
	}
}
