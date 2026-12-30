import { JSON_INDENT } from "./lib/json-file.ts";
import { resolveRepoRoot, runCliMain } from "./lib/services.ts";
import {
	DEFAULT_LOCAL_STACK_OPTIONS,
	type ExistingDeployment,
	type LocalStackToggleOptions,
	startLocalStack,
} from "./lib/stack-runner.ts";
import { runReset } from "./reset.ts";
import { resolveStackUrls, STACK_PORTS } from "./stack-config.ts";

export interface DevCliOptions extends LocalStackToggleOptions {
	readonly reset: boolean;
	readonly once: boolean;
	readonly existing?: ExistingDeployment;
	readonly pinningServiceFiles?: readonly string[];
}

const DEFAULT_DEV_OPTIONS: DevCliOptions = {
	...DEFAULT_LOCAL_STACK_OPTIONS,
	reset: false,
	once: false,
};

const DEV_FLAG_HANDLERS = new Map<
	string,
	(options: DevCliOptions) => DevCliOptions
>([
	["--no-seed", (options) => ({ ...options, seed: false })],
	["--no-indexers", (options) => ({ ...options, startIndexers: false })],
	["--no-web", (options) => ({ ...options, startWeb: false })],
	["--reset", (options) => ({ ...options, reset: true })],
	["--once", (options) => ({ ...options, once: true })],
]);

const EXISTING_FLAGS = {
	"--deployment": "deploymentPath",
	"--rpc-url": "rpcUrl",
} as const;
const isExistingFlag = (arg: string): arg is keyof typeof EXISTING_FLAGS =>
	Object.hasOwn(EXISTING_FLAGS, arg);

const PINNING_FLAG = "--pinning-service";
const GATEWAY_COUNT = resolveStackUrls(STACK_PORTS).gateways.length;

const VALID_FLAGS_TEXT = [
	...DEV_FLAG_HANDLERS.keys(),
	...Object.keys(EXISTING_FLAGS),
	PINNING_FLAG,
].join(", ");

export function parseDevCliArgs(argv: readonly string[]): DevCliOptions {
	let options = DEFAULT_DEV_OPTIONS;
	const existing: Partial<ExistingDeployment> = {};
	const rest = [...argv];
	for (let arg = rest.shift(); arg !== undefined; arg = rest.shift()) {
		if (isExistingFlag(arg) || arg === PINNING_FLAG) {
			const value = rest.shift();
			if (!value || value.startsWith("-"))
				throw new Error(`Missing value for ${arg}.`);
			if (arg === PINNING_FLAG) {
				const pinningServiceFiles = [
					...(options.pinningServiceFiles ?? []),
					value,
				];
				if (pinningServiceFiles.length > GATEWAY_COUNT)
					throw new Error(`${PINNING_FLAG} can be given once per gateway.`);
				options = { ...options, pinningServiceFiles };
			} else Object.assign(existing, { [EXISTING_FLAGS[arg]]: value });
			continue;
		}
		const apply = DEV_FLAG_HANDLERS.get(arg);
		if (apply === undefined) {
			throw new Error(
				`Unknown flag "${arg}". Supported flags: ${VALID_FLAGS_TEXT}.`,
			);
		}
		options = apply(options);
	}
	const { deploymentPath, rpcUrl } = existing;
	if (deploymentPath === undefined && rpcUrl === undefined) return options;
	if (deploymentPath === undefined || rpcUrl === undefined || options.reset) {
		throw new Error(
			`${Object.keys(EXISTING_FLAGS).join(" and ")} go together, and without a reset of the local state.`,
		);
	}
	return { ...options, existing: { deploymentPath, rpcUrl } };
}

async function main(): Promise<void> {
	const options = parseDevCliArgs(process.argv.slice(2));
	const repoRoot = resolveRepoRoot();
	if (options.reset) {
		await runReset(repoRoot);
	}

	const stack = await startLocalStack({
		repoRoot,
		seed: options.seed,
		startIndexers: options.startIndexers,
		startWeb: options.startWeb,
		...(options.existing ? { existing: options.existing } : {}),
		...(options.pinningServiceFiles
			? { pinningServiceFiles: options.pinningServiceFiles }
			: {}),
		installSignals: !options.once,
		onSignal(signal) {
			process.stderr.write(`Received ${signal}; stopping local stack...\n`);
		},
	});

	process.stdout.write(
		`${JSON.stringify(
			{
				deploymentId: stack.deployment.deploymentId,
				urls: stack.urls,
				logsDir: stack.logsDir,
				seededClaims: stack.seedManifest
					? Object.keys(stack.seedManifest.claimIds).length
					: 0,
			},
			null,
			JSON_INDENT,
		)}\n`,
	);

	if (options.once) {
		await stack.stop();
		return;
	}

	await new Promise<void>(() => undefined);
}

runCliMain(import.meta.url, main);
