import { type sourceClasses, sourceClassLabel } from "@truth-post/content";
import type { Pool } from "@truth-post/sdk";
import {
	type InputHTMLAttributes,
	type ReactNode,
	useEffect,
	useState,
} from "react";
import {
	ACCEPTED_SOURCES,
	NO_LONGER_RECOMMENDED,
	OWN_WORDS_LABEL,
	QUOTED_PASSAGE,
	SOURCE_CLASS,
	START_A_NEWSPAPER,
	SUPPORTING_SOURCES,
} from "../copy/labels.ts";
import { PLAIN_TEXT } from "../format/mediaType.ts";
import { PARAM, parseId } from "../routes.ts";
import { storageSlot, useRead, useRouter, useShell } from "../shell/index.ts";
import {
	Button,
	Field,
	type FieldProps,
	Notice,
	Section,
} from "../ui/index.ts";
import { stageEvidence } from "./documents.ts";
import { problem } from "./input.ts";

export function Input({
	label,
	hint,
	error,
	required = true,
	identifier = false,
	...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, "className"> &
	Pick<FieldProps, "label" | "hint" | "error"> & {
		/** Whether it takes hexadecimal text, which people compare character by character. */
		identifier?: boolean;
	}) {
	return (
		<Field label={label} hint={hint} error={error}>
			{(control) => (
				<input
					{...input}
					{...control}
					className={identifier ? "identifier" : undefined}
					required={required}
				/>
			)}
		</Field>
	);
}
export function Text({
	label,
	hint,
	name,
	rows = 3,
	initial,
	required = true,
}: {
	label: string;
	hint?: ReactNode;
	name: string;
	rows?: number;
	initial?: string;
	required?: boolean;
}) {
	return (
		<Field label={label} hint={hint}>
			{(control) => (
				<textarea
					{...control}
					rows={rows}
					name={name}
					required={required}
					defaultValue={initial}
				/>
			)}
		</Field>
	);
}

const lastChosenPool = (deploymentId: string) =>
	storageSlot("localStorage", `pool.${deploymentId}`);

export function PoolPicker({
	query,
	children,
}: {
	query: URLSearchParams;
	children: (pool: Pool) => ReactNode;
}) {
	const { config } = useShell();
	const pools = useRead(
		(source) => source.getPools(config.deploymentId),
		[config.deploymentId],
	);
	const { location, navigate } = useRouter();
	const lastChosen = lastChosenPool(config.deploymentId);
	const named = query.get(PARAM.pool);
	const wanted = named ?? lastChosen.read();
	const offered = pools.state === "ok" ? pools.data : [];
	const selected =
		wanted === null
			? offered[0]
			: offered.find((p) => p.poolId === parseId(wanted));
	const open = (next: string) => {
		const search = new URLSearchParams(query);
		search.set(PARAM.pool, next);
		navigate(`${location.pathname}?${search}`, { replace: true });
	};
	const choose = (next: string) => {
		lastChosen.write(next);
		open(next);
	};
	useEffect(() => {
		if (named === null && selected) open(String(selected.poolId));
	});
	if (pools.state === "loading")
		return <p role="status">Loading newspapers…</p>;
	if (pools.state === "error")
		return <p role="alert">{problem(pools.error)}</p>;
	if (!pools.data.length)
		return (
			<Notice tone="info" title="No newspapers yet">
				{START_A_NEWSPAPER} before continuing.
			</Notice>
		);
	return (
		<>
			<Field
				label="Newspaper"
				hint="Changing the newspaper starts a new form under different rules."
			>
				{(control) => (
					<select
						{...control}
						value={selected?.poolId.toString() ?? ""}
						onChange={(e) => choose(e.currentTarget.value)}
					>
						{!selected && (
							<option value="" disabled>
								Choose an existing newspaper
							</option>
						)}
						{pools.data.map((pool) => (
							<option value={String(pool.poolId)} key={String(pool.poolId)}>
								{pool.name} · #{String(pool.poolId)}
								{pool.status === "Deprecated"
									? ` · ${NO_LONGER_RECOMMENDED}`
									: ""}
							</option>
						))}
					</select>
				)}
			</Field>
			{selected ? (
				<div key={String(selected.poolId)}>{children(selected)}</div>
			) : (
				<p role="alert">This newspaper was not found.</p>
			)}
		</>
	);
}

export const MINIMUM_ROWS = 1;

export function Repeater({
	title,
	intro,
	add,
	initialRows = MINIMUM_ROWS,
	children,
}: {
	title: string;
	intro: ReactNode;
	add: string;
	initialRows?: number;
	children: (index: number) => ReactNode;
}) {
	const [count, setCount] = useState(initialRows);
	return (
		<Section title={title}>
			<p>{intro}</p>
			{Array.from({ length: count }, (_, i) => children(i))}
			<div className="cluster">
				<Button onClick={() => setCount(count + 1)}>{add}</Button>
				{count > MINIMUM_ROWS && (
					<Button variant="quiet" onClick={() => setCount(count - 1)}>
						Remove last
					</Button>
				)}
			</div>
		</Section>
	);
}

export const EVIDENCE_TITLE = "evidenceTitle";
const evidenceFields = {
	title: EVIDENCE_TITLE,
	source: "sourceClass",
	text: "evidenceText",
	quote: "quotedPassage",
	file: "evidenceFile",
	published: "sourcePublished",
};

const firstEvidenceRow = 0;

type SourceClasses = ReturnType<typeof sourceClasses> | "loading" | undefined;

const OWN_WORDS = "own-words";

function SourceClassField({
	label,
	classes,
	offerOwnWords,
}: {
	label: string;
	classes: SourceClasses;
	offerOwnWords: boolean;
}) {
	const reading = classes === "loading";
	const { accepted = [], supporting = [] } = reading ? {} : (classes ?? {});
	const groups = [
		[ACCEPTED_SOURCES, accepted],
		[SUPPORTING_SOURCES, supporting],
	] as const;
	const listed = groups.flatMap(([, names]) => names);
	if (listed.length === 0 && !reading)
		return <Input label={label} name={evidenceFields.source} />;
	return (
		<Field
			label={label}
			hint="What the source itself is. Court jurors see this next to your evidence, and a wrong choice misleads them."
		>
			{(control) => (
				<select
					{...control}
					name={evidenceFields.source}
					required
					defaultValue=""
				>
					<option value="" disabled>
						{reading
							? "Reading the newspaper’s policy…"
							: "Choose what this is"}
					</option>
					{offerOwnWords && !reading && !listed.includes(OWN_WORDS) && (
						<option value={OWN_WORDS}>{OWN_WORDS_LABEL}</option>
					)}
					{groups.map(
						([group, names]) =>
							names.length > 0 && (
								<optgroup key={group} label={group}>
									{names.map((name) => (
										<option key={name} value={name}>
											{sourceClassLabel(name)}
										</option>
									))}
								</optgroup>
							),
					)}
				</select>
			)}
		</Field>
	);
}

/** The source class is free text where `classes` holds none, and cannot be given while they load. */
export function EvidenceFields({
	classes,
	offerOwnWords = false,
	index = firstEvidenceRow,
}: {
	classes: SourceClasses;
	offerOwnWords?: boolean;
	index?: number;
}) {
	const suffix = index === firstEvidenceRow ? "" : ` ${index + 1}`;
	return (
		<div>
			<Input label={`Evidence title${suffix}`} name={evidenceFields.title} />
			<SourceClassField
				label={`${SOURCE_CLASS}${suffix}`}
				classes={classes}
				offerOwnWords={offerOwnWords}
			/>
			<Text
				label={`Evidence text${suffix}`}
				name={evidenceFields.text}
				required={false}
				hint="Enter the original evidence or attach one file. Text appears on the claim's page; other files can be fetched by their identifier. The current time is recorded as the time of retrieval."
			/>
			<Input
				label={`Evidence file${suffix}`}
				name={evidenceFields.file}
				type="file"
				required={false}
			/>
			<Text
				label={`${QUOTED_PASSAGE}${suffix}`}
				name={evidenceFields.quote}
				required={false}
				hint="Copy word for word the passage of this source that concerns the claim. The newspaper's evidence policy says when you need one."
			/>
			<Input
				label={`Source publication time${suffix}`}
				name={evidenceFields.published}
				type="datetime-local"
				required={false}
				hint="Local time. Leave blank only for material you are publishing now."
			/>
		</div>
	);
}

export async function attachments(
	data: FormData,
	claimId?: bigint,
	challengeId?: bigint,
) {
	const now = new Date().toISOString();
	const field = (name: string, index: number) =>
		String(data.getAll(name)[index] ?? "").trim();
	return Promise.all(
		data.getAll(evidenceFields.title).map(async (title, i) => {
			const file = data.getAll(evidenceFields.file)[i];
			const upload = file instanceof File && file.name ? file : undefined;
			const text = field(evidenceFields.text, i);
			if (Boolean(upload) === Boolean(text))
				throw new Error(
					`Evidence ${i + 1}: provide either text or a file, not both.`,
				);
			const published = field(evidenceFields.published, i);
			const quotedPassage = field(evidenceFields.quote, i);
			return stageEvidence({
				label: String(title).trim(),
				sourceClass: field(evidenceFields.source, i)
					.toLowerCase()
					.replaceAll(" ", "-"),
				bytes: upload
					? new Uint8Array(await upload.arrayBuffer())
					: new TextEncoder().encode(text),
				mimeType: upload
					? upload.type || "application/octet-stream"
					: PLAIN_TEXT,
				publishedAt: published ? new Date(published).toISOString() : now,
				retrievedAt: now,
				...(claimId === undefined ? {} : { claimId: String(claimId) }),
				challengeId: challengeId?.toString() ?? null,
				authorStatement: null,
				...(quotedPassage ? { quotedPassage } : {}),
			});
		}),
	);
}

export async function singleEvidence(
	data: FormData,
	claimId: bigint,
	challengeId?: bigint,
) {
	const [item, extra] = await attachments(data, claimId, challengeId);
	if (!item || extra) throw new Error("Attach exactly one evidence item.");
	return item;
}
