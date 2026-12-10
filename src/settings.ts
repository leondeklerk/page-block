// Stored next to the site entries, which are keyed by hostname. A hostname can't contain '#', so this never collides with a site.
export const SETTINGS_KEY = "#settings";

export type Settings = {
	countReloads: boolean;
	ignoreSameSiteTabs: boolean;
	showLimitPage: boolean;
	showUsage: boolean;
};

export const defaultSettings: Settings = {
	countReloads: false,
	ignoreSameSiteTabs: false,
	showLimitPage: false,
	showUsage: false,
};

export async function getSettings(): Promise<Settings> {
	const data = await browser.storage.local.get(SETTINGS_KEY);
	return { ...defaultSettings, ...data[SETTINGS_KEY] };
}

export async function saveSettings(settings: Settings) {
	await browser.storage.local.set({ [SETTINGS_KEY]: settings });
}
