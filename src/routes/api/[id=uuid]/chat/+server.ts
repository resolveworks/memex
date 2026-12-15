import { error } from '@sveltejs/kit';
import { MAX_MESSAGE_WORDS } from '$app/env/private';
import type { ChatKey, ChatRequest } from '#lib/chat.js';
import { prepare } from '#lib/server/agent.js';
import { stream } from '#lib/server/chat-stream.js';
import { requireMemex } from '#lib/server/memexes.js';
import type { RequestHandler } from './$types';

function valid(key: ChatKey) {
	return (
		Number.isSafeInteger(key?.id) &&
		key.id > 0 &&
		typeof key.token === 'string' &&
		key.token.length > 0
	);
}

export const POST: RequestHandler = async ({ params, locals, request }) => {
	const memex = requireMemex(params.id);
	if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
		error(415, 'Expected JSON.');
	const body: ChatRequest = await request.json().catch(() => error(400, 'Expected JSON.'));
	if (body?.type === 'open') {
		if (body.question !== undefined && typeof body.question !== 'string')
			error(400, 'Invalid question.');
		if (body.previous !== undefined && !valid(body.previous)) error(400, 'Invalid chat.');
	} else if (body?.type === 'send') {
		if (!valid(body.chat) || typeof body.text !== 'string' || !body.text.trim())
			error(400, 'Invalid chat message.');
		if (body.text.trim().split(/\s+/).length > Number(MAX_MESSAGE_WORDS))
			error(413, `A message can hold at most ${MAX_MESSAGE_WORDS} words.`);
	} else error(400, 'Expected a chat request.');
	return stream(await prepare(memex, locals.locale, body));
};
