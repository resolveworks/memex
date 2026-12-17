<script lang="ts">
	import { t } from '#lib/i18n.js';

	let { text, id, onremove }: { text: string; id?: string; onremove?: () => void } = $props();
</script>

<div class:draft={!!onremove}>
	{#if onremove}
		<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
			<path d="m9 17-6-6 6-6M3 11h10a8 8 0 0 1 8 8" />
		</svg>
	{/if}
	<blockquote {id}>{text}</blockquote>
	{#if onremove}
		<button class="center" type="button" aria-label={t('chat.removeReference')} onclick={onremove}>
			<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
				<path d="m6 6 12 12M6 18 18 6" />
			</svg>
		</button>
	{/if}
</div>

<style>
	div {
		margin-block-end: var(--space-1);
		padding-inline-start: var(--space-2);
		border-inline-start: 2px solid currentColor;
		font-size: 0.875rem;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.draft {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--space-2);
		margin-block-end: var(--space-2);
		padding-inline: var(--space-3);
		border-color: var(--accent);
		color: var(--ink-soft);
	}

	.draft blockquote {
		max-block-size: 4.5em;
		overflow: auto;
	}

	button {
		inline-size: var(--space-6);
		block-size: var(--space-6);
		border-radius: var(--radius-full);
	}

	button:hover {
		background: var(--fill);
	}
</style>
