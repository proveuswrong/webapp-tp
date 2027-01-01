import { SITE_NAME } from "../routes.ts";

const LINE_BREAK = "\r\n";
const FRACTION_AND_PUNCTUATION = /[-:]|\.\d{3}/g;
const RESERVED = /[\\;,]/g;
const LINE_BREAKS = /\r\n|\r|\n/g;

const stamp = (iso: string) => iso.replaceAll(FRACTION_AND_PUNCTUATION, "");
const escaped = (text: string) =>
	text.replaceAll(RESERVED, "\\$&").replaceAll(LINE_BREAKS, "\\n");

export type CalendarEvent = {
	id: string;
	title: string;
	url: URL;
	writtenIso: string;
	startIso: string;
	endIso: string;
};

/** An iCalendar file (RFC 5545) with one event and an alarm at its start, as a link target. */
export function calendarFile({
	id,
	title,
	url,
	writtenIso,
	startIso,
	endIso,
}: CalendarEvent): string {
	const lines = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		`PRODID:-//${SITE_NAME}//Votes//EN`,
		"BEGIN:VEVENT",
		`UID:${escaped(id)}`,
		`DTSTAMP:${stamp(writtenIso)}`,
		`DTSTART:${stamp(startIso)}`,
		`DTEND:${stamp(endIso)}`,
		`SUMMARY:${escaped(title)}`,
		`URL:${url.href}`,
		"BEGIN:VALARM",
		"ACTION:DISPLAY",
		`DESCRIPTION:${escaped(title)}`,
		"TRIGGER:PT0S",
		"END:VALARM",
		"END:VEVENT",
		"END:VCALENDAR",
		"",
	];
	return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join(LINE_BREAK))}`;
}
