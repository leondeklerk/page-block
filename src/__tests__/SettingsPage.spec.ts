import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import SettingsPage from "../SettingsPage.vue";
import { defaultSettings } from "../settings";
import { createBrowser } from "./browser-mock";

async function mountSettings(options?: Parameters<typeof createBrowser>[0]) {
	const mock = createBrowser(options);
	const wrapper = mount(SettingsPage);
	await flushPromises();
	return { wrapper, mock };
}

function option(wrapper: VueWrapper, label: string) {
	return wrapper
		.findAll("label")
		.find((option) => option.text().startsWith(label))!
		.find<HTMLInputElement>("input");
}

function removeAllButton(wrapper: VueWrapper) {
	return wrapper.findAll("button").find((button) => button.text() === "Remove all sites")!;
}

it("shows the options once the settings are loaded", async () => {
	createBrowser();
	const wrapper = mount(SettingsPage);

	expect(wrapper.find("input").exists()).toBe(false);
	await flushPromises();
	expect(wrapper.findAll("input[type=checkbox]")).toHaveLength(5);
});

describe.each([
	["Don't count tabs opened from the same site", "ignoreSameSiteTabs"],
	["Show a page when the limit is reached", "showLimitPage"],
	["Show usage in the popup", "showUsage"],
] as const)("%s", (label, key) => {
	it("is off by default", async () => {
		const { wrapper } = await mountSettings();

		expect(option(wrapper, label).element.checked).toBe(false);
	});

	it("can be turned on and off", async () => {
		const { wrapper, mock } = await mountSettings();

		await option(wrapper, label).setValue(true);
		await flushPromises();
		expect(mock.data).toEqual({ "#settings": { ...defaultSettings, [key]: true } });

		await option(wrapper, label).setValue(false);
		await flushPromises();
		expect(mock.data).toEqual({ "#settings": defaultSettings });
	});

	it("shows the stored setting", async () => {
		const { wrapper } = await mountSettings({ storage: { "#settings": { [key]: true } } });

		expect(option(wrapper, label).element.checked).toBe(true);
	});
});

describe("Count page refreshes as visits", () => {
	const label = "Count page refreshes as visits";
	const enabled = { storage: { "#settings": { ...defaultSettings, countReloads: true } }, permissions: ["webNavigation"] };

	it("shows the stored setting", async () => {
		const { wrapper } = await mountSettings(enabled);

		expect(option(wrapper, label).element.checked).toBe(true);
	});

	it("is off when the permission was revoked", async () => {
		const { wrapper } = await mountSettings({ storage: enabled.storage });

		expect(option(wrapper, label).element.checked).toBe(false);
	});

	it("requests the permission when enabled", async () => {
		const { wrapper, mock } = await mountSettings();

		await option(wrapper, label).setValue(true);
		await flushPromises();

		expect(mock.browser.permissions.request).toHaveBeenCalledWith({ permissions: ["webNavigation"] });
		expect(mock.data).toEqual(enabled.storage);
	});

	it("stays off when the permission is denied", async () => {
		const { wrapper, mock } = await mountSettings();
		mock.browser.permissions.request.mockResolvedValue(false);

		await option(wrapper, label).setValue(true);
		await flushPromises();

		expect(option(wrapper, label).element.checked).toBe(false);
		expect(mock.browser.storage.local.set).not.toHaveBeenCalled();
	});

	it("removes the permission when disabled", async () => {
		const { wrapper, mock } = await mountSettings(enabled);

		await option(wrapper, label).setValue(false);
		await flushPromises();

		expect(mock.data).toEqual({ "#settings": defaultSettings });
		expect(mock.granted.has("webNavigation")).toBe(false);
	});
});

describe("Remove all sites", () => {
	const storage = {
		"example.com": { opened: 0, limit: 3, interval: "d", multiplier: 2, intervalStart: null },
		"other.com": { opened: 0, limit: 1, interval: "h", multiplier: 1, intervalStart: null },
		"#settings": { showUsage: true },
	};

	it("requires confirmation", async () => {
		const { wrapper } = await mountSettings({ storage });

		expect(removeAllButton(wrapper).attributes("disabled")).toBeDefined();
		await option(wrapper, "I am aware").setValue(true);
		expect(removeAllButton(wrapper).attributes("disabled")).toBeUndefined();
	});

	it("removes every site and keeps the settings", async () => {
		const { wrapper, mock } = await mountSettings({ storage });

		await option(wrapper, "I am aware").setValue(true);
		await removeAllButton(wrapper).trigger("click");
		await flushPromises();

		expect(mock.data).toEqual({ "#settings": { showUsage: true } });
		expect(wrapper.text()).toContain("All sites have been removed.");
		expect(removeAllButton(wrapper).attributes("disabled")).toBeDefined();
	});
});
