import type { PageLoad } from './$types';

// Opening the chat starts a fresh conversation in the browser, never during page rendering.
export const ssr = false;

/** The open question the link named, if any; the greeting picks one at random otherwise. */
export const load: PageLoad = ({ url }) => ({
	question: url.searchParams.get('question') ?? undefined
});
