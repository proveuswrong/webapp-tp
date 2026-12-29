import { useContext } from "react";
import { calendarSeconds, chainTime } from "../format/time.ts";
import { ProtocolClockContext } from "./protocolClock.ts";

const TIME_NOT_RECORDED = "time not recorded";

/** A time emergency stops do not move, such as a court's; an unset one reads as not recorded. */
export function CalendarTime({ seconds }: { seconds: bigint | null }) {
	const time = chainTime(seconds);
	if (time === null) return <span className="meta">{TIME_NOT_RECORDED}</span>;
	return <time dateTime={time.iso}>{time.text}</time>;
}

/** A time on the protocol's clock, shown on the calendar as if no further stop follows. */
export function Time({ seconds }: { seconds: bigint | null }) {
	const clock = useContext(ProtocolClockContext);
	return (
		<CalendarTime
			seconds={seconds === null ? null : calendarSeconds(seconds, clock)}
		/>
	);
}
