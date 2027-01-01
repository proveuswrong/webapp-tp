import path from "node:path";
import type { DeploymentProfile } from "@truth-post/sdk";
import { type SeedManifest, seedScenario } from "../seed/index.ts";
import {
	ALL_STACK_CHECKOUT_KEYS,
	DEV_PATHS,
	JUROR_GATEWAY_URL,
	requireCheckoutDirs,
	resolveStackPorts,
	resolveStackUrls,
	STACK_HOST,
	type StackPorts,
	type StackUrls,
} from "../stack-config.ts";
import { assertPortsFree } from "./ports.ts";
import {
	createProcessSupervisor,
	type HandledSignal,
	type ProcessSupervisor,
} from "./process-manager.ts";
import { getChainId } from "./rpc.ts";
import {
	type DeploymentRecord,
	readDeploymentRecord,
	writeRuntimeConfigFromDeployment,
} from "./runtime-config.ts";
import {
	deployProtocol,
	publishPolicyFixturesToGateways,
	resolveRepoRoot,
	SERVICE_NAMES,
	startAnvilChain,
	startGateways,
	startIndexers,
	startWebApp,
} from "./services.ts";

export interface LocalStackToggleOptions {
	readonly seed: boolean;
	readonly startIndexers: boolean;
	readonly startWeb: boolean;
}

export const DEFAULT_LOCAL_STACK_OPTIONS: LocalStackToggleOptions = {
	seed: true,
	startIndexers: true,
	startWeb: true,
};

/** A deployment on a chain this stack does not run, such as a public test network. */
export interface ExistingDeployment {
	readonly deploymentPath: string;
	readonly rpcUrl: string;
}

/** Public endpoints limit how often one address may ask. */
const EXISTING_CHAIN_POLL_INTERVAL_MS = 3_000;

/** An indexer answers only once it has read every block since the deployment. */
const EXISTING_CHAIN_READY_TIMEOUT_MS = 600_000;

export interface StartLocalStackOptions
	extends Partial<LocalStackToggleOptions> {
	/** Read this deployment instead of starting a chain, deploying and seeding. */
	readonly existing?: ExistingDeployment;
	readonly repoRoot?: string;
	readonly ports?: StackPorts;
	readonly host?: string;
	readonly profile?: DeploymentProfile;
	readonly stateDir?: string;
	readonly logsDir?: string;
	readonly deploymentFile?: string;
	readonly deploymentPath?: string;
	readonly runtimeConfigPath?: string;
	readonly gatewayStores?: readonly [string, string];
	readonly pinningServiceFiles?: readonly string[];
	readonly indexerDataDirs?: readonly [string, string];
	readonly contractsDir?: string;
	readonly indexerDir?: string;
	readonly installSignals?: boolean;
	readonly readyTimeoutMs?: number;
	readonly onSignal?: (signal: HandledSignal) => void;
}

export interface LocalStackHandle {
	readonly ports: StackPorts;
	readonly urls: StackUrls;
	readonly deployment: DeploymentRecord;
	readonly deploymentPath: string;
	readonly runtimeConfigPath: string;
	readonly logsDir: string;
	readonly seedManifest: SeedManifest | null;
	readonly supervisor: ProcessSupervisor;
	stop(): Promise<void>;
}

async function readExistingDeployment({
	deploymentPath,
	rpcUrl,
}: ExistingDeployment) {
	const [deployment, chainId] = await Promise.all([
		readDeploymentRecord(deploymentPath),
		getChainId(rpcUrl),
	]);
	if (chainId !== deployment.chainId) {
		throw new Error(
			`The deployment is on chain ${deployment.chainId}, but the endpoint serves chain ${chainId}.`,
		);
	}
	return { deployment, deploymentPath };
}

/**
 * Starts the local Truth Post stack in dependency order and checks every
 * required port before spawning children. If any startup step fails, teardown
 * is attempted for all started process groups before rethrowing (combining any
 * teardown error in an AggregateError).
 */
export async function startLocalStack(
	options: StartLocalStackOptions = {},
): Promise<LocalStackHandle> {
	const repoRoot = options.repoRoot ?? resolveRepoRoot();
	const host = options.host ?? STACK_HOST;
	const ports = options.ports ?? resolveStackPorts(process.env);
	const { existing, pinningServiceFiles = [] } = options;
	const localUrls = resolveStackUrls(ports, host);
	const urls = existing ? { ...localUrls, rpc: existing.rpcUrl } : localUrls;
	const devPath = (relative: string) =>
		existing
			? path.join(
					repoRoot,
					DEV_PATHS.existing,
					path.relative(DEV_PATHS.root, relative),
				)
			: path.join(repoRoot, relative);
	const stateDir = options.stateDir ?? devPath(DEV_PATHS.stateDir);
	const logsDir = options.logsDir ?? devPath(DEV_PATHS.logsDir);
	const runtimeConfigPath =
		options.runtimeConfigPath ?? devPath(DEV_PATHS.runtimeConfig);
	const gatewayStores =
		options.gatewayStores ??
		(existing
			? ([
					devPath(DEV_PATHS.gatewayPrimaryStore),
					devPath(DEV_PATHS.gatewaySecondaryStore),
				] as const)
			: undefined);
	const indexerDataDirs =
		options.indexerDataDirs ??
		(existing
			? ([
					devPath(DEV_PATHS.indexerPrimaryStore),
					devPath(DEV_PATHS.indexerSecondaryStore),
				] as const)
			: undefined);
	const resolvedDeploymentPath =
		options.deploymentPath ??
		(options.deploymentFile === undefined && options.stateDir !== undefined
			? path.join(stateDir, path.basename(DEV_PATHS.deployment))
			: undefined);
	const shouldSeed =
		!existing && (options.seed ?? DEFAULT_LOCAL_STACK_OPTIONS.seed);
	const shouldStartIndexers =
		options.startIndexers ?? DEFAULT_LOCAL_STACK_OPTIONS.startIndexers;
	const shouldStartWeb =
		options.startWeb ?? DEFAULT_LOCAL_STACK_OPTIONS.startWeb;

	const resolvedCheckouts = shouldStartIndexers
		? requireCheckoutDirs(repoRoot, ALL_STACK_CHECKOUT_KEYS, {
				contractsDir: options.contractsDir,
				indexerDir: options.indexerDir,
			})
		: {
				...requireCheckoutDirs(repoRoot, ["contractsDir"], {
					contractsDir: options.contractsDir,
				}),
				indexerDir: undefined,
			};
	const { contractsDir, indexerDir } = resolvedCheckouts;

	const requiredPorts: Array<{ readonly name: string; readonly port: number }> =
		[
			{ name: SERVICE_NAMES.gatewayPrimary, port: ports.gatewayPrimary },
			{ name: SERVICE_NAMES.gatewaySecondary, port: ports.gatewaySecondary },
		];
	if (!existing) {
		requiredPorts.push({ name: SERVICE_NAMES.chain, port: ports.chain });
	}
	if (shouldStartIndexers) {
		requiredPorts.push(
			{ name: SERVICE_NAMES.indexerPrimary, port: ports.indexerPrimary },
			{ name: SERVICE_NAMES.indexerSecondary, port: ports.indexerSecondary },
		);
	}
	if (shouldStartWeb) {
		requiredPorts.push({ name: SERVICE_NAMES.web, port: ports.web });
	}
	await assertPortsFree(requiredPorts, host);

	const supervisor = createProcessSupervisor({ stateDir, logsDir });
	const removeSignals = options.installSignals
		? supervisor.installSignalHandlers(options.onSignal)
		: null;

	const readyTimeoutMs =
		options.readyTimeoutMs ??
		(existing ? EXISTING_CHAIN_READY_TIMEOUT_MS : undefined);
	const readyTimeoutOption =
		readyTimeoutMs !== undefined ? { readyTimeoutMs } : {};

	try {
		const deployLocally = async () => {
			await startAnvilChain({
				supervisor,
				port: ports.chain,
				host,
				...readyTimeoutOption,
			});
			return deployProtocol({
				repoRoot,
				rpcUrl: urls.rpc,
				contractsDir,
				...(options.profile !== undefined ? { profile: options.profile } : {}),
				...(options.deploymentFile !== undefined
					? { deploymentFile: options.deploymentFile }
					: {}),
				...(resolvedDeploymentPath !== undefined
					? { deploymentPath: resolvedDeploymentPath }
					: {}),
			});
		};
		const { deployment, deploymentPath } = existing
			? await readExistingDeployment(existing)
			: await deployLocally();

		await startGateways({
			supervisor,
			repoRoot,
			ports,
			host,
			enableFaultSwitches: true,
			...(gatewayStores ? { stores: gatewayStores } : {}),
			pinningServiceFiles,
			...readyTimeoutOption,
		});

		let seedManifest: SeedManifest | null = null;
		if (shouldSeed) {
			seedManifest = await seedScenario({
				repoRoot,
				deployment,
				urls,
				contractsDir,
			});
		} else {
			await publishPolicyFixturesToGateways(repoRoot, urls, contractsDir);
		}

		if (shouldStartIndexers && indexerDir !== undefined) {
			await startIndexers({
				supervisor,
				repoRoot,
				ports,
				rpcUrl: urls.rpc,
				deploymentPath,
				gatewayUrls: urls.gateways,
				indexerDir,
				host,
				corsOrigin: urls.web,
				enableFaultSwitches: true,
				...(indexerDataDirs ? { dataDirs: indexerDataDirs } : {}),
				...(existing
					? { pollIntervalMs: EXISTING_CHAIN_POLL_INTERVAL_MS }
					: {}),
				...readyTimeoutOption,
			});
		}

		await writeRuntimeConfigFromDeployment({
			deploymentPath,
			outputPath: runtimeConfigPath,
			urls,
			publicGatewayUrl:
				pinningServiceFiles.length > 0 ? JUROR_GATEWAY_URL : undefined,
		});

		if (shouldStartWeb) {
			await startWebApp({
				supervisor,
				repoRoot,
				port: ports.web,
				runtimeConfigPath,
				host,
				...readyTimeoutOption,
			});
		}

		let stopPromise: Promise<void> | null = null;
		return {
			ports,
			urls,
			deployment,
			deploymentPath,
			runtimeConfigPath,
			logsDir,
			seedManifest,
			supervisor,
			stop() {
				stopPromise ??= (async () => {
					try {
						await supervisor.stopAll();
					} finally {
						removeSignals?.();
					}
				})();
				return stopPromise;
			},
		};
	} catch (error) {
		let teardownError: unknown;
		try {
			await supervisor.stopAll();
		} catch (stopError) {
			teardownError = stopError;
		} finally {
			removeSignals?.();
		}
		if (teardownError !== undefined) {
			throw new AggregateError(
				[error, teardownError],
				"Local stack startup failed and cleanup also failed",
			);
		}
		throw error;
	}
}
