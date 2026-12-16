<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MAX_MESSAGE_WORDS, MAX_USER_MESSAGES } from '$app/env/public';
	import { wordCount } from './chat-limits';
	import { chat, send } from './chat.svelte';
	import Button from './components/Button.svelte';
	import { t } from './i18n';

	let { newConversation, onsubmit }: { newConversation: Snippet; onsubmit: () => void } = $props();
	let textarea = $state<HTMLTextAreaElement>();
	let input = $state('');
	const words = $derived(wordCount(input));
	const showCount = $derived(words >= MAX_MESSAGE_WORDS * 0.8);
	const tooLong = $derived(words > MAX_MESSAGE_WORDS);
	const canSend = $derived(chat.ready && words > 0 && !tooLong);

	export function focus() {
		textarea!.focus();
	}

	async function submit() {
		if (!canSend) return;
		const draft = input;
		onsubmit();
		if ((await send(draft.trim())) && input === draft) input = '';
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			void submit();
		}
	}
</script>

<div class="panel stack">
	{#if !chat.full}
		<form
			class="composer"
			onsubmit={(event) => {
				event.preventDefault();
				void submit();
			}}
		>
			<textarea
				bind:this={textarea}
				bind:value={input}
				onkeydown={onKeydown}
				placeholder={t('chat.placeholder')}
				aria-label={t('chat.placeholder')}
				aria-describedby="chat-hints"
				aria-invalid={tooLong}></textarea>
			<Button icon type="submit" disabled={!canSend} aria-label={t('chat.send')}>
				<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
					<line x1="12" y1="19" x2="12" y2="5" />
					<polyline points="6 11 12 5 18 11" />
				</svg>
			</Button>
		</form>
	{/if}
	<div
		id="chat-hints"
		class="hints cluster"
		class:full={chat.full}
		class:visible={!chat.full && (chat.remaining === 1 || showCount)}
	>
		<div role="status">
			{#if chat.full}
				<strong>{t('chat.full', { limit: MAX_USER_MESSAGES })}</strong>
				<p>{t('chat.continue')}</p>
			{:else}
				{#if chat.remaining === 1}<p>{t('chat.last')}</p>{/if}
				{#if tooLong}<p class="error">{t('chat.shorten')}</p>{/if}
			{/if}
		</div>
		{#if chat.full}
			{@render newConversation()}
		{:else if showCount}
			<span class="count" class:error={tooLong}>
				{t('chat.words', { count: words, limit: MAX_MESSAGE_WORDS })}
			</span>
		{/if}
	</div>
</div>

<style>
	.panel {
		flex: 1;
		min-inline-size: 0;
		max-inline-size: var(--content-max);
		margin-inline: auto;
		gap: 0;
	}

	.hints {
		color: var(--muted);
		font-size: 0.875rem;
	}

	.visible {
		padding-block-start: var(--space-1);
		row-gap: 0;
	}

	.full {
		flex-direction: column;
		text-align: center;
		text-wrap: balance;
		color: var(--ink);
		font-size: 1rem;
	}

	.count {
		margin-inline-start: auto;
		font-variant-numeric: tabular-nums;
	}

	.error {
		color: var(--danger);
	}

	.composer {
		display: flex;
		align-items: flex-end;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		background: var(--surface);
		transition: border-color 120ms ease;
	}

	.composer:focus-within {
		border-color: var(--accent);
	}

	textarea {
		flex: 1;
		min-inline-size: 0;
		padding: 0;
		max-height: 12rem;
		border: none;
		outline: none;
		background: none;
		color: inherit;
		line-height: var(--space-6);
		field-sizing: content;
		resize: none;
		overflow-y: auto;
	}
</style>
