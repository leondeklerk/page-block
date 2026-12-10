import { describe, expect, it } from "vitest";
import { defaultSettings, getSettings, saveSettings } from "../settings";
import { createBrowser } from "./browser-mock";

describe("getSettings", () => {
	it("returns the defaults when nothing is stored", async () => {
		createBrowser();

		expect(await getSettings()).toEqual(defaultSettings);
		expect(Object.values(defaultSettings).every((enabled) => !enabled)).toBe(true);
	});

	it("fills in defaults for settings that aren't stored", async () => {
		createBrowser({ storage: { "#settings": { showUsage: true } } });

		expect(await getSettings()).toEqual({ ...defaultSettings, showUsage: true });
	});
});

it("saveSettings stores the settings", async () => {
	const { data } = createBrowser();

	await saveSettings({ ...defaultSettings, countReloads: true });

	expect(data).toEqual({ "#settings": { ...defaultSettings, countReloads: true } });
});
