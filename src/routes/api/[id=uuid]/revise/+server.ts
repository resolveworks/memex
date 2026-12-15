import { requireMemex } from '#lib/server/memexes.js';
import { revise } from '#lib/server/schemas.js';
import * as storage from '#lib/server/storage.js';
import { readBody } from '../../body';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	const { id } = requireMemex(params.id);
	const body = await readBody(request, revise.parameters);
	return Response.json(storage.revise(id, body.id, body.text));
};
