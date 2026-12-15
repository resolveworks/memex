import { cleanup, render, screen, fireEvent } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import Chat from './Chat.svelte';
import * as remote from './chat.remote';

vi.mock('$app/state', () => ({ page: { data: { locale: 'en' } } }));
vi.mock('./chat.remote', () => ({
	open: vi.fn(),
	send: vi.fn(),
	transcript: vi.fn(({ id }) => ({
		current: {
			busy: false,
			streaming: '',
			messages: [{ key: 'welcome', kind: 'assistant', text: `Welcome ${id}` }]
		}
	}))
}));

afterEach(cleanup);

it('keeps the active conversation on remount and replaces it on clear', async () => {
	vi.mocked(remote.open)
		.mockResolvedValueOnce({ memexId: 'one', id: 1 })
		.mockResolvedValueOnce({ memexId: 'one', id: 2 });
	const first = render(Chat, { id: 'one', question: 'q1' });
	await screen.findByText('Welcome 1');
	first.unmount();
	render(Chat, { id: 'one', question: 'q1' });
	await screen.findByText('Welcome 1');
	vi.mocked(remote.send).mockRejectedValueOnce(new Error('Too long.'));
	await fireEvent.input(screen.getByRole('textbox'), { target: { value: 'Long message' } });
	await fireEvent.click(screen.getByRole('button', { name: 'Send' }));
	expect(await screen.findByRole('alert')).toHaveTextContent('Too long.');
	await fireEvent.click(screen.getByRole('button', { name: 'Clear chat' }));
	await screen.findByText('Welcome 2');
	expect(screen.queryByText('Welcome 1')).toBeNull();
	expect(screen.queryByRole('alert')).toBeNull();
});
