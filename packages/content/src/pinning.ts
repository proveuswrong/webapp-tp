import { readFile } from "node:fs/promises";
import { CID_VERSION } from "./cid.ts";
import { PINNING_TIMEOUT_MS } from "./protocol.ts";
import { type Infer, s, validate } from "./schema.ts";

const BYTES_PER_KIB = 1024;
const MAX_PUBLIC_DOCUMENT_KIB = 256;
/** Services split larger files into blocks, which gives them another identifier. */
export const MAX_PUBLIC_DOCUMENT_BYTES =
	MAX_PUBLIC_DOCUMENT_KIB * BYTES_PER_KIB;

const UPLOADS = {
	pinata: {
		path: "/v3/files",
		fields: { network: "public", cid_version: `v${CID_VERSION}` },
		readCid: (body: unknown) =>
			(body as { data?: { cid?: unknown } }).data?.cid,
	},
	"ipfs-rpc": {
		path: `/api/v0/add?cid-version=${CID_VERSION}&raw-leaves=true&pin=true`,
		fields: {},
		readCid: (body: unknown) => (body as { Hash?: unknown }).Hash,
	},
};
type ServiceKind = keyof typeof UPLOADS;

const PinningServiceSchema = s.object({
	kind: s.oneOf(Object.keys(UPLOADS) as ServiceKind[]),
	endpoint: s.string(),
	token: s.string(),
});

/**
 * A service that keeps files on public IPFS: Pinata's upload interface, or the interface of IPFS nodes, which
 * Filebase and others offer. `token` is a secret, sent to `endpoint` only.
 */
export type PinningService = Infer<typeof PinningServiceSchema>;

export async function readPinningService(
	file: string,
): Promise<PinningService> {
	const text = await readFile(file, "utf8");
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error(`Invalid pinning service in ${file}: not JSON`);
	}
	const checked = validate(PinningServiceSchema, parsed);
	if (!checked.ok) {
		const fields = checked.issues.map(({ path }) => path).join(", ");
		throw new Error(`Invalid pinning service in ${file}: ${fields}`);
	}
	return checked.value;
}

/** One name for each service: gateways that share it hold one public copy between them. */
export const serviceName = ({ endpoint }: PinningService) =>
	new URL(endpoint).hostname.replace(/\.$/, "");

/** Puts a document on public IPFS. Resolves only once the service holds it under exactly `cid`. */
export async function pinPublicly(
	{ kind, endpoint, token }: PinningService,
	cid: string,
	bytes: Uint8Array,
): Promise<void> {
	if (bytes.byteLength > MAX_PUBLIC_DOCUMENT_BYTES) {
		throw new Error(
			`Documents over ${MAX_PUBLIC_DOCUMENT_KIB} KiB cannot be published`,
		);
	}
	const { path, fields, readCid } = UPLOADS[kind];
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	body.set("file", new Blob([new Uint8Array(bytes)]), cid);
	const response = await fetch(new URL(path, endpoint), {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
		body,
		redirect: "error",
		signal: AbortSignal.timeout(PINNING_TIMEOUT_MS),
	}).catch(() => {
		throw new Error("Pinning service could not be reached");
	});
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error(`Pinning service answered HTTP ${response.status}`);
	}
	const answer: unknown = await response.json().catch(() => null);
	if (answer === null || readCid(answer) !== cid) {
		throw new Error("Pinning service did not confirm the same identifier");
	}
}
