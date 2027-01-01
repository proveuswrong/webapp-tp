import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { COMMIT_VOTE } from "../src/copy/labels.ts";

const repository = join(import.meta.dirname, "../../..");
const renderer = "apps/web/scripts/render-glossary.ts";

test("a glossary that no longer matches the website's labels fails the check, which changes nothing, and a name the website lacks is refused", () => {
	const root = mkdtempSync(join(tmpdir(), "glossary-"));
	const source = join(root, "docs/glossary.source.md");
	const glossary = join(root, "docs/glossary.md");
	const render = (...args: string[]) =>
		spawnSync(process.execPath, [join(root, renderer), ...args], {
			encoding: "utf8",
		});
	try {
		for (const directory of ["docs", "apps/web/scripts"])
			mkdirSync(join(root, directory), { recursive: true });
		copyFileSync(join(repository, renderer), join(root, renderer));
		for (const shared of ["apps/web/src", "apps/web/node_modules"])
			symlinkSync(join(repository, shared), join(root, shared));

		writeFileSync(source, "{{label COMMIT_VOTE}}\n");
		const rendered = render();
		assert.equal(rendered.status, 0, rendered.stderr);
		assert.ok(readFileSync(glossary, "utf8").includes(`"${COMMIT_VOTE}"`));
		assert.equal(render("--check").status, 0);

		const stale = 'COMMIT_VOTE "Seal vote"\n';
		writeFileSync(glossary, stale);
		const drifted = render("--check");
		assert.equal(drifted.status, 1);
		assert.match(drifted.stderr, /docs\/glossary\.md is out of date/);
		assert.equal(readFileSync(glossary, "utf8"), stale);

		writeFileSync(source, "{{label SEAL_VOTE}}\n");
		const unknown = render();
		assert.equal(unknown.status, 1);
		assert.match(unknown.stderr, /SEAL_VOTE, which the website lacks/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
