import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, it } from "vitest";
import LimitReachedPage from "../LimitReachedPage.vue";
import { createBrowser } from "./browser-mock";

const START = new Date(2026, 0, 15, 12).getTime();

async function mountPage(search: string, storage: Record<string, unknown> = {}) {
	window.history.replaceState(null, "", `/limit-reached.html${search}`);
	const mock = createBrowser({ storage });
	const wrapper = mount(LimitReachedPage);
	await flushPromises();
	return { wrapper, mock };
}

afterEach(() => {
	window.history.replaceState(null, "", "/");
});

it("shows the limit and when the site is available again", async () => {
	const { wrapper } = await mountPage("?site=example.com", {
		"example.com": { opened: 5, limit: 5, interval: "d", multiplier: 2, intervalStart: START },
	});

	const availableAt = new Date(2026, 0, 17, 12).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
	expect(wrapper.text()).toContain("example.com can be visited 5 times in 2 days.");
	expect(wrapper.text()).toContain(`It's available again on ${availableAt}.`);
});

it("leaves out the availability when no interval has started", async () => {
	const { wrapper } = await mountPage("?site=example.com", {
		"example.com": { opened: 0, limit: 1, interval: "h", multiplier: 1, intervalStart: null },
	});

	expect(wrapper.text()).toContain("example.com can be visited 1 time in 1 hour.");
	expect(wrapper.text()).not.toContain("available again");
});

it.each([
	["a site that's no longer monitored", "?site=example.com"],
	["no site", ""],
])("only shows the heading for %s", async (_, search) => {
	const { wrapper } = await mountPage(search);

	expect(wrapper.find("p").exists()).toBe(false);
	expect(wrapper.find("h1").text()).toBe("Limit reached");
});

it("closes its tab", async () => {
	const { wrapper, mock } = await mountPage("?site=example.com");
	mock.browser.tabs.getCurrent.mockResolvedValue({ id: 7 });

	await wrapper.find("button").trigger("click");
	await flushPromises();

	expect(mock.browser.tabs.remove).toHaveBeenCalledWith(7);
});
