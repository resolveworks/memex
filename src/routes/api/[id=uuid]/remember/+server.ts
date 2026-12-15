import { requireMemex } from '#lib/server/memexes.js';
import { remember } from '#lib/server/schemas.js';
import * as storage from '#lib/server/storage.js';
import { readBody } from '../../body';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	const { id } = requireMemex(params.id);
	const body = await readBody(request, remember.parameters);
	return Response.json(storage.remember(id, body.text), { status: 201 });
};
