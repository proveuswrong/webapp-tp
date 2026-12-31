export const PLAIN_TEXT = "text/plain";
const READABLE = [PLAIN_TEXT, "text/markdown", "text/csv"];

/** Whether a file of this media type, with or without parameters such as a charset, is one of the readable text types. */
export function isReadable(mediaType: string | undefined): boolean {
	const [type = ""] = (mediaType ?? "").split(";");
	return READABLE.includes(type.trim().toLowerCase());
}
