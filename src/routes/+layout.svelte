<script lang="ts">
	import '../app.css';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import AppShell from '#lib/components/AppShell.svelte';
	import { t } from '#lib/i18n.js';

	let { children } = $props();

	$effect(() => {
		document.documentElement.lang = page.data.locale;
	});

	const memexOptions = $derived(
		page.data.memexes.map((memex) => ({ value: memex.id, label: memex.title }))
	);
	const memexActions = $derived([{ href: resolve('/'), label: t('nav.new') }]);

	// The title returns to the open memex's chat, or home when none is open.
	const home = $derived(
		page.data.memex ? resolve('/[id=uuid]', { id: page.data.memex.id }) : resolve('/')
	);

	function switchMemex(id: string) {
		if (id === page.params.id) return;
		goto(resolve('/[id=uuid]', { id }));
	}
</script>

<svelte:head>
	<meta name="description" content="Don't forget" />
	<link rel="icon" href="/favicon.ico" sizes="any" />
	<link rel="icon" href={favicon} type="image/svg+xml" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<link rel="manifest" href="/site.webmanifest" />
	<meta name="theme-color" content="#f6f7f9" />

	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Memex" />
	<meta property="og:url" content="https://usememex.eu/" />
	<meta property="og:title" content="Memex" />
	<meta property="og:description" content="Don't forget" />
	<meta property="og:image" content="https://usememex.eu/og.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="Memex" />

	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="Memex" />
	<meta name="twitter:description" content="Don't forget" />
	<meta name="twitter:image" content="https://usememex.eu/og.png" />
</svelte:head>

<AppShell
	{home}
	value={page.params.id ?? ''}
	options={memexOptions}
	actions={memexActions}
	onchange={switchMemex}
>
	{#snippet toolbar()}
		{#if page.data.memex}
			<a
				class="icon center"
				href={home}
				aria-label={t('nav.chat')}
				aria-current={page.route.id === '/[id=uuid]' ? 'page' : undefined}
			>
				<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
					<path d="M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5A9 9 0 1 1 21 11.5Z" />
				</svg>
			</a>
			<a
				class="icon center"
				href={resolve('/[id=uuid]/contents', { id: page.data.memex.id })}
				aria-label={t('contents.heading')}
				aria-current={page.route.id === '/[id=uuid]/contents' ? 'page' : undefined}
			>
				<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
					<ellipse cx="12" cy="5" rx="9" ry="3" />
					<path d="M3 5v14a9 3 0 0 0 18 0V5" />
					<path d="M3 12a9 3 0 0 0 18 0" />
				</svg>
			</a>
		{/if}
		<a
			class="icon center"
			href={page.data.memex
				? resolve('/[id=uuid]/settings', { id: page.data.memex.id })
				: resolve('/settings')}
			aria-label={t(page.data.memex ? 'settings.memexHeading' : 'settings.appHeading')}
			aria-current={page.route.id === '/[id=uuid]/settings' || page.route.id === '/settings'
				? 'page'
				: undefined}
		>
			<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
				<path
					d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
				/>
				<circle cx="12" cy="12" r="3" />
			</svg>
		</a>
	{/snippet}
	{@render children()}
</AppShell>

<style>
	.icon {
		position: relative;
		flex: none;
		inline-size: 2.25rem;
		block-size: 2.25rem;
		border-radius: var(--radius);
		color: var(--ink-soft);
		transition:
			color 120ms ease,
			background-color 120ms ease;
	}

	.icon:hover {
		background: var(--fill);
		color: var(--ink);
	}

	.icon[aria-current] {
		color: var(--accent);
	}

	.icon[aria-current]::after {
		content: '';
		position: absolute;
		inset-inline: var(--space-2);
		inset-block-end: 0;
		block-size: 2px;
		border-radius: var(--radius-full);
		background: currentColor;
	}
</style>
