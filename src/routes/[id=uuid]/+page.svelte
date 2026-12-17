<script lang="ts">
	import Chat from '#lib/Chat.svelte';

	let { data } = $props();
</script>

{#key data.memex.id}
	<Chat id={data.memex.id} />
{/key}
