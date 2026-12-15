<script module lang="ts">
	export type Item = {
		key: string;
		kind: 'user' | 'assistant' | 'error' | 'tool';
		text?: string;
		/** Tool name, when kind is "tool". */
		name?: string;
		status?: 'running' | 'done' | 'failed';
		entityId?: string;
		args?: { key: string; value: string }[];
	};
</script>

<script lang="ts">
	import { micromark } from 'micromark';
	import { gfm, gfmHtml } from 'micromark-extension-gfm';

	const extensions = [gfm()];
	const htmlExtensions = [gfmHtml()];

	let {
		kind,
		text = '',
		name = '',
		args = [],
		status,
		streaming = false
	}: {
		kind: Item['kind'];
		text?: string;
		name?: string;
		args?: Item['args'];
		status?: Item['status'];
		streaming?: boolean;
	} = $props();
</script>

{#if kind === 'tool'}
	<div class="tool" class:failed={status === 'failed'} aria-busy={status === 'running'}>
		<span class="tool-name">
			{name}{#if status === 'running'}…{:else if status === 'failed'}
				✗{:else if status === 'done'}
				✓{/if}
		</span>
		{#if args.length}
			<span class="tool-args">
				{#each args as arg, j (arg.key)}{#if j}<span class="sep"> · </span>{/if}<span
						class:clamp={arg.key === 'id'}
					>
						{arg.value}
					</span>{/each}
			</span>
		{/if}
	</div>
{:else if kind === 'error'}
	<div class="error" role="alert">{text}</div>
{:else if kind === 'assistant'}
	<div class="assistant" class:streaming>
		<!-- Safe: micromark escapes embedded HTML and drops dangerous URL protocols by default. -->
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html micromark(text, { extensions, htmlExtensions })}
	</div>
{:else}
	<div class="bubble user">{text}</div>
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

	.tool {
		align-self: center;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		max-width: 80%;
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-full);
		background: var(--surface);
		font-size: 0.75rem;
		color: var(--muted);
	}

	.tool.failed .tool-name {
		color: var(--danger);
	}

	.tool-name {
		flex: none;
		white-space: nowrap;
		font-weight: 600;
		color: var(--ink);
		text-transform: capitalize;
	}

	.tool-args {
		padding-inline-start: var(--space-2);
		border-inline-start: 1px solid var(--line);
		font-family: var(--font-mono);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tool-args .clamp {
		display: inline-block;
		max-width: 6ch;
		overflow: hidden;
		text-overflow: ellipsis;
		vertical-align: bottom;
	}
</style>
