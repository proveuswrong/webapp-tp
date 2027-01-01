import assert from "node:assert/strict";
import test from "node:test";
import { s } from "@truth-post/content";
import { parsedAs, storageSlot } from "./browserStorage.ts";

test("denied or unreadable storage counts as nothing kept instead of breaking the page", (t) => {
	const denied = () => {
		throw new DOMException("Denied", "SecurityError");
	};
	t.after(() => Reflect.deleteProperty(globalThis, "window"));
	Object.assign(globalThis, {
		window: {
			get localStorage() {
				return denied();
			},
		},
	});
	const slot = storageSlot("localStorage", "choice");
	assert.equal(slot.read(), null);
	slot.write("kept");
	slot.write(null);

	const schema = s.object({ name: s.string() });
	assert.deepEqual(parsedAs(schema, '{"name":"Ada"}'), { name: "Ada" });
	for (const text of [null, "{", '{"name":1}', "null"])
		assert.equal(parsedAs(schema, text), undefined);
});
