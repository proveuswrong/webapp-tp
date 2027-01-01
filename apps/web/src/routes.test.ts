import assert from "node:assert/strict";
import { test } from "node:test";
import { presentPath } from "./routes.ts";

test("an address from before newspapers got their name still leads to its page", () => {
	for (const [former, present] of [
		["/pools/3", "/newspapers/3"],
		["//pools/3/", "/newspapers/3"],
		["/pools/new", "/newspapers/new"],
		["/pools/3/under-dispute", "/newspapers/3/under-challenge"],
		["/pools/3/awaiting-relevance", "/newspapers/3/waiting"],
		["/pools/3/health", "/newspapers/3/budget-and-curators"],
		["/pools/3/claims/6/rounds/2", "/newspapers/3/claims/6/rounds/2"],
	] as const)
		assert.equal(presentPath(former), present);
});

test("a present address stays as it is, even where it holds a former word", () => {
	for (const path of ["/", "/status", "/newspapers/3/waiting", "/health"])
		assert.equal(presentPath(path), path);
});
