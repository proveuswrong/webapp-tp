import assert from "node:assert/strict";
import { test } from "node:test";
import { APPEAL_LEVEL_STATUS, SCORE_ORIGIN_LABEL } from "./round.ts";

test("a forfeited score reads as procedural, never as a jury's finding", () => {
	for (const text of [
		SCORE_ORIGIN_LABEL.Forfeiture,
		APPEAL_LEVEL_STATUS.FinalForfeiture.explanation,
	]) {
		assert.match(text, /adopted procedurally, without another jury scoring/);
		assert.doesNotMatch(text, /consensus|correct|validated/i);
	}
});

test("an appeal that raised too little money is not presented as proof of the score", () => {
	for (const status of ["FinalNoProposal", "FinalUnfunded"] as const) {
		assert.match(
			APPEAL_LEVEL_STATUS[status].explanation,
			/An unfunded appeal is not evidence that the score is correct\./,
		);
	}
});

test("a funded contest reads as another jury's score, never as a guaranteed correction", () => {
	for (const status of ["ContestedAwaitingJury", "JuryActive"] as const) {
		const { explanation } = APPEAL_LEVEL_STATUS[status];
		assert.match(explanation, /a larger jury scores the claim again;/);
		assert.doesNotMatch(explanation, /guarantee|independent|correct/i);
	}
});
