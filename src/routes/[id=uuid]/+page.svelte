<script lang="ts">
	import Chat from '#lib/Chat.svelte';

	let { data } = $props();
</script>

<Chat id={data.memex.id} question={data.question} />
