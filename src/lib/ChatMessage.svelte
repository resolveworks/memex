<script module lang="ts">
	import type { ActivityItem } from './Activity.svelte';

	type Message =
		| ({ kind: 'tool' } & ActivityItem)
		| { kind: 'user'; text: string; question?: string }
		| { kind: 'assistant'; text: string }
		| { kind: 'error'; text: string };
	export type Item = Message & { key: string };
</script>

<script lang="ts">
	import Activity from './Activity.svelte';
	import { micromark } from 'micromark';
	import { gfm, gfmHtml } from 'micromark-extension-gfm';

	const extensions = [gfm()];
	const htmlExtensions = [gfmHtml()];

	let message: Message & { streaming?: boolean } = $props();
</script>

{#if message.kind === 'tool'}
	<Activity item={message} />
{:else if message.kind === 'error'}
	<div class="error" role="alert">{message.text}</div>
{:else if message.kind === 'assistant'}
	<div class="assistant" class:streaming={message.streaming}>
		<!-- Safe: micromark escapes embedded HTML and drops dangerous URL protocols by default. -->
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html micromark(message.text, { extensions, htmlExtensions })}
	</div>
{:else}
	<div class="bubble user">
		{#if message.question}<blockquote>{message.question}</blockquote>{/if}
		{message.text}
	</div>
{/if}

<style>
	.bubble {
		max-width: 75%;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-lg);
		line-height: 1.5;
		overflow-wrap: anywhere;
	}

	.bubble.user {
		align-self: flex-end;
		background: var(--accent);
		color: var(--accent-ink);
		border-bottom-right-radius: var(--radius-sm);
		white-space: pre-wrap;
	}

	.bubble blockquote {
		margin-block-end: var(--space-1);
		padding-inline-start: var(--space-2);
		border-inline-start: 2px solid currentColor;
		font-size: 0.875rem;
	}

	.assistant {
		align-self: flex-start;
		padding: var(--space-1) 0;
		line-height: 1.6;
		overflow-wrap: anywhere;
	}

	.assistant.streaming::after {
		content: '';
		display: inline-block;
		width: 0.5ch;
		height: 1em;
		margin-inline-start: 0.1ch;
		vertical-align: text-bottom;
		background: currentColor;
		animation: blink 1s steps(1) infinite;
	}

	@keyframes blink {
		50% {
			opacity: 0;
		}
	}

	.assistant :global(*:first-child) {
		margin-top: 0;
	}

	.assistant :global(*:last-child) {
		margin-bottom: 0;
	}

	.assistant :global(p),
	.assistant :global(ul),
	.assistant :global(ol),
	.assistant :global(blockquote),
	.assistant :global(pre),
	.assistant :global(table),
	.assistant :global(h1),
	.assistant :global(h2),
	.assistant :global(h3),
	.assistant :global(h4),
	.assistant :global(h5),
	.assistant :global(h6) {
		margin: var(--space-2) 0;
	}

	.assistant :global(ul),
	.assistant :global(ol) {
		padding-inline-start: var(--space-4);
	}

	.assistant :global(ul) {
		list-style: disc;
	}

	.assistant :global(ol) {
		list-style: decimal;
	}

	.assistant :global(h1),
	.assistant :global(h2),
	.assistant :global(h3),
	.assistant :global(h4),
	.assistant :global(h5),
	.assistant :global(h6) {
		font-size: 1rem;
		font-weight: 600;
	}

	.assistant :global(code) {
		font-family: var(--font-mono);
		font-size: 0.875em;
	}

	.assistant :global(:not(pre) > code) {
		background: var(--fill);
		padding: 0.1em 0.35em;
		border-radius: var(--radius-sm);
	}

	.assistant :global(pre) {
		background: var(--fill);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-sm);
		overflow-x: auto;
	}

	.assistant :global(table) {
		border-collapse: collapse;
	}

	.assistant :global(th),
	.assistant :global(td) {
		border: 1px solid var(--line);
		padding: var(--space-1) var(--space-2);
		text-align: left;
	}

	.error {
		align-self: flex-start;
		max-width: 90%;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--danger);
		border-radius: var(--radius-sm);
		color: var(--danger);
		line-height: 1.4;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
