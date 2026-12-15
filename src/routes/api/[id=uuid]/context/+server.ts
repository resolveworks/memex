import { requireMemex } from '#lib/server/memexes.js';
import { promptContext } from '#lib/server/prompt.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, url }) => {
	return Response.json(
		promptContext(requireMemex(params.id), url.searchParams.get('question') ?? undefined)
	);
};
