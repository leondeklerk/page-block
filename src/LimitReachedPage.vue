<template>
	<main class="max-w-xl mx-auto p-8 text-center dark:text-gray-200">
		<h1 class="text-2xl mb-4">Limit reached</h1>
		<template v-if="entry">
			<p>{{ site }} can be visited {{ describeVisits(entry.limit) }} in {{ describeInterval(entry) }}.</p>
			<p
				v-if="availableAt"
				class="mt-2"
			>
				It's available again on {{ availableAt }}.
			</p>
		</template>
		<button
			class="mt-6 transition-all rounded-lg shadow-lg px-4 py-2 bg-emerald-500 hover:bg-emerald-600 dark:text-black cursor-pointer"
			type="button"
			@click="closeTab"
		>
			Close tab
		</button>
	</main>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { describeInterval, describeVisits, getSites, intervalEnd, type Site } from "./sites";

const site = new URLSearchParams(location.search).get("site") ?? "";
const entry = ref<Site>();

const availableAt = computed(() => {
	const end = entry.value && intervalEnd(entry.value);
	return end ? new Date(end).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
});

getSites().then((sites) => {
	entry.value = sites[site];
});

async function closeTab() {
	// The page always runs in a tab
	const tab = (await browser.tabs.getCurrent())!;
	await browser.tabs.remove(tab.id!);
}
</script>
