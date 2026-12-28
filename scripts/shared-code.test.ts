import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { promisify } from "node:util";
import { resolveRepoRoot } from "./lib/services.ts";
import {
	committedSharedTrees,
	readOriginHead,
	readSharedCodeRecord,
	resolveOriginRoot,
	stagedSharedTrees,
	syncSharedCode,
	unstagedSharedChanges,
} from "./shared-code.ts";
import { STACK_CHECKOUT_ENV_VARS } from "./stack-config.ts";

const run = promisify(execFile);
const repoRoot = resolveRepoRoot();
const originRoot = await resolveOriginRoot();
const fixtureRoots: string[] = [];
const EXECUTABLE = 0o755;
const INDEXER_PACKAGE = { "packages/indexer/package.json": "{}" };

async function git(root: string, args: readonly string[]): Promise<string> {
	const { stdout } = await run("git", ["-C", root, ...args]);
	return stdout.trim();
}

async function write(root: string, file: string, text: string): Promise<void> {
	const target = path.join(root, file);
	await fsp.mkdir(path.dirname(target), { recursive: true });
	await fsp.writeFile(target, text);
}

async function read(root: string, file: string): Promise<string> {
	return fsp.readFile(path.join(root, file), "utf8");
}

async function fixtureCheckout(
	files: Readonly<Record<string, string>>,
	prepare: (root: string) => Promise<void> = async () => {},
): Promise<string> {
	const root = await fsp.realpath(
		await fsp.mkdtemp(path.join(os.tmpdir(), "shared-code-")),
	);
	fixtureRoots.push(root);
	await git(root, ["init", "--quiet"]);
	for (const [file, text] of Object.entries(files)) {
		await write(root, file, text);
	}
	await prepare(root);
	await git(root, ["add", "--all"]);
	const tree = await git(root, ["write-tree"]);
	const commit = await git(root, [
		"-c",
		"user.name=fixture",
		"-c",
		"user.email=fixture@example.invalid",
		"commit-tree",
		tree,
		"-m",
		"fixture",
	]);
	await git(root, ["update-ref", "HEAD", commit]);
	return root;
}

after(async () => {
	for (const root of fixtureRoots) {
		await fsp.rm(root, { recursive: true, force: true });
	}
});

describe("shared packages copied from the indexer repository", () => {
	it("are staged and present exactly as recorded when they were copied", async () => {
		const record = await readSharedCodeRecord(repoRoot);
		assert.deepEqual(await stagedSharedTrees(repoRoot), record.trees);
		assert.deepEqual(await unstagedSharedChanges(repoRoot), []);
	});

	it("match their origin checkout", {
		skip:
			originRoot === undefined
				? `no indexer checkout; set ${STACK_CHECKOUT_ENV_VARS.indexerDir} to compare with the origin`
				: false,
	}, async () => {
		assert.ok(originRoot);
		const record = await readSharedCodeRecord(repoRoot);
		const head = await readOriginHead(repoRoot, originRoot);
		assert.deepEqual(head.trees, record.trees);
	});
});

describe("renewing the copy", () => {
	it("takes the origin's committed packages, modes included, and records its commit", async () => {
		const origin = await fixtureCheckout(
			{
				...INDEXER_PACKAGE,
				"packages/sdk/kept.ts": "origin",
				"packages/sdk/tool.sh": "#!/bin/sh\n",
				"packages/content/added.ts": "new",
				"packages/content/shape": "a file at the origin",
			},
			(root) => fsp.chmod(path.join(root, "packages/sdk/tool.sh"), EXECUTABLE),
		);
		await write(
			origin,
			"packages/sdk/kept.ts",
			"edited at the origin, not committed",
		);
		const copy = await fixtureCheckout({
			"packages/sdk/kept.ts": "outdated",
			"packages/sdk/dropped.ts": "gone at the origin",
			"packages/content/old.ts": "replaced",
			"packages/content/shape/inner.ts": "a tracked directory in the copy",
		});

		await write(copy, "staged-elsewhere.txt", "kept staged");
		await git(copy, ["add", "staged-elsewhere.txt"]);

		const record = await syncSharedCode(copy, origin);

		assert.equal(record.commit, await git(origin, ["rev-parse", "HEAD"]));
		assert.deepEqual(record.trees, await committedSharedTrees(origin));
		assert.deepEqual(await stagedSharedTrees(copy), record.trees);
		assert.deepEqual(await unstagedSharedChanges(copy), []);
		assert.deepEqual(await readSharedCodeRecord(copy), record);
		assert.equal(await read(copy, "packages/sdk/kept.ts"), "origin");
		assert.equal(
			await read(copy, "packages/content/shape"),
			"a file at the origin",
		);
		await assert.rejects(fsp.stat(path.join(copy, "packages/sdk/dropped.ts")));
		assert.match(
			await git(copy, ["status", "--porcelain", "--", "staged-elsewhere.txt"]),
			/^A {2}/,
		);
	});

	it("refuses a copy with local changes and an unsuitable origin, changing nothing", async () => {
		const files = {
			"packages/sdk/kept.ts": "copy",
			"packages/content/kept.ts": "copy",
			"packages/shared-code.json": "{}",
		};
		const origin = await fixtureCheckout({
			...INDEXER_PACKAGE,
			...files,
			"packages/sdk/holder": "a file at the origin",
			"packages/sdk/incoming.ts": "origin",
			"packages/sdk/nested/incoming.ts": "origin",
		});
		const partial = await fixtureCheckout({
			...INDEXER_PACKAGE,
			"packages/sdk/kept.ts": "origin",
			"packages/content": "a file where the package directory belongs",
		});
		const notTheIndexer = await fixtureCheckout(files);
		const edited = await fixtureCheckout(files);
		await write(edited, "packages/sdk/kept.ts", "local edit");
		const untracked = await fixtureCheckout(files);
		await write(untracked, "packages/sdk/note.txt", "local note");
		const recordEdited = await fixtureCheckout(files);
		await write(recordEdited, "packages/shared-code.json", "local record");
		const ignoredInTheWay = await fixtureCheckout({
			...files,
			".gitignore":
				"packages/sdk/holder\npackages/sdk/incoming.ts\npackages/sdk/nested\n",
		});
		await write(ignoredInTheWay, "packages/sdk/incoming.ts", "local output");
		await write(ignoredInTheWay, "packages/sdk/nested", "local file");
		await write(ignoredInTheWay, "packages/sdk/holder/output.txt", "local");
		const clean = await fixtureCheckout(files);

		for (const copy of [edited, untracked, recordEdited]) {
			await assert.rejects(
				syncSharedCode(copy, origin),
				/uncommitted or untracked/,
			);
		}
		for (const unsuitable of [partial, notTheIndexer]) {
			await assert.rejects(
				syncSharedCode(clean, unsuitable),
				/not a directory/,
			);
		}
		await assert.rejects(syncSharedCode(origin, origin), /its own origin/);
		await assert.rejects(
			syncSharedCode(ignoredInTheWay, origin),
			/ignored files in the way:\npackages\/sdk\/holder\npackages\/sdk\/incoming.ts\npackages\/sdk\/nested$/,
		);
		assert.equal(
			await read(ignoredInTheWay, "packages/sdk/incoming.ts"),
			"local output",
		);
		assert.equal(
			await read(ignoredInTheWay, "packages/sdk/nested"),
			"local file",
		);
		assert.equal(
			await read(ignoredInTheWay, "packages/sdk/holder/output.txt"),
			"local",
		);
		assert.equal(await read(edited, "packages/sdk/kept.ts"), "local edit");
		assert.equal(await read(untracked, "packages/sdk/note.txt"), "local note");
		assert.equal(
			await read(recordEdited, "packages/shared-code.json"),
			"local record",
		);
		for (const untouched of [clean, origin, ignoredInTheWay]) {
			assert.equal(await read(untouched, "packages/sdk/kept.ts"), "copy");
			assert.equal(await read(untouched, "packages/shared-code.json"), "{}");
			assert.deepEqual(
				await stagedSharedTrees(untouched),
				await committedSharedTrees(untouched),
			);
		}
	});
});
