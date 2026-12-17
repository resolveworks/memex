import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { afterEach, expect, it, vi } from 'vitest';
import Chat from './Chat.svelte';
import * as remote from './chat.remote';
import type { Item } from './ChatMessage.svelte';

vi.mock('$app/state', () => ({ page: { data: { locale: 'en' } } }));
vi.mock('$app/env/public', () => ({ MAX_USER_MESSAGES: 10, MAX_MESSAGE_WORDS: 2000 }));
vi.mock('./chat.remote', () => ({
	open: vi.fn(),
	send: vi.fn(),
	transcript: ({ id }: { id: number }) => ({
		get current() {
			return views.get(id);
		}
	})
}));

const views = new SvelteMap<number, { messages: Item[]; busy: boolean; streaming: string }>();

function transcript(id: number, turns = 0, streaming = '') {
	const messages: Item[] = [{ key: 'welcome', kind: 'assistant', text: `Welcome ${id}` }];
	for (let i = 1; i <= turns; i++) {
		messages.push({ key: `user-${i}`, kind: 'user', text: `Message ${i}` });
		if (i === turns && streaming) break;
		messages.push({ key: `tool-${i}`, kind: 'tool', name: 'remember', status: 'done' });
		messages.push({ key: `reply-${i}`, kind: 'assistant', text: `Reply ${i}` });
	}
	views.set(id, { messages, busy: !!streaming, streaming });
}

async function open(memexId: string, turns = 0) {
	transcript(1, turns);
	vi.mocked(remote.open).mockResolvedValueOnce({ memexId, id: 1 });
	const view = render(Chat, { id: memexId });
	await screen.findByText('Welcome 1');
	return view;
}

const draft = () => screen.getByRole('textbox');
const enter = (value: string) => fireEvent.input(draft(), { target: { value } });
const send = () => screen.getByRole('button', { name: 'Send' });
const restart = () => screen.getByRole('button', { name: 'New conversation' });

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it('keeps the active conversation on remount and replaces it on restart', async () => {
	const first = await open('one');
	await enter('  Unsent draft\n');
	first.unmount();
	render(Chat, { id: 'one' });
	await screen.findByText('Welcome 1');
	expect(draft()).toHaveValue('  Unsent draft\n');
	vi.mocked(remote.send).mockRejectedValueOnce(new Error('Offline.'));
	await fireEvent.click(send());
	expect(await screen.findByRole('alert')).toHaveTextContent('Offline.');
	expect(draft()).toHaveValue('  Unsent draft\n');
	transcript(2);
	vi.mocked(remote.open).mockResolvedValueOnce({ memexId: 'one', id: 2 });
	await fireEvent.click(restart());
	await screen.findByText('Welcome 2');
	expect(screen.queryByText('Welcome 1')).toBeNull();
	expect(screen.queryByRole('alert')).toBeNull();
	expect(draft()).toHaveValue('  Unsent draft\n');
});

it('warns on the last turn and lets the final reply finish before starting fresh', async () => {
	await open('turns', 8);
	expect(screen.queryByText(/One message left/)).toBeNull();
	transcript(1, 9);
	await screen.findByText(/One message left/);
	await enter('Message 10');
	expect(send()).toBeEnabled();
	await fireEvent.click(send());
	await enter('A new draft');
	transcript(1, 10, 'Still writing');
	await screen.findByText('Still writing');
	expect(screen.queryByRole('textbox')).toBeNull();
	expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
	expect(screen.getByText('Message limit reached (10).')).toBeVisible();
	expect(screen.getByText(/Your saved memories will still be there/)).toBeVisible();
	expect(restart()).toBeDisabled();
	transcript(1, 10);
	await screen.findByText('Reply 10');
	expect(restart()).toBeEnabled();
	transcript(2);
	vi.mocked(remote.open).mockResolvedValueOnce({ memexId: 'turns', id: 2 });
	await fireEvent.click(restart());
	await screen.findByText('Welcome 2');
	expect(draft()).toHaveFocus();
	expect(draft()).toHaveValue('A new draft');
	expect(send()).toBeEnabled();
});

it('counts near the word limit and blocks both submission paths until the draft fits', async () => {
	await open('words');
	const text = 'word '.repeat(1599);
	await enter(text);
	expect(screen.queryByText(/Words:/)).toBeNull();
	await enter(`${text}\n\tmore`);
	expect(screen.getByText('Words: 1,600 / 2,000')).toBeVisible();
	const limit = 'word '.repeat(2000);
	await enter(`${limit}extra`);
	expect(screen.getByText('Words: 2,001 / 2,000')).toBeVisible();
	expect(screen.getByText(/Shorten your message/)).toBeVisible();
	expect(send()).toBeDisabled();
	await fireEvent.click(send());
	await fireEvent.keyDown(draft(), { key: 'Enter' });
	expect(remote.send).not.toHaveBeenCalled();
	expect(draft()).toHaveValue(`${limit}extra`);
	await enter(limit);
	expect(screen.queryByText(/Shorten your message/)).toBeNull();
	expect(send()).toBeEnabled();
	await fireEvent.keyDown(draft(), { key: 'Enter' });
	expect(remote.send).toHaveBeenCalledWith(expect.objectContaining({ text: limit.trim() }));
	await waitFor(() => expect(draft()).toHaveValue(''));
});

it('keeps the draft until acceptance and never clears newer edits', async () => {
	await open('edit');
	const pending = Promise.withResolvers<void>();
	vi.mocked(remote.send).mockReturnValueOnce(
		Object.assign(pending.promise, { updates: () => pending.promise })
	);
	await enter('First');
	await fireEvent.click(send());
	expect(draft()).toHaveValue('First');
	await enter('Second');
	pending.resolve();
	await tick();
	expect(draft()).toHaveValue('Second');
});

it('keeps conversations and drafts independent when switching during a turn', async () => {
	const first = await open('plans');
	transcript(1, 1, 'Thinking aloud');
	await enter('Next question');
	first.unmount();
	transcript(2);
	vi.mocked(remote.open).mockResolvedValueOnce({ memexId: 'notes', id: 2 });
	const second = render(Chat, { id: 'notes' });
	await screen.findByText('Welcome 2');
	expect(draft()).toHaveValue('');
	await enter('A note');
	expect(send()).toBeEnabled();
	transcript(1, 1);
	second.unmount();
	const plans = render(Chat, { id: 'plans' });
	await screen.findByText('Reply 1');
	expect(draft()).toHaveValue('Next question');
	await fireEvent.click(send());
	expect(remote.send).toHaveBeenCalledWith(
		expect.objectContaining({ memexId: 'plans', id: 1, text: 'Next question' })
	);
	plans.unmount();
	render(Chat, { id: 'notes' });
	await screen.findByText('Welcome 2');
	expect(draft()).toHaveValue('A note');
});

it('returns to a pending opening without starting another or blocking a different Memex', async () => {
	const opening = Promise.withResolvers<{ memexId: string; id: number }>();
	vi.mocked(remote.open).mockReturnValueOnce(
		Object.assign(opening.promise, { updates: () => opening.promise })
	);
	const first = render(Chat, { id: 'slow' });
	await enter('Not sent');
	first.unmount();
	const other = await open('fast');
	await enter('Ready');
	expect(send()).toBeEnabled();
	other.unmount();
	render(Chat, { id: 'slow' });
	expect(draft()).toHaveValue('Not sent');
	expect(send()).toBeDisabled();
	transcript(3);
	opening.resolve({ memexId: 'slow', id: 3 });
	await screen.findByText('Welcome 3');
	expect(send()).toBeEnabled();
});
