import assert from "node:assert/strict";
import test from "node:test";
import { BaseError, toFunctionSelector } from "viem";
import { RANDOM_NUMBER_MISSING, refusal } from "./refusal.ts";

const refusedWith = (error: string) =>
	new BaseError("Execution reverted for an unknown reason.", {
		cause: Object.assign(new Error("execution reverted"), {
			data: toFunctionSelector(error),
		}),
	});

test("a refused transaction says why in words, even for an error without its own text", () => {
	assert.equal(
		refusal(refusedWith("RandomnessUnavailable()")),
		RANDOM_NUMBER_MISSING,
	);
	assert.equal(
		refusal(refusedWith("SealAlreadyOpened()")),
		"The contract refused this: Seal already opened.",
	);
	assert.equal(
		refusal(refusedWith("NobodyDeclaredThis()")),
		"Execution reverted for an unknown reason.",
	);
	assert.equal(refusal(new Error("The bond is too small.")), undefined);
});
