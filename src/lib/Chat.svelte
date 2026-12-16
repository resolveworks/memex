<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { chat, clear, open } from '#lib/chat.svelte.js';
	import ChatMessage from '#lib/ChatMessage.svelte';
	import Composer from '#lib/Composer.svelte';
	import Button from '#lib/components/Button.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import Thinking from '#lib/components/Thinking.svelte';
	import { t } from '#lib/i18n.js';

	let { id, question }: { id: string; question: string | undefined } = $props();

	let composer = $state<ReturnType<typeof Composer>>();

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
		void chat.error;
		void thinking;
		void streamText;
		if (pinned && viewport) viewport.scrollTop = viewport.scrollHeight;
	});

	async function startConversation() {
		pinned = true;
		void clear();
		await tick();
		composer!.focus();
	}
</script>

{#snippet newConversation()}
	<Button type="button" onclick={startConversation} disabled={chat.full && chat.busy}>
		<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
			<polyline points="1 4 1 10 7 10" />
			<path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
		</svg>
		{t('chat.new')}
	</Button>
{/snippet}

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
			{#if !chat.full && (hasConversation || chat.error)}
				<div class="clear">{@render newConversation()}</div>
			{/if}
		</div>
	</div>

	<Footer>
		{#key id}
			<Composer bind:this={composer} {newConversation} onsubmit={() => (pinned = true)} />
		{/key}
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

	.clear {
		align-self: center;
	}
</style>
