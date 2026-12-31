import { type Cid, cidFromBytes, cidToContentHash } from "./cid.ts";
import type { AddressedDocument } from "./documents.ts";
import { type Schema, validate } from "./schema.ts";

const DATA_INDENT = 2;
const DATA_FENCE = "\n```json\n";
const FENCE_END = "\n```\n";
const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/;
const BACKTICKS = /`+/g;
const MIN_FENCE = 4;
const MAX_SHOWN_LINE = 90;
const FITTING_PIECE = new RegExp(
	`(.{1,${MAX_SHOWN_LINE}})(?:\\s+|$)|(.{1,${MAX_SHOWN_LINE}})(?!\\p{M})`,
	"gu",
);

export const bullets = (items: readonly string[]) =>
	items.map((item) => `- ${item}`).join("\n");
export const section = (title: string, ...paragraphs: readonly string[]) =>
	[`## ${title}`, ...paragraphs.filter(Boolean)].join("\n\n");
const wrapped = (line: string) =>
	line.length <= MAX_SHOWN_LINE
		? line
		: line.replace(FITTING_PIECE, "$1$2\n").trimEnd();

/**
 * A party's words as a text block, which Kleros's page shows in fixed-width letters without giving effect to
 * headings, links or images in them. The fence is longer than any in the words, so they cannot end it.
 */
export function textBlock(words: string): string {
	const runs = words.match(BACKTICKS) ?? [];
	const longest = runs.reduce(
		(most, { length }) => Math.max(most, length),
		MIN_FENCE - 1,
	);
	const fence = "`".repeat(longest + 1);
	const lines = words.split(LINE_BREAK).map(wrapped).join("\n");
	return `${fence}text\n${lines}\n${fence}`;
}
const IPFS_SCHEME = "ipfs://";
export const ipfsAddress = (cid: Cid) => `${IPFS_SCHEME}${cid}`;
export const withoutIpfsScheme = (address: string) =>
	address.toLowerCase().startsWith(IPFS_SCHEME)
		? address.slice(IPFS_SCHEME.length)
		: address;

/**
 * A document published as plain text that a juror reads as it is, ending with the whole document as data for software.
 * The text is made from the data alone, so the two cannot disagree.
 */
export function readableDocument<T>(
	name: string,
	schema: Schema<T>,
	paragraphs: (document: T) => readonly string[],
) {
	function inSchemaOrder(input: unknown): T {
		const result = validate(schema, input);
		if (result.ok) return result.value;
		const issues = result.issues.map(
			({ path, message }) => `${path}: ${message}`,
		);
		throw new Error(`Invalid ${name}: ${issues.join("; ")}`);
	}
	function render(input: T): string {
		const document = inSchemaOrder(input);
		const text = [
			...paragraphs(document),
			section("The whole document as data, for software"),
		].join("\n\n");
		return `${text}\n${DATA_FENCE}${JSON.stringify(document, null, DATA_INDENT)}${FENCE_END}`;
	}
	/** Throws unless the readable text is exactly the one its data gives. */
	function read(text: string): T {
		const start = text.lastIndexOf(DATA_FENCE);
		if (start < 0 || !text.endsWith(FENCE_END))
			throw new Error(`The ${name} has no data for software.`);
		const document = inSchemaOrder(
			JSON.parse(text.slice(start + DATA_FENCE.length, -FENCE_END.length)),
		);
		if (render(document) !== text)
			throw new Error(`The ${name}'s text differs from its data.`);
		return document;
	}
	/** The document to publish. Throws when it could not be read back as the same one. */
	async function publish(input: T): Promise<AddressedDocument<T>> {
		const bytes = new TextEncoder().encode(render(input));
		const document = read(new TextDecoder().decode(bytes));
		const cid = await cidFromBytes(bytes);
		return { document, cid, contentHash: cidToContentHash(cid), bytes };
	}
	return { render, read, publish };
}
