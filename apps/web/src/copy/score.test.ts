import assert from "node:assert/strict";
import { test } from "node:test";
import { CONFIDENCE_DISCLAIMER, CONFIDENCE_UNIT } from "./score.ts";

test("confidence reads as accumulated bond-time, never as truth or endorsement", () => {
	assert.equal(CONFIDENCE_UNIT, "ETH·blocks");
	assert.match(CONFIDENCE_DISCLAIMER, /accumulated bond-time/);
	assert.match(CONFIDENCE_DISCLAIMER, /exposure to challenge, not accuracy/);
	assert.match(CONFIDENCE_DISCLAIMER, /not evidence that the claim is true/);
	assert.doesNotMatch(CONFIDENCE_DISCLAIMER, /endorse|validated|verified/i);
});
