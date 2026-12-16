<script module lang="ts">
	export type ActivityItem = {
		name: 'search' | 'remember' | 'wonder' | 'answer' | 'revise' | 'forget';
		status: 'running' | 'done' | 'failed';
		text?: string;
		entityId?: string;
		results?: { id: string; text: string }[];
	};
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { t } from './i18n';

	let { item }: { item: ActivityItem } = $props();

	function href(entry: string) {
		return resolve(`/[id=uuid]/contents?entry=${entry}`, { id: page.params.id! });
	}
</script>

{#snippet chevron()}
	<svg class="chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
		<path d="m9 6 6 6-6 6" />
	</svg>
{/snippet}

{#snippet action()}
	<span class="label">
		<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
			{#if item.name === 'search'}
				<circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" />
			{:else if item.name === 'remember'}
				<path d="M5 12h14M12 5v14" />
			{:else if item.name === 'wonder'}
				<circle cx="12" cy="12" r="9" /><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3h.01" />
			{:else if item.name === 'answer'}
				<path d="m4 12 5 5L20 6" />
			{:else if item.name === 'revise'}
				<path d="m15 5 4 4M4 20l4-1L21 6l-4-4L4 15l-1 6z" />
			{:else if item.name === 'forget'}
				<path d="M5 12h14" />
			{/if}
		</svg>
		{t(`activity.${item.name}.${item.status}`)}
		{#if item.entityId}{@render chevron()}{/if}
	</span>
	{#if item.text}
		<span class="content">{item.text}</span>
	{:else if item.name === 'search'}
		<span class="content">{t('activity.all')}</span>
	{/if}
{/snippet}

<div class="activity" class:failed={item.status === 'failed'} aria-busy={item.status === 'running'}>
	{#if item.entityId}
		<a href={href(item.entityId)}>{@render action()}</a>
	{:else}
		{@render action()}
	{/if}
	{#if item.results}
		{#if item.results.length}
			<details>
				<summary>
					{t('activity.results', { count: item.results.length })}
					{@render chevron()}
				</summary>
				<ul>
					{#each item.results as result (result.id)}
						<li><a href={href(result.id)}>{result.text}{@render chevron()}</a></li>
					{/each}
				</ul>
			</details>
		{:else}
			<span class="empty">{t('activity.empty')}</span>
		{/if}
	{/if}
</div>

<style>
	.activity {
		--indent: calc(1rem + var(--space-2));
		align-self: flex-start;
		max-inline-size: 100%;
		padding-block: var(--space-1);
		font-size: 0.875rem;
		color: var(--ink-soft);
		overflow-wrap: anywhere;
	}

	.label,
	summary,
	.empty {
		font-size: 0.8125rem;
		color: var(--muted);
	}

	.label,
	summary {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-weight: 600;
	}

	.failed .label {
		color: var(--danger);
	}

	.content,
	.empty,
	details {
		display: block;
		margin-inline-start: var(--indent);
		margin-block-start: var(--space-1);
	}

	a {
		display: block;
		color: inherit;
		border-radius: var(--radius-sm);
	}

	a:hover {
		text-decoration: none;
	}

	a:is(:hover, :focus-visible) .label,
	summary,
	.chevron {
		color: var(--accent);
	}

	summary {
		width: fit-content;
		cursor: pointer;
		list-style: none;
		gap: var(--space-1);
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:hover,
	a:hover .content,
	li a:hover {
		text-decoration: underline;
	}

	details[open] summary .chevron {
		transform: rotate(90deg);
	}

	ul {
		border-inline-start: 2px solid var(--line);
		margin-block-start: var(--space-2);
		padding-inline-start: var(--space-3);
	}

	li a {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding-block: var(--space-2);
	}

	svg {
		flex: none;
	}
</style>
