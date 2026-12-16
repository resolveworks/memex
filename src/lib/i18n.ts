import { page } from '$app/state';
import { languages, messages, type MessageKey } from './languages';

export { languages };
export type { MessageKey };

/** The message in the language the current request is rendered in. */
export function t(key: MessageKey, numbers?: Record<string, number>): string {
	const locale = page.data.locale;
	const value = messages[locale][key];
	if (value === undefined) throw new Error(`Missing "${key}" in locale "${locale}".`);
	if (!numbers) return value;
	return value.replace(/\{(\w+)\}/g, (_, name) => numbers[name].toLocaleString(locale));
}

export { languageName } from './languages';

/** An ISO timestamp in the current locale, e.g. "3 Nov 2025". */
export function formatDate(iso: string): string {
	return new Intl.DateTimeFormat(page.data.locale, { dateStyle: 'medium' }).format(new Date(iso));
}
