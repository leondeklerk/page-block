import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App.vue";
import { createBrowser } from "./browser-mock";

const NOW = new Date(2026, 0, 15, 12).getTime();
const HOUR = 60 * 60 * 1000;

type Mock = ReturnType<typeof createBrowser>;

async function mountPopup({ storage = {}, url }: { storage?: Record<string, unknown>; url?: string } = {}) {
	const mock = createBrowser({ storage });
	mock.browser.tabs.query.mockResolvedValue(url ? [{ url }] : []);
	const wrapper = mount(App);
	await flushPromises();
	return { wrapper, mock };
}

function form(wrapper: VueWrapper) {
	const [multiplier, limit] = wrapper.findAll<HTMLInputElement>("input[type=number]");
	return {
		site: wrapper.find<HTMLInputElement>("input[type=text]"),
		multiplier: multiplier!,
		limit: limit!,
		interval: wrapper.find<HTMLSelectElement>("select"),
		multiplierError: wrapper.find("p.text-red-600"),
		description: wrapper.find(".text-center.pt-2"),
	};
}

function button(wrapper: VueWrapper, text: string) {
	return wrapper.findAll("button").find((button) => button.text() === text)!;
}

function rows(wrapper: VueWrapper) {
	return wrapper.findAll(".fa-x").map((icon) => [...icon.element.closest(".p-1")!.children].map((cell) => cell.textContent.trim()));
}

async function setRule(wrapper: VueWrapper, { multiplier = 1, interval = "h", limit = 1 }) {
	await form(wrapper).multiplier.setValue(multiplier);
	await form(wrapper).interval.setValue(interval);
	await form(wrapper).limit.setValue(limit);
}

function entry(mock: Mock, site: string) {
	return mock.data[site];
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(NOW);
});

afterEach(() => {
	vi.useRealTimers();
});

describe("site list", () => {
	it("shows a spinner while loading", async () => {
		createBrowser();
		const wrapper = mount(App);

		expect(wrapper.find(".fa-spin").exists()).toBe(true);
		await flushPromises();
		expect(wrapper.find(".fa-spin").exists()).toBe(false);
	});

	it("lists the monitored sites without the settings", async () => {
		const { wrapper } = await mountPopup({
			storage: {
				"example.com": { opened: 0, limit: 3, interval: "d", multiplier: 2, intervalStart: null },
				"legacy.com": { opened: 0, limit: 5, interval: "w", intervalStart: null },
				"#settings": { countReloads: true },
			},
		});

		expect(rows(wrapper)).toEqual([
			["example.com", "2 d", "3", ""],
			["legacy.com", "1 w", "5", ""],
		]);
	});

	it("says when no sites are monitored", async () => {
		const { wrapper } = await mountPopup();

		expect(wrapper.text()).toContain("No monitored sites");
	});

	it("removes a site", async () => {
		const { wrapper, mock } = await mountPopup({
			storage: {
				"example.com": { opened: 0, limit: 3, interval: "d", multiplier: 2, intervalStart: null },
				"other.com": { opened: 0, limit: 1, interval: "h", multiplier: 1, intervalStart: null },
			},
		});

		await wrapper.find(".fa-x").element.parentElement!.click();
		await flushPromises();

		expect(Object.keys(mock.data)).toEqual(["other.com"]);
		expect(rows(wrapper).map(([site]) => site)).toEqual(["other.com"]);
	});
});

describe("form", () => {
	it("uses the hostname of the active tab", async () => {
		const { wrapper } = await mountPopup({ url: "https://example.com/inbox" });

		expect(form(wrapper).site.element.value).toBe("example.com");
		expect(form(wrapper).description.text()).toBe("Allow example.com 1 time in 1 hour");
	});

	it.each([
		["a browser page", "about:newtab"],
		["no active tab", undefined],
	])("has no site for %s", async (_, url) => {
		const { wrapper } = await mountPopup({ url });

		expect(form(wrapper).site.element.value).toBe("");
		expect(form(wrapper).description.text()).toBe("-");
	});

	it("logs when the active tab can't be read and still loads", async () => {
		const error = new Error("No access");
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
		const mock = createBrowser({ storage: { "example.com": { opened: 0, limit: 3, interval: "d", multiplier: 2, intervalStart: null } } });
		mock.browser.tabs.query.mockRejectedValue(error);

		const wrapper = mount(App);
		await flushPromises();

		expect(consoleError).toHaveBeenCalledWith(error);
		expect(rows(wrapper)).toEqual([["example.com", "2 d", "3", ""]]);
	});

	it.each([
		["the stored rule", { opened: 0, limit: 4, interval: "d", multiplier: 3, intervalStart: null }, "3"],
		["a multiplier of 1 for a rule without one", { opened: 0, limit: 4, interval: "d", intervalStart: null }, "1"],
	])("fills in %s of the current site", async (_, rule, multiplier) => {
		const { wrapper } = await mountPopup({ url: "https://example.com/", storage: { "example.com": rule } });

		expect(form(wrapper).multiplier.element.value).toBe(multiplier);
		expect(form(wrapper).interval.element.value).toBe("d");
		expect(form(wrapper).limit.element.value).toBe("4");
	});

	it.each([
		[{ limit: 1, multiplier: 1, interval: "h" }, "Allow example.com 1 time in 1 hour"],
		[{ limit: 2, multiplier: 3, interval: "h" }, "Allow example.com 2 times in 3 hours"],
		[{ limit: 1, multiplier: 1, interval: "d" }, "Allow example.com 1 time in 1 day"],
		[{ limit: 5, multiplier: 2, interval: "d" }, "Allow example.com 5 times in 2 days"],
		[{ limit: 1, multiplier: 1, interval: "w" }, "Allow example.com 1 time in 1 week"],
		[{ limit: 3, multiplier: 4, interval: "w" }, "Allow example.com 3 times in 4 weeks"],
	])("describes %o", async (rule, description) => {
		const { wrapper } = await mountPopup({ url: "https://example.com/" });

		await setRule(wrapper, rule);

		expect(form(wrapper).description.text()).toBe(description);
	});

	it("rejects a multiplier below 1 until it's corrected", async () => {
		const { wrapper } = await mountPopup({ url: "https://example.com/" });

		await form(wrapper).multiplier.setValue(-1);
		expect(form(wrapper).multiplierError.text()).toBe("Multiplier must be at least 1");
		expect(form(wrapper).description.text()).toBe("-");

		await form(wrapper).multiplier.setValue(2);
		expect(form(wrapper).multiplierError.text()).toBe("");
		expect(form(wrapper).description.text()).toBe("Allow example.com 1 time in 2 hours");
	});

	it("saves the rule for the current site", async () => {
		const { wrapper, mock } = await mountPopup({ url: "https://example.com/" });

		await setRule(wrapper, { multiplier: 2, interval: "d", limit: 3 });
		await button(wrapper, "Set monitored site").trigger("click");
		await flushPromises();

		expect(entry(mock, "example.com")).toEqual({ opened: 1, limit: 3, interval: "d", multiplier: 2, intervalStart: NOW });
		expect(rows(wrapper)).toEqual([["example.com", "2 d", "3", ""]]);
	});

	it("doesn't save an invalid rule", async () => {
		const { wrapper, mock } = await mountPopup({ url: "https://example.com/" });

		await form(wrapper).multiplier.setValue(0);
		await button(wrapper, "Set monitored site").trigger("click");
		await flushPromises();

		expect(form(wrapper).multiplierError.text()).toBe("Multiplier must be at least 1");
		expect(mock.browser.storage.local.set).not.toHaveBeenCalled();
	});

	it("doesn't save without a site", async () => {
		const { wrapper, mock } = await mountPopup();

		await button(wrapper, "Set monitored site").trigger("click");
		await flushPromises();

		expect(mock.browser.storage.local.set).not.toHaveBeenCalled();
	});

	it("keeps the entered rule when the list updates and the current site isn't monitored", async () => {
		const { wrapper } = await mountPopup({
			url: "https://example.com/",
			storage: { "other.com": { opened: 0, limit: 1, interval: "h", multiplier: 1, intervalStart: null } },
		});

		await setRule(wrapper, { multiplier: 3, interval: "w", limit: 2 });
		await wrapper.find(".fa-x").element.parentElement!.click();
		await flushPromises();

		expect(form(wrapper).description.text()).toBe("Allow example.com 2 times in 3 weeks");
	});
});

describe("usage", () => {
	const storage = {
		"example.com": { opened: 2, limit: 3, interval: "h", multiplier: 1, intervalStart: NOW - HOUR / 2 },
		"other.com": { opened: 4, limit: 5, interval: "h", multiplier: 1, intervalStart: NOW - 2 * HOUR },
	};

	it("is hidden by default", async () => {
		const { wrapper } = await mountPopup({ storage });

		expect(wrapper.find(".border-b-2").text()).toContain("Limit");
		expect(rows(wrapper).map((row) => row[2])).toEqual(["3", "5"]);
	});

	it("shows the visits of the current interval when enabled", async () => {
		const { wrapper } = await mountPopup({ storage: { ...storage, "#settings": { showUsage: true } } });

		expect(wrapper.find(".border-b-2").text()).toContain("Visits");
		expect(rows(wrapper).map((row) => row[2])).toEqual(["2/3", "0/5"]);
	});
});

it("opens the settings page and closes the popup", async () => {
	const close = vi.spyOn(window, "close").mockImplementation(() => {});
	const { wrapper, mock } = await mountPopup();

	await wrapper.find("button[title=Settings]").trigger("click");
	await flushPromises();

	expect(mock.browser.runtime.openOptionsPage).toHaveBeenCalled();
	expect(close).toHaveBeenCalled();
});
