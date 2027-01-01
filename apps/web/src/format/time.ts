import {
	optionalTime,
	type SafeguardsStatus,
	SECONDS_PER_DAY,
	SECONDS_PER_HOUR,
} from "@truth-post/sdk";

const MS_PER_SECOND = 1000n;

const DATE_TIME = new Intl.DateTimeFormat(undefined, {
	year: "numeric",
	month: "short",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	timeZoneName: "short",
});

const NO_BREAK_SPACE = "\u00a0";
const CLOCK_PARTS: ReadonlySet<Intl.DateTimeFormatPartTypes> = new Set([
	"dayPeriod",
	"hour",
	"timeZoneName",
]);

function formatWithUnbrokenClock(date: Date): string {
	const parts = DATE_TIME.formatToParts(date);
	const clock = parts.findIndex(({ type }) => CLOCK_PARTS.has(type));
	return parts
		.map(({ value }, index) =>
			index < clock ? value : value.replace(/\s/g, NO_BREAK_SPACE),
		)
		.join("");
}

const FULL_DAY = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });

/** The day of `date` written out with its weekday, as in a newspaper's dateline. */
export const formatDay = (date: Date) => FULL_DAY.format(date);

const dateOf = (seconds: bigint) => new Date(Number(seconds * MS_PER_SECOND));

export type ChainTime = { readonly iso: string; readonly text: string };

/**
 * A chain timestamp (seconds since the Unix epoch) as an ISO instant and in the reader's locale and
 * time zone, or null where the time is unset, which contracts store as zero.
 */
export function chainTime(seconds: bigint | null): ChainTime | null {
	const set = seconds === null ? null : optionalTime(seconds);
	if (set === null) return null;
	const date = dateOf(set);
	return { iso: date.toISOString(), text: formatWithUnbrokenClock(date) };
}

/** The protocol's own time, and how far emergency stops have put it behind the calendar. */
export type ProtocolClock = Pick<SafeguardsStatus, "time" | "behindSeconds">;

/**
 * Where `seconds` on the protocol's clock falls on the calendar. Emergency stops put that clock
 * behind, which moves times ahead; times already past keep the value recorded.
 */
export function calendarSeconds(
	seconds: bigint,
	clock: ProtocolClock | null,
): bigint {
	const ahead = clock !== null && seconds > clock.time;
	return ahead ? seconds + clock.behindSeconds : seconds;
}

/** Formats an ISO 8601 instant, such as an indexer's last sync time, like other timestamps. */
export function formatIsoTimestamp(iso: string): string {
	return formatWithUnbrokenClock(new Date(iso));
}

const SECONDS_PER_MINUTE = 60n;
const SECONDS_PER = {
	day: SECONDS_PER_DAY,
	hour: SECONDS_PER_HOUR,
	minute: SECONDS_PER_MINUTE,
	second: 1n,
} as const;

const counted = (count: bigint, unit: string) =>
	`${count} ${unit}${count === 1n ? "" : "s"}`;

/** A duration in whole units, largest first, e.g. "1 day 2 hours"; exact, never rounded. */
export function formatDuration(seconds: bigint): string {
	const parts: string[] = [];
	let rest = seconds;
	for (const [unit, size] of Object.entries(SECONDS_PER)) {
		const count = rest / size;
		rest %= size;
		const isSmallest = size === SECONDS_PER.second;
		if (count > 0n || (isSmallest && parts.length === 0))
			parts.push(counted(count, unit));
	}
	return parts.join(" ");
}
