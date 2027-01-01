import { storageSlot } from "./browserStorage.ts";

const FOLLOWS_SYSTEM = "system";

/** Every theme preference a reader can pick, with its label; the types derive from it. */
export const THEME_PREFERENCE_LABEL = {
	light: "Light",
	dark: "Dark",
	[FOLLOWS_SYSTEM]: "System",
} as const;

export type ThemePreference = keyof typeof THEME_PREFERENCE_LABEL;
export type Theme = Exclude<ThemePreference, typeof FOLLOWS_SYSTEM>;

function isThemePreference(value: string | null): value is ThemePreference {
	return value !== null && Object.hasOwn(THEME_PREFERENCE_LABEL, value);
}

const PAPER: ThemePreference = "light";

const kept = storageSlot("localStorage", "theme");
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function storedPreference(): ThemePreference {
	const value = kept.read();
	return isThemePreference(value) ? value : PAPER;
}

function resolveTheme(preference: ThemePreference): Theme {
	if (preference !== FOLLOWS_SYSTEM) return preference;
	return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function render(preference: ThemePreference): void {
	document.documentElement.dataset.theme = resolveTheme(preference);
}

export function renderStoredTheme(): void {
	render(storedPreference());
}

/**
 * Stores the preference, applies it to the document and, while it follows the system, re-applies
 * it when the operating-system scheme changes. Returns the function that stops following.
 */
export function applyTheme(preference: ThemePreference): () => void {
	kept.write(preference === PAPER ? null : preference);
	render(preference);
	if (preference !== FOLLOWS_SYSTEM) return () => {};
	const query = window.matchMedia(DARK_QUERY);
	const follow = () => render(preference);
	query.addEventListener("change", follow);
	return () => query.removeEventListener("change", follow);
}
