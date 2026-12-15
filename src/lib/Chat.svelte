<script lang="ts">
	import { untrack } from 'svelte';
	import { chat, clear, open, send } from '#lib/chat.svelte.js';
	import ChatMessage from '#lib/ChatMessage.svelte';
	import Button from '#lib/components/Button.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import Thinking from '#lib/components/Thinking.svelte';
	import { t } from '#lib/i18n.js';

	let { id, question }: { id: string; question: string | undefined } = $props();

	let input = $state('');

	$effect(() => {
		const target = { id, question };
		untrack(() => void open(target.id, target.question));
	});

	let items = $derived(chat.messages);
	let hasConversation = $derived(
		items.some((item) => item.kind === 'user' || item.kind === 'error')
	);
	const streamText = $derived(chat.streaming);
	const thinking = $derived(chat.busy && !streamText);

	let viewport = $state<HTMLDivElement>();
	// Whether the view was at the bottom before the latest content arrived, so
	// streaming keeps following the answer without yanking a reader back down.
	let pinned = $state(true);

	function onScroll() {
		if (!viewport) return;
		pinned = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 24;
	}

	$effect(() => {
		void items.length;
		void thinking;
		void streamText;
		if (pinned && viewport) viewport.scrollTop = viewport.scrollHeight;
	});

	function submit() {
		const text = input.trim();
		if (!text || !chat.ready) return;
		input = '';
		pinned = true;
		send(text);
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			submit();
		}
	}
</script>

<div class="chat stack">
	<div class="messages" bind:this={viewport} onscroll={onScroll}>
		<div class="thread stack">
			{#each items as item (item.key)}
				<ChatMessage
					kind={item.kind}
					text={item.text}
					name={item.name}
					args={item.args}
					status={item.status}
				/>
			{/each}
			{#if streamText}
				<ChatMessage kind="assistant" text={streamText} streaming />
			{/if}
			{#if thinking}
				<Thinking />
			{/if}
			{#if chat.error}
				<ChatMessage kind="error" text={chat.error} />
			{/if}
			{#if hasConversation || chat.error}
				<div class="clear">
					<Button type="button" onclick={clear}>
						<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
							<polyline points="1 4 1 10 7 10" />
							<path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
						</svg>
						{t('chat.clear')}
					</Button>
				</div>
			{/if}
		</div>
	</div>

	<Footer>
		<form
			class="composer"
			onsubmit={(event) => {
				event.preventDefault();
				submit();
			}}
		>
			<textarea bind:value={input} onkeydown={onKeydown} placeholder={t('chat.placeholder')}
			></textarea>
			<Button icon type="submit" disabled={!chat.ready} aria-label={t('chat.send')}>
				<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
					<line x1="12" y1="19" x2="12" y2="5" />
					<polyline points="6 11 12 5 18 11" />
				</svg>
			</Button>
		</form>
	</Footer>
</div>

<style>
	.chat {
		gap: 0;
		/* The chat is the one view that owns the viewport: it fills the space
		   below the header so the composer stays pinned while messages scroll. */
		block-size: calc(100dvh - var(--chrome-h));
		color: var(--ink);
		background: var(--bg);
	}

	.messages {
		flex: 1;
		min-block-size: 0;
		overflow-y: auto;
		padding-block: var(--space-4);
	}

	.thread {
		gap: var(--space-3);
		max-inline-size: var(--content-max);
		margin-inline: auto;
	}

	.composer {
		display: flex;
		align-items: flex-end;
		flex: 1;
		gap: var(--space-2);
		max-inline-size: var(--content-max);
		margin-inline: auto;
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

	.clear {
		align-self: center;
	}
</style>
