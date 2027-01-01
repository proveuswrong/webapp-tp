import { type Infer, s } from "@truth-post/content";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { parsedAs, storageSlot, useShell } from "../shell/index.ts";
import { Button } from "../ui/index.ts";
import { MINIMUM_ROWS } from "./Fields.tsx";

const AnswersSchema = s.record(s.array(s.string()));
type Answers = Infer<typeof AnswersSchema>;

type TextField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isTextField = (field: Element): field is TextField =>
	(field instanceof HTMLInputElement && field.type !== "file") ||
	field instanceof HTMLTextAreaElement ||
	field instanceof HTMLSelectElement;
const textFields = (form: HTMLFormElement) =>
	[...form.elements].filter(isTextField);

function answers(form: HTMLFormElement): Answers {
	const values: Answers = {};
	for (const { name, value } of textFields(form)) {
		values[name] ??= [];
		values[name].push(value);
	}
	return values;
}

function fill(form: HTMLFormElement, saved: Answers) {
	const remaining = new Map(
		Object.entries(saved).map(([name, values]) => [name, [...values]]),
	);
	for (const field of textFields(form))
		field.value = remaining.get(field.name)?.shift() ?? field.value;
}

export type Draft = {
	/** How many rows of a repeated field to show so that every saved answer has its place. */
	rows: (name: string) => number;
	/** Returns a function that discards the draft unless something has been entered since this call. */
	discardLater: () => () => void;
};

const editsOf = new Map<string, number>();
const countEdit = (name: string) =>
	editsOf.set(name, (editsOf.get(name) ?? 0) + 1);

const draftSlot = (name: string) => storageSlot("sessionStorage", name);

function KeptForm({
	name,
	onDiscard,
	children,
}: {
	name: string;
	onDiscard: () => void;
	children: (draft: Draft) => ReactNode;
}) {
	const container = useRef<HTMLDivElement>(null);
	const [saved] = useState(() =>
		parsedAs(AnswersSchema, draftSlot(name).read()),
	);
	const untouched = useRef<string>(undefined);
	useLayoutEffect(() => {
		const form = container.current?.querySelector("form");
		if (!form) return;
		untouched.current ??= JSON.stringify(answers(form));
		if (saved) fill(form, saved);
		const keepAnswers = () => {
			const text = JSON.stringify(answers(form));
			draftSlot(name).write(text === untouched.current ? null : text);
		};
		let pending: number | undefined;
		const keepAfterRowsChange = () => {
			window.clearTimeout(pending);
			pending = window.setTimeout(keepAnswers);
		};
		const edited = () => {
			countEdit(name);
			keepAnswers();
		};
		form.addEventListener("input", edited);
		form.addEventListener("click", keepAfterRowsChange);
		return () => {
			window.clearTimeout(pending);
			form.removeEventListener("input", edited);
			form.removeEventListener("click", keepAfterRowsChange);
		};
	}, [saved, name]);
	return (
		<div ref={container}>
			{saved && (
				<p role="status">
					What you typed here earlier is back. Attached files are not: choose
					them again. <Button onClick={onDiscard}>Start over</Button>
				</p>
			)}
			{children({
				rows: (field) => Math.max(MINIMUM_ROWS, saved?.[field]?.length ?? 0),
				discardLater: () => {
					const noted = editsOf.get(name);
					return () => {
						if (editsOf.get(name) === noted) onDiscard();
					};
				},
			})}
		</div>
	);
}

/** Keeps what is typed into the form below it in this browser tab, so that a reload does not lose it. */
export function KeepDraft({
	id,
	children,
}: {
	id: string;
	children: (draft: Draft) => ReactNode;
}) {
	const { config } = useShell();
	const name = `draft.${config.deploymentId}.${id}`;
	const [restarts, setRestarts] = useState(0);
	const discard = useCallback(() => {
		draftSlot(name).write(null);
		window.dispatchEvent(new Event(name));
	}, [name]);
	useEffect(() => {
		const restart = () => setRestarts((count) => count + 1);
		window.addEventListener(name, restart);
		return () => window.removeEventListener(name, restart);
	}, [name]);
	return (
		<KeptForm key={`${name}/${restarts}`} name={name} onDiscard={discard}>
			{children}
		</KeptForm>
	);
}
