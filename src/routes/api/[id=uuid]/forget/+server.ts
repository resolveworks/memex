import { requireMemex } from '#lib/server/memexes.js';
import { forget } from '#lib/server/schemas.js';
import * as storage from '#lib/server/storage.js';
import { readBody } from '../../body';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	const { id } = requireMemex(params.id);
	const body = await readBody(request, forget.parameters);
	storage.forget(id, body.id);
	return new Response(null, { status: 204 });
};
