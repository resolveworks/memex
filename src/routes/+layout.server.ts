import { read } from '#lib/server/known.js';
import { getMany } from '#lib/server/memexes.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ cookies, locals, params }) => {
	// Track the selected Memex so switching refreshes the list, even on a first visit
	// when the child layout hasn't recorded it in the cookie yet.
	const ids = read(cookies);
	if (params.id && !ids.includes(params.id)) ids.unshift(params.id);
	const memexes = getMany(ids).map(({ id, title }) => ({ id, title }));
	return { locale: locals.locale, memexes };
};
