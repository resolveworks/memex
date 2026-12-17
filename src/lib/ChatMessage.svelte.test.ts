import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChatMessage from './ChatMessage.svelte';

vi.mock('$app/state', () => ({ page: { params: { id: 'plans' }, data: { locale: 'en' } } }));
vi.mock('$app/paths', () => ({
	resolve: (path: string, params: { id: string }) => path.replace('[id=uuid]', params.id)
}));

// Vitest runs without globals, so testing-library's automatic cleanup never registers.
afterEach(cleanup);

describe('ChatMessage', () => {
	it('renders assistant markdown as HTML', () => {
		render(ChatMessage, { kind: 'assistant', text: 'some **bold** claim' });

		expect(screen.getByText('bold').tagName).toBe('STRONG');
	});

	it('escapes raw HTML in assistant text', () => {
		render(ChatMessage, { kind: 'assistant', text: 'hello <script>alert(1)</script>' });

		expect(document.querySelector('script')).toBeNull();
		expect(screen.getByText('hello <script>alert(1)</script>')).toBeInTheDocument();
	});

	it('keeps queries visible and reveals linked matches on demand', async () => {
		render(ChatMessage, {
			kind: 'tool',
			name: 'search',
			status: 'done',
			text: 'dinner · supper',
			results: [{ id: 'time', text: 'Dinner at eight.' }]
		});
		expect(screen.getByText('Searched for')).toBeVisible();
		expect(screen.getByText('dinner · supper')).toBeVisible();
		expect(screen.getByText('Dinner at eight.')).not.toBeVisible();
		await fireEvent.click(screen.getByText('Results (1)'));
		const match = screen.getByRole('link', { name: 'Dinner at eight.' });
		expect(match).toBeVisible();
		expect(match).toHaveAttribute('href', '/plans/contents?entry=time');
	});

	it('links the changed text, not the identifier', () => {
		render(ChatMessage, {
			kind: 'tool',
			name: 'forget',
			status: 'done',
			text: 'Lunch at noon.',
			entityId: 'old-plan'
		});
		expect(screen.getByRole('link', { name: 'Removed Lunch at noon.' })).toHaveAttribute(
			'href',
			'/plans/contents?entry=old-plan'
		);
		expect(screen.queryByText('old-plan')).toBeNull();
	});

	it('distinguishes an unsuccessful change from a saved one', () => {
		render(ChatMessage, { kind: 'tool', name: 'revise', status: 'failed', text: 'Lunch at noon.' });
		expect(screen.getByText('Update failed')).toBeVisible();
		expect(screen.queryByRole('link')).toBeNull();
	});

	it('announces error items as alerts', () => {
		render(ChatMessage, { kind: 'error', text: 'the model failed' });

		expect(screen.getByRole('alert')).toHaveTextContent('the model failed');
	});

	it('renders a selected entry as a plain-text quote separate from the user’s message', () => {
		const reference = '**not markdown** <b>not bold</b>';
		const text = 'Can you explain **this**?';
		render(ChatMessage, { kind: 'user', text, reference });

		expect(screen.getByRole('blockquote')).toHaveTextContent(reference);
		expect(screen.getByRole('blockquote')).not.toHaveTextContent(text);
		expect(screen.getByText(text)).toBeInTheDocument();
	});
});
