<template>
	<main class="max-w-xl mx-auto p-8 dark:text-gray-200">
		<h1 class="text-2xl mb-6">Page Block settings</h1>
		<template v-if="!loading">
			<div class="flex flex-col gap-4">
				<label
					v-for="option of options"
					:key="option.key"
					class="flex flex-row items-start cursor-pointer"
				>
					<input
						:checked="settings[option.key]"
						type="checkbox"
						class="rounded mt-1"
						@change="setOption(option.key, $event)"
					/>
					<div class="ml-2">
						<div>{{ option.label }}</div>
						<p class="text-sm text-gray-600 dark:text-gray-400">{{ option.description }}</p>
					</div>
				</label>
			</div>

			<div class="border-2 rounded-lg border-red-600 dark:border-red-500 mt-8 p-2">
				<button
					class="w-full transition-all rounded-lg shadow-lg p-2"
					:class="{
						'bg-red-600 dark:bg-red-500 hover:bg-red-700 dark:hover:bg-red-600 cursor-pointer': allowClear,
						'bg-gray-800 dark:bg-gray-900 text-gray-400 cursor-not-allowed': !allowClear,
					}"
					type="button"
					:disabled="!allowClear"
					@click="clear"
				>
					<i class="fa-solid fa-triangle-exclamation"></i>
					Remove all sites
				</button>
				<label class="p-2 text-yellow-600 flex flex-row items-center justify-center cursor-pointer">
					<input
						v-model="allowClear"
						class="rounded"
						type="checkbox"
					/>
					<span class="ml-2">I am aware this action cannot be reversed</span>
				</label>
				<p
					v-if="cleared"
					class="text-center text-sm"
				>
					All sites have been removed.
				</p>
			</div>
		</template>
	</main>
</template>

<script setup lang="ts">
import { ref, toRaw } from "vue";
import { defaultSettings, getSettings, saveSettings, type Settings } from "./settings";
import { removeAllSites } from "./sites";

const reloadPermission: browser.permissions.Permissions = { permissions: ["webNavigation"] };

const options: { key: keyof Settings; label: string; description: string }[] = [
	{
		key: "countReloads",
		label: "Count page refreshes as visits",
		description: "Refreshing a page counts towards the site's limit. Requires the permission to access browser activity during navigation.",
	},
	{
		key: "ignoreSameSiteTabs",
		label: "Don't count tabs opened from the same site",
		description: "A link opened in a new tab is part of the visit to the site it was opened from.",
	},
	{
		key: "showLimitPage",
		label: "Show a page when the limit is reached",
		description: "Instead of closing the tab, show when the site is available again.",
	},
	{
		key: "showUsage",
		label: "Show usage in the popup",
		description: "Show how many visits have been used in the current interval.",
	},
];

const loading = ref(true);
const settings = ref<Settings>({ ...defaultSettings });
const allowClear = ref(false);
const cleared = ref(false);

load();

async function load() {
	const stored = await getSettings();
	// The permission can also be revoked from the add-ons manager, without it refreshes aren't counted
	const hasPermission = await browser.permissions.contains(reloadPermission);
	settings.value = { ...stored, countReloads: stored.countReloads && hasPermission };
	loading.value = false;
}

async function setOption(key: keyof Settings, event: Event) {
	const checkbox = event.target as HTMLInputElement;

	// Permissions can only be requested directly from a user action, so this has to happen before anything else is awaited
	if (key === "countReloads" && checkbox.checked && !(await browser.permissions.request(reloadPermission))) {
		checkbox.checked = false;
		return;
	}

	settings.value[key] = checkbox.checked;
	// Storage can't clone the reactive proxy
	await saveSettings(toRaw(settings.value));

	if (key === "countReloads" && !checkbox.checked) {
		await browser.permissions.remove(reloadPermission);
	}
}

async function clear() {
	await removeAllSites();
	allowClear.value = false;
	cleared.value = true;
}
</script>
