import assert from "node:assert/strict";
import test from "node:test";
import { calendarFile } from "./calendar.ts";

test("a reminder holds the window in UTC and keeps text from breaking the file", () => {
	const link = calendarFile({
		id: "round-3",
		title: "Open your vote; round 3,\nnow",
		url: new URL("https://example.org/pools/3/claims/6/rounds/3"),
		writtenIso: "2042-06-12T17:10:00.000Z",
		startIso: "2042-06-12T18:00:00.000Z",
		endIso: "2042-06-12T18:30:00.000Z",
	});
	const lines = decodeURIComponent(link.slice(link.indexOf(",") + 1)).split(
		"\r\n",
	);
	assert.ok(lines.includes("DTSTAMP:20420612T171000Z"));
	assert.ok(lines.includes("DTSTART:20420612T180000Z"));
	assert.ok(lines.includes("DTEND:20420612T183000Z"));
	assert.ok(lines.includes("SUMMARY:Open your vote\\; round 3\\,\\nnow"));
});
