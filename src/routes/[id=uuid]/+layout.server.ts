import { error } from '@sveltejs/kit';
import { startChatSession } from '#lib/server/agent.js';
import { forget, remember } from '#lib/server/known.js';
import { get } from '#lib/server/memexes.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ params, cookies }) => {
	const memex = get(params.id);
	if (!memex) {
		forget(cookies, params.id);
		error(404, 'No such memex.');
	}
	remember(cookies, memex.id);
	startChatSession(cookies);
	return { memex };
};
