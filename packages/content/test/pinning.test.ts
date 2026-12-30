import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createGatewayServer } from "../src/gateway.ts";
import { cidFromBytes, createContentClient } from "../src/index.ts";
import {
	MAX_PUBLIC_DOCUMENT_BYTES,
	type PinningService,
	readPinningService,
} from "../src/pinning.ts";
import { GATEWAY_ENDPOINT_METHODS, GATEWAY_ROUTES } from "../src/protocol.ts";

const TOKEN = "test-token";
const UNREADABLE = "";
const HTTP = { ok: 200, unauthorized: 401, badGateway: 502, unavailable: 503 };
const DOCUMENT = new TextEncoder().encode("a policy every juror can read");
const DOCUMENT_TOO_LARGE = new Uint8Array(MAX_PUBLIC_DOCUMENT_BYTES + 1);

describe("Publishing through public pinning services", () => {
	let root: string;
	let service: Server;
	let endpoint: string;
	let answer: (cid: string) => { status: number; cid: string };
	let received: { path: string; form: FormData }[];

	before(async () => {
		root = await mkdtemp(join(tmpdir(), "truth-post-pinning-"));
		service = createServer(async (req, res) => {
			const chunks: Buffer[] = [];
			for await (const chunk of req) chunks.push(chunk as Buffer);
			const form = await new Response(Buffer.concat(chunks), {
				headers: { "content-type": req.headers["content-type"] ?? "" },
			}).formData();
			received.push({ path: req.url ?? "", form });
			const file = form.get("file") as File;
			const bytes = new Uint8Array(await file.arrayBuffer());
			const authorized = req.headers.authorization === `Bearer ${TOKEN}`;
			const { status, cid } = answer(await cidFromBytes(bytes));
			res.statusCode = authorized ? status : HTTP.unauthorized;
			res.end(
				cid === UNREADABLE
					? TOKEN
					: JSON.stringify(
							req.url?.startsWith("/v3") ? { data: { cid } } : { Hash: cid },
						),
			);
		});
		await new Promise<void>((done) => service.listen(0, "127.0.0.1", done));
		endpoint = `http://127.0.0.1:${(service.address() as AddressInfo).port}`;
	});

	after(async () => {
		service.close();
		await rm(root, { recursive: true, force: true });
	});

	async function withGateway<T>(
		pinningService: PinningService,
		use: (baseUrl: string) => Promise<T>,
	) {
		received = [];
		const gateway = await createGatewayServer({
			port: 0,
			storeDir: join(root, crypto.randomUUID()),
			gatewayId: "public",
			pinningService,
		});
		try {
			return await use(gateway.baseUrl);
		} finally {
			await gateway.close();
		}
	}

	const publish = (service: PinningService, bytes: Uint8Array = DOCUMENT) =>
		withGateway(service, (baseUrl) =>
			createContentClient({
				gateways: [{ id: "public", baseUrl }],
				minRedundancyPins: 1,
			}).publishBytes(bytes),
		);

	it("confirms a document only once either kind of service holds it under the same identifier", async () => {
		answer = (cid) => ({ status: HTTP.ok, cid });
		const pinata = { kind: "pinata", endpoint, token: TOKEN } as const;
		assert.equal((await publish(pinata)).meetsRedundancyTarget, true);
		assert.equal(received[0]?.path, "/v3/files");
		assert.equal(received[0]?.form.get("network"), "public");
		assert.equal(
			(await publish({ ...pinata, kind: "ipfs-rpc" })).meetsRedundancyTarget,
			true,
		);
		assert.match(received[0]?.path ?? "", /^\/api\/v0\/add\?cid-version=1/);
	});

	it("counts two gateways that front one service as one pin", async () => {
		received = [];
		answer = (cid) => ({ status: HTTP.ok, cid });
		const gateways = await Promise.all(
			[
				["one", endpoint],
				["two", endpoint.replace("127.0.0.1", "127.0.0.1.")],
			].map(([gatewayId = "", host = ""]) =>
				createGatewayServer({
					port: 0,
					storeDir: join(root, gatewayId),
					gatewayId,
					pinningService: { kind: "pinata", endpoint: host, token: TOKEN },
				}),
			),
		);
		try {
			const result = await createContentClient({
				gateways: gateways.map(({ gatewayId: id, baseUrl }) => ({
					id,
					baseUrl,
				})),
			}).publishBytes(DOCUMENT);
			assert.equal(result.pinnedBy.length, 2);
			assert.equal(result.meetsRedundancyTarget, false);
		} finally {
			await Promise.all(gateways.map((gateway) => gateway.close()));
		}
	});

	it("reports a mismatched identifier, a refusal or a file too large as not published", async () => {
		const pinata = { kind: "pinata", endpoint, token: TOKEN } as const;
		const failure = async (...args: Parameters<typeof publish>) => {
			const { meetsRedundancyTarget, failed } = await publish(...args);
			assert.equal(meetsRedundancyTarget, false);
			assert.equal(failed.length, 1);
		};
		answer = () => ({ status: HTTP.ok, cid: "bafkreianother" });
		await failure(pinata);
		answer = (cid) => ({ status: HTTP.unavailable, cid });
		await failure(pinata);
		answer = (cid) => ({ status: HTTP.ok, cid });
		await failure({ ...pinata, token: "wrong" });
		const refused = await withGateway(pinata, async (baseUrl) => {
			const client = createContentClient({
				gateways: [{ id: "public", baseUrl }],
			});
			await client.publishBytes(DOCUMENT_TOO_LARGE);
			return client.checkHealth();
		});
		assert.equal(refused[0]?.pinCount, 0);
		await failure(pinata, DOCUMENT_TOO_LARGE);
		assert.equal(received.length, 0);
	});

	it("never repeats the token when a service echoes it or it cannot be sent", async () => {
		const unsendable = `${TOKEN}\n${TOKEN}`;
		for (const [echoed, token] of [
			[TOKEN, TOKEN],
			[UNREADABLE, TOKEN],
			[TOKEN, unsendable],
		] as const) {
			answer = () => ({ status: HTTP.ok, cid: echoed });
			const service = { kind: "pinata", endpoint, token } as const;
			const response = await withGateway(service, (baseUrl) =>
				fetch(`${baseUrl}${GATEWAY_ROUTES.blobsPath}`, {
					method: GATEWAY_ENDPOINT_METHODS.uploadBlob,
					body: DOCUMENT,
				}),
			);
			assert.equal(response.status, HTTP.badGateway);
			assert.doesNotMatch(await response.text(), new RegExp(TOKEN));
		}
	});

	it("reads a service from its file and names a wrong or missing field without showing the token", async () => {
		const file = join(root, "service.json");
		const pinata = { kind: "pinata", endpoint, token: TOKEN };
		await writeFile(file, JSON.stringify(pinata));
		assert.deepEqual(await readPinningService(file), pinata);
		await writeFile(file, TOKEN);
		await assert.rejects(
			readPinningService(file),
			({ message }: Error) => !message.includes(TOKEN),
		);
		for (const [field, wrong] of [
			["kind", "other"],
			["endpoint", undefined],
		] as const) {
			await writeFile(file, JSON.stringify({ ...pinata, [field]: wrong }));
			await assert.rejects(
				readPinningService(file),
				({ message }: Error) =>
					message.includes(field) && !message.includes(TOKEN),
			);
		}
	});
});
