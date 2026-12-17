import { command, getRequestEvent, query } from '$app/server';
import { openChat, sendMessage, type Chat, type ChatInput, type Opening } from './server/agent';
import { watchChat } from './server/chat-view';

export const open = command('unchecked', (input: Opening) => {
	const { cookies, locals } = getRequestEvent();
	return openChat(input, cookies, locals.locale);
});

export const transcript = query.live('unchecked', (chat: Chat) => {
	const { cookies, request } = getRequestEvent();
	return watchChat(chat, cookies, request.signal);
});

export const send = command('unchecked', (input: ChatInput) => {
	const { cookies, locals } = getRequestEvent();
	return sendMessage(input, cookies, locals.locale);
});
