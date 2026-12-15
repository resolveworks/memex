import { requireMemex } from '#lib/server/memexes.js';
import { summary } from '#lib/server/prompt.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, url }) => {
	return Response.json({
		...summary(requireMemex(params.id)),
		openapi: new URL('/openapi.json', url).href
	});
};
