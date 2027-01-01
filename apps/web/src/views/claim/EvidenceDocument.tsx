import {
	type EvidenceItemDocument,
	isValidCid,
	quotesItsSource,
	sourceClassLabel,
} from "@truth-post/content";
import type { EvidenceItem } from "@truth-post/sdk";
import { SOURCE_CLASS } from "../../copy/labels.ts";
import { readEvidenceDocument } from "../../format/evidence.ts";
import { isReadable } from "../../format/mediaType.ts";
import { useContent } from "../../shell/useContent.ts";
import { DefinitionList, Hash } from "../../ui/index.ts";

const SAFE_URL = /^https?:\/\//i;
const unchanged = (text: string) => text;

function EvidenceSource({ uriOrCid }: { uriOrCid: string }) {
	return SAFE_URL.test(uriOrCid) ? (
		<a href={uriOrCid} rel="noopener noreferrer nofollow">
			{uriOrCid}
		</a>
	) : (
		<Hash value={uriOrCid} label="Content identifier" />
	);
}

function SourceText({ cid }: { cid: string }) {
	const text = useContent(cid, unchanged);
	if (text.state === "loading") return <p role="status">Loading its text…</p>;
	if (text.state === "unavailable")
		return <p>Its text could not be fetched and verified.</p>;
	return <blockquote className="evidence-text">{text.value}</blockquote>;
}

type Description = Pick<
	EvidenceItem,
	"uriOrCid" | "sourceClass" | "publishedAt" | "retrievedAt" | "authorStatement"
>;

const NOT_STATED = "Not stated";

export function EvidenceDescription({
	uriOrCid,
	sourceClass,
	publishedAt,
	retrievedAt,
	authorStatement,
}: Description) {
	return (
		<>
			{authorStatement ? <blockquote>{authorStatement}</blockquote> : null}
			<DefinitionList
				compact
				items={[
					{
						term: SOURCE_CLASS,
						detail: sourceClass ? sourceClassLabel(sourceClass) : NOT_STATED,
					},
					{ term: "Source", detail: <EvidenceSource uriOrCid={uriOrCid} /> },
					{ term: "Source published", detail: publishedAt ?? NOT_STATED },
					{ term: "Retrieved", detail: retrievedAt ?? NOT_STATED },
				]}
			/>
		</>
	);
}

function Item({ item }: { item: EvidenceItemDocument }) {
	const readable = isValidCid(item.uriOrCid) && isReadable(item.mimeType);
	return (
		<>
			<p>
				<strong>{item.label}</strong>
			</p>
			{item.quotedPassage ? (
				<>
					<p>
						Passage quoted as concerning the claim
						{item.sourceText &&
							(quotesItsSource(item)
								? ", found in the text below"
								: ", missing from the text below")}
						:
					</p>
					<blockquote className="evidence-text">
						{item.quotedPassage}
					</blockquote>
				</>
			) : null}
			{item.sourceText ? (
				<>
					<p>Text of the source:</p>
					<blockquote className="evidence-text">{item.sourceText}</blockquote>
				</>
			) : readable ? (
				<SourceText cid={item.uriOrCid} />
			) : null}
			<EvidenceDescription {...item} />
		</>
	);
}

/** Shows an evidence document as its author wrote it. Nothing here is checked beyond its bytes and format. */
export function EvidenceDocument({ cid }: { cid: string }) {
	const document = useContent(cid, readEvidenceDocument);
	if (document.state === "loading")
		return <p role="status">Loading the evidence…</p>;
	if (document.state === "unavailable")
		return (
			<p>
				This evidence cannot be shown here: it is unavailable or not in the
				usual format. Its identifier is <Hash full value={cid} />.
			</p>
		);
	if ("label" in document.value) return <Item item={document.value} />;
	return (
		<>
			<blockquote>{document.value.rationale}</blockquote>
			{document.value.counterEvidenceCids.map((counterEvidence) => (
				<EvidenceDocument key={counterEvidence} cid={counterEvidence} />
			))}
		</>
	);
}
