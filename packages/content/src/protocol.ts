export const GATEWAY_METHODS = {
	get: "GET",
	head: "HEAD",
	post: "POST",
	put: "PUT",
	options: "OPTIONS",
} as const;

const IPFS_BASE_PATH = "/ipfs";

export const GATEWAY_ROUTES = {
	ipfsPrefix: `${IPFS_BASE_PATH}/`,
	blobsPath: "/blobs",
	ipfsUploadPath: IPFS_BASE_PATH,
	healthPath: "/health",
	pinsPath: "/pins",
	faultsPath: "/admin/faults",
	legacyFaultsPath: "/_faults",
	expectedCidQueryParam: "expectedCid",
} as const;

export const GATEWAY_UPLOAD_PATHS: readonly string[] = [
	GATEWAY_ROUTES.blobsPath,
	GATEWAY_ROUTES.ipfsUploadPath,
];

export const GATEWAY_ENDPOINT_METHODS = {
	readBlob: GATEWAY_METHODS.get,
	uploadBlob: GATEWAY_METHODS.post,
	health: GATEWAY_METHODS.get,
} as const;

/** How long a gateway waits for the public service it fronts. */
export const PINNING_TIMEOUT_MS = 30_000;

export const GATEWAY_BLOB_CONTENT_TYPE = "application/octet-stream";

export interface GatewayHealthResponse {
	ok: boolean;
	gatewayId: string;
	pinCount: number;
}

export interface GatewayBlobUploadResponse {
	cid: string;
	contentHash: string;
	size: number;
	gatewayId: string;
	storeId?: string;
	/** Host name of the public service that also holds the blob; gateways that share it are one pin. */
	publicService?: string;
}
