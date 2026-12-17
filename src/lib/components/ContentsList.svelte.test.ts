import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { goto } from '$app/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentsItem } from '#lib/contents.js';
import ContentsList from './ContentsList.svelte';
import Chat from '../Chat.svelte';
import * as remote from '../chat.remote';

vi.mock('$app/env/public', () => ({ MAX_USER_MESSAGES: 10, MAX_MESSAGE_WORDS: 2000 }));
vi.mock('../chat.remote', () => ({
	open: vi.fn(),
	send: vi.fn(),
	transcript: () => ({ current: { messages: [], busy: false, streaming: '' } })
}));

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
const memex = vi.hoisted(() => '9e107669-c4b1-4380-a20b-1f3e6c8b9c2d');

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/contents'),
		params: { id: memex },
		data: { locale: 'en' }
	}
}));
vi.mock('$app/paths', () => ({
	resolve: (path: string, params?: Record<string, string>) =>
		params ? path.replace('[id=uuid]', params.id) : path
}));

const at = '2025-11-03T10:00:00.000Z';

/** A contents item with one current revision unless the test says otherwise. */
function item(
	overrides: Partial<ContentsItem> & Pick<ContentsItem, 'id' | 'kind' | 'text'>
): ContentsItem {
	const createdAt = overrides.createdAt ?? at;
	return {
		createdAt,
		updatedAt: createdAt,
		deletedAt: null,
		revisions: [{ seq: 1, text: overrides.text, createdAt, deletedAt: null }],
		...overrides
	};
}

function renderList(
	items: ContentsItem[],
	overrides: Partial<{
		id: string;
		query: string;
		includeDeleted: boolean;
		page: number;
		pages: number;
	}> = {}
): void {
	render(ContentsList, {
		props: { id: memex, items, query: '', includeDeleted: false, page: 1, pages: 1, ...overrides }
	});
}

beforeEach(() => {
	vi.mocked(goto).mockClear();
});

afterEach(cleanup);

describe('ContentsList', () => {
	it('shows each entry’s text with a single delete action', () => {
		renderList([
			item({ id: '1', kind: 'memory', text: 'Sushi on Fridays' }),
			item({ id: '2', kind: 'question', text: 'When is sushi day?' })
		]);

		expect(screen.getByText('Sushi on Fridays')).toBeInTheDocument();
		expect(screen.getByText('When is sushi day?')).toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(2);
	});

	it.each([
		['question', 'Answer question', 'When is sushi day?'],
		['memory', 'Discuss in chat', 'Sushi on Thursdays']
	] as const)(
		'attaches a %s to the existing draft until dismissed or sent',
		async (kind, label, text) => {
			const id = crypto.randomUUID();
			const reference = { id: 'selected', kind, text };
			vi.mocked(remote.open).mockResolvedValueOnce({ memexId: id, id: 1 });
			const chat = render(Chat, { id });
			await fireEvent.input(screen.getByRole('textbox'), { target: { value: 'Friday' } });
			chat.unmount();
			const otherKind = kind === 'question' ? 'memory' : 'question';
			renderList([item(reference), item({ id: 'other', kind: otherKind, text: 'Other entry' })], {
				id
			});
			const select = screen.getByRole('button', { name: label });
			await fireEvent.click(select);
			expect(goto).toHaveBeenCalledWith(`/${id}`);
			render(Chat, { id });
			const draft = screen.getByRole('textbox');
			expect(draft).toHaveAccessibleDescription(new RegExp(RegExp.escape(text)));
			expect(draft).toHaveValue('Friday');
			const otherLabel = kind === 'question' ? 'Discuss in chat' : 'Answer question';
			await fireEvent.click(screen.getByRole('button', { name: otherLabel }));
			expect(draft).toHaveAccessibleDescription(/Other entry/);
			await fireEvent.click(screen.getByRole('button', { name: 'Remove reference' }));
			expect(draft).toHaveValue('Friday');
			expect(screen.queryByRole('button', { name: 'Remove reference' })).toBeNull();
			await fireEvent.click(select);
			const send = screen.getByRole('button', { name: 'Send' });
			vi.mocked(remote.send).mockRejectedValueOnce(new Error('Offline.'));
			await fireEvent.click(send);
			expect(await screen.findByRole('alert')).toHaveTextContent('Offline.');
			expect(draft).toHaveAccessibleDescription(new RegExp(RegExp.escape(text)));
			expect(draft).toHaveValue('Friday');
			await fireEvent.click(send);
			expect(remote.send).toHaveBeenLastCalledWith({
				memexId: id,
				id: 1,
				text: 'Friday',
				reference
			});
			expect(draft).toHaveValue('');
			expect(screen.queryByRole('button', { name: 'Remove reference' })).toBeNull();
		}
	);

	it('shows earlier versions in the history and a restore action for each', () => {
		renderList([
			item({
				id: '1',
				kind: 'memory',
				text: 'Sushi on Saturdays',
				updatedAt: '2025-11-05T10:00:00.000Z',
				revisions: [
					{
						seq: 2,
						text: 'Sushi on Saturdays',
						createdAt: '2025-11-05T10:00:00.000Z',
						deletedAt: null
					},
					{
						seq: 1,
						text: 'Sushi on Fridays',
						createdAt: at,
						deletedAt: null
					}
				]
			})
		]);

		expect(screen.getByText('History')).toBeInTheDocument();
		// The current revision is shown above, not repeated in the history.
		expect(screen.queryByText('Current')).toBeNull();
		expect(screen.getAllByText('Sushi on Saturdays')).toHaveLength(1);
		expect(screen.getByText('Sushi on Fridays')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: 'Discuss in chat' })).toHaveLength(1);
	});

	it('offers restore instead of delete or chat actions for forgotten entries', () => {
		renderList(
			[
				item({
					id: '1',
					kind: 'memory',
					text: 'Sushi on Fridays',
					deletedAt: '2025-11-06T10:00:00.000Z'
				}),
				item({ id: '2', kind: 'memory', text: 'Tacos on Tuesdays' }),
				item({ id: '3', kind: 'question', text: 'When is lunch?', deletedAt: at })
			],
			{ includeDeleted: true }
		);

		expect(screen.getByText('Sushi on Fridays')).toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: 'Restore' })).toHaveLength(2);
		expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1);
		expect(screen.getAllByRole('button', { name: 'Discuss in chat' })).toHaveLength(1);
		expect(screen.queryByRole('button', { name: 'Answer question' })).toBeNull();
	});

	it('navigates with the deleted param when the toggle is checked', async () => {
		renderList([], { query: 'sushi' });

		await fireEvent.click(screen.getByRole('checkbox', { name: 'Include deleted' }));

		expect(goto).toHaveBeenLastCalledWith('/contents?q=sushi&deleted=1', {
			reset: false
		});
	});

	it('seeds the search box with the current query', () => {
		renderList([], { query: 'sushi' });
		expect(screen.getByRole('searchbox', { name: 'Search memories and questions…' })).toHaveValue(
			'sushi'
		);
	});

	it('navigates with the q param as the user types, keeping focus', async () => {
		renderList([]);
		const search = screen.getByRole('searchbox', { name: 'Search memories and questions…' });
		await fireEvent.input(search, { target: { value: 'sus' } });

		expect(goto).toHaveBeenLastCalledWith('/contents?q=sus', {
			replace: true,
			reset: false
		});

		await fireEvent.input(search, { target: { value: '' } });
		expect(vi.mocked(goto).mock.lastCall?.[0]).not.toContain('q');
	});

	it('builds pagination links that keep q and omit page one', () => {
		renderList([], { query: 'foo', page: 1, pages: 3 });
		expect(screen.queryByRole('link', { name: 'Previous' })).toBeNull();
		expect(screen.getByText('Previous')).toHaveClass('disabled');
		expect(screen.getByText('1 / 3')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute(
			'href',
			'/contents?q=foo&page=2'
		);
	});

	it('omits the page param from the link back to page one', () => {
		renderList([], { query: 'foo', page: 2, pages: 3 });
		expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute(
			'href',
			'/contents?q=foo'
		);
	});

	it('shows the empty message when there is nothing yet', () => {
		renderList([]);
		expect(screen.getByText('Nothing recorded yet.')).toBeInTheDocument();
	});

	it('shows the no-results message when a query matches nothing', () => {
		renderList([], { query: 'sushi' });
		expect(screen.getByText('Nothing matches your search.')).toBeInTheDocument();
	});
});
