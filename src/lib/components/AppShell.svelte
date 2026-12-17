<script lang="ts">
	import type { Snippet } from 'svelte';
	import { t } from '#lib/i18n.js';
	import Header from './Header.svelte';
	import Select, { type SelectAction, type SelectOption } from './Select.svelte';

	let {
		value,
		options,
		actions = [],
		onchange,
		toolbar,
		children
	}: {
		value: string;
		options: SelectOption[];
		actions?: SelectAction[];
		onchange: (value: string) => void;
		toolbar?: Snippet;
		children: Snippet;
	} = $props();
</script>

<div class="app">
	<Header>
		{#if options.length}
			<Select
				label={t('nav.memexes')}
				{value}
				{options}
				{actions}
				placeholder={t('nav.select')}
				{onchange}
			/>
		{/if}
		{#if toolbar}
			<nav class="actions">{@render toolbar()}</nav>
		{/if}
	</Header>
	<main>
		{@render children()}
	</main>
</div>

<style>
	.app {
		--gutter: var(--space-4);

		display: grid;
		grid-template-rows: auto 1fr;
		min-block-size: 100dvh;
	}

	.actions {
		display: flex;
		align-items: center;
		flex-wrap: nowrap;
		flex-shrink: 0;
		justify-content: flex-end;
		gap: var(--space-1);
		margin-inline-start: auto;
	}

	main {
		min-inline-size: 0;
		padding-inline: var(--gutter);
	}
</style>
