import { type Cid, cidFromBytes, cidToContentHash } from "./cid.ts";
import type { AddressedDocument } from "./documents.ts";
import { type Schema, validate } from "./schema.ts";

const DATA_INDENT = 2;
const DATA_FENCE = "\n```json\n";
const FENCE_END = "\n```\n";
const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/;

export const bullets = (items: readonly string[]) =>
	items.map((item) => `- ${item}`).join("\n");
export const section = (title: string, ...paragraphs: readonly string[]) =>
	[`## ${title}`, ...paragraphs.filter(Boolean)].join("\n\n");
/** Marks every line of a party's words, so that none of them can pass for a heading or for a rule. */
export const quoted = (words: string) =>
	words
		.split(LINE_BREAK)
		.map((line) => `> ${line}`.trimEnd())
		.join("\n");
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
