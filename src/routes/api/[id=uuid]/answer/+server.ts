import { error } from '@sveltejs/kit';
import { requireMemex } from '#lib/server/memexes.js';
import { answer } from '#lib/server/schemas.js';
import * as storage from '#lib/server/storage.js';
import { readBody } from '../../body';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	const { id } = requireMemex(params.id);
	const body = await readBody(request, answer.parameters);
	try {
		return Response.json(storage.answer(id, body.question, body.text), { status: 201 });
	} catch (cause) {
		if (cause instanceof storage.QuestionAlreadySettled) error(409, cause.message);
		throw cause;
	}
};
