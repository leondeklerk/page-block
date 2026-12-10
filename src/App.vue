<template>
	<main class="w-96 p-4 dark:text-gray-200">
		<div v-if="loading"><i class="fa-solid fa-circle-notch fa-spin fa-2x"></i></div>
		<div v-else>
			<div class="flex flex-row items-center justify-between mb-2">
				<h1 class="font-semibold">Page Block</h1>
				<button
					class="p-1 cursor-pointer"
					type="button"
					title="Settings"
					@click="openSettings"
				>
					<i class="fa-solid fa-gear"></i>
				</button>
			</div>
			<div class="flex flex-col">
				<div class="flex flex-row border-b-2 border-gray-300 dark:border-gray-700 p-1">
					<div class="grow">Site</div>
					<div class="basis-1/6 ml-2 text-center">Interval</div>
					<div class="basis-1/6 ml-2 text-center">{{ showUsage ? "Visits" : "Limit" }}</div>
					<div class="basis-1/12 ml-2"></div>
				</div>
				<div
					v-for="[url, entry] of Object.entries(storedData)"
					:key="url"
					class="flex flex-row p-1"
				>
					<div class="grow min-w-0 truncate">{{ url }}</div>
					<div class="basis-1/6 ml-2 text-center">{{ intervalListText(entry) }}</div>
					<div class="basis-1/6 ml-2 text-center">{{ showUsage ? `${visitsUsed(entry)}/${entry.limit}` : entry.limit }}</div>
					<div
						class="basis-1/12 ml-2 text-[0.6rem] flex items-center justify-center justify-items-center cursor-pointer"
						@click="deleteFromStorage(url)"
					>
						<i class="fa-solid fa-x"></i>
					</div>
				</div>
				<div
					v-if="!Object.keys(storedData).length"
					class="p-1 text-gray-500 dark:text-gray-400"
				>
					No monitored sites
				</div>
			</div>
			<div class="border-2 rounded-lg border-gray-600 dark:border-gray-700 mt-4 p-2">
				<label class="block">
					<span class="">Site</span>
					<input
						:value="model"
						:disabled="true"
						type="text"
						class="dark:bg-gray-700 text-gray-700 dark:text-gray-400 mt-1 block w-full rounded-md dark:border-gray-700 border-gray-300 shadow-sm"
						placeholder=""
					/>
				</label>
				<label class="block mt-2">
					<span class="">Multiplier</span>
					<input
						v-model="multiplier"
						type="number"
						class="dark:bg-gray-700 input[type='number'] mt-1 block w-full rounded-md dark:border-gray-700 border-gray-300 shadow-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
						placeholder=""
						step="1"
					/>
					<p class="text-red-600 text-sm">{{ multiplierValidationError }}</p>
				</label>
				<label class="block mt-2">
					<span class="">Interval</span>
					<select
						v-model="interval"
						class="dark:bg-gray-700 block w-full mt-1 rounded-md dark:border-gray-700 border-gray-300 shadow-sm"
					>
						<option value="h">H - Hour</option>
						<option value="d">D - Day</option>
						<option value="w">W - Week</option>
					</select>
				</label>
				<label class="block mt-2">
					<span class="">Limit</span>
					<input
						v-model="limit"
						type="number"
						class="dark:bg-gray-700 input[type='number'] mt-1 block w-full rounded-md dark:border-gray-700 border-gray-300 shadow-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
						placeholder=""
						step="1"
					/>
				</label>

				<div class="text-center pt-2">{{ outputText }}</div>

				<button
					class="mt-4 transition-all w-full rounded-lg shadow-lg p-2 bg-emerald-500 hover:bg-emerald-600 dark:text-black"
					type="button"
					@click="addBlocked"
				>
					<i class="fa-solid fa-plus"></i>
					Set monitored site
				</button>
			</div>
		</div>
	</main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch, type Ref } from "vue";
import { z } from "zod";
import xss from "xss";
import { getSettings } from "./settings";
import { describeInterval, describeVisits, getSites, visitsUsed, type Interval, type Site } from "./sites";

const model = defineModel<string>();
const storedData: Ref<Record<string, Site>> = ref({});
const loading = ref(true);
const showUsage = ref(false);

const interval = ref<Interval>("h");
const limit = ref(1);
const multiplier = ref(1);

const multiplierValidationError = ref("");

onMounted(() => {
	browser.tabs
		.query({ active: true, currentWindow: true })
		.then((tabs) => {
			const currentTab = tabs[0];
			if (currentTab?.url?.startsWith("http")) {
				model.value = new URL(currentTab.url).hostname;
			}
		})
		.catch((err) => console.error(err))
		// Loads the current site's rule, so it has to wait for the hostname
		.finally(listStorage);
});

watch(limit, () => {
	validate();
});

const outputText = computed(() => {
	if (model.value && limit.value && multiplier.value && interval.value && validate()) {
		return `Allow ${model.value} ${describeVisits(limit.value)} in ${describeInterval({ interval: interval.value, multiplier: multiplier.value })}`;
	}
	return "-";
});

function validate() {
	limit.value = Number(xss(limit.value.toString()));

	const multiplierValue = Number(xss(multiplier.value.toString()));
	multiplier.value = multiplierValue;
	const multiplierResult = z
		.number()
		.min(1, {
			error: "Multiplier must be at least 1",
		})
		.safeParse(multiplierValue);

	if (!multiplierResult.success) {
		multiplierValidationError.value = multiplierResult.error.issues.map((issue) => issue.message).join(", ");
		return false;
	}

	multiplierValidationError.value = "";
	return true;
}

async function addBlocked() {
	if (model.value && validate()) {
		await setInStorage(model.value, 1, limit.value, interval.value, multiplier.value);
		await listStorage();
	}
}

async function listStorage() {
	const [sites, settings] = await Promise.all([getSites(), getSettings()]);
	storedData.value = sites;
	showUsage.value = settings.showUsage;

	if (!model.value) {
		loading.value = false;
		return;
	}

	const entry = storedData.value[model.value];

	if (entry) {
		interval.value = entry.interval;
		limit.value = entry.limit;
		multiplier.value = entry.multiplier || 1;
	}

	loading.value = false;
}

async function setInStorage(key: string, opened: number, limit: number, interval: Interval, multiplier: number) {
	const data: Record<string, Site> = {};
	data[key] = {
		opened,
		limit,
		interval,
		multiplier,
		intervalStart: Date.now(),
	};
	await browser.storage.local.set(data);
}

async function deleteFromStorage(key: string) {
	await browser.storage.local.remove(key);
	await listStorage();
}

async function openSettings() {
	await browser.runtime.openOptionsPage();
	window.close();
}

function intervalListText(entry: Site) {
	return `${entry.multiplier || 1} ${entry.interval}`;
}
</script>
