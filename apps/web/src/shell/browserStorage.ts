import { type Schema, validate } from "@truth-post/content";

/** One text that the browser may keep for this site. Nothing here throws: a denied read gives null, and a write that is denied or finds no room changes nothing. */
export function storageSlot(
	area: "localStorage" | "sessionStorage",
	name: string,
) {
	const key = `truth-post.${name}`;
	return {
		read(): string | null {
			try {
				return window[area].getItem(key);
			} catch {
				return null;
			}
		},
		/** Null removes what is kept. */
		write(text: string | null): void {
			try {
				if (text === null) window[area].removeItem(key);
				else window[area].setItem(key, text);
			} catch {}
		},
	};
}

/** The value of JSON text; undefined unless it has the shape of `schema`. */
export function parsedAs<T>(
	schema: Schema<T>,
	text: string | null,
): T | undefined {
	if (text === null) return undefined;
	try {
		const result = validate(schema, JSON.parse(text));
		return result.ok ? result.value : undefined;
	} catch {
		return undefined;
	}
}
