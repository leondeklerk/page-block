import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowser } from "./browser-mock";

const NOW = new Date(2026, 0, 15, 12).getTime();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

type Mock = ReturnType<typeof createBrowser>;

function site(entry: object = {}) {
	return { "example.com": { opened: 0, limit: 2, interval: "h", multiplier: 1, intervalStart: null, ...entry } };
}

async function load(options?: Parameters<typeof createBrowser>[0]) {
	const mock = createBrowser(options);
	vi.resetModules();
	await import("../background");
	await flushPromises();
	return mock;
}

function visit(mock: Mock, url: string | undefined, tabId = 1) {
	return mock.browser.tabs.onUpdated.dispatch(tabId, {}, { url });
}

function reload(mock: Mock, details: Partial<{ tabId: number; frameId: number; url: string; transitionType: string }> = {}) {
	return mock.browser.webNavigation.onCommitted.dispatch({
		tabId: 1,
		frameId: 0,
		url: "https://example.com/",
		transitionType: "reload",
		...details,
	});
}

function opened(mock: Mock) {
	return (mock.data["example.com"] as { opened: number }).opened;
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(NOW);
});

afterEach(() => {
	vi.useRealTimers();
});

describe("visits", () => {
	it.each([["http://example.com/"], ["about:blank"], [undefined]])("ignores %s", async (url) => {
		const mock = await load({ storage: site() });

		await visit(mock, url);

		expect(mock.browser.storage.local.get).not.toHaveBeenCalled();
	});

	it("allows sites that aren't monitored", async () => {
		const mock = await load({ storage: site() });

		await visit(mock, "https://other.com/");

		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
		expect(mock.browser.storage.local.set).not.toHaveBeenCalled();
	});

	it("counts the first visit", async () => {
		const mock = await load({ storage: site() });

		await mock.browser.tabs.onCreated.dispatch({ id: 1 });
		await visit(mock, "https://example.com/");

		expect(mock.data["example.com"]).toEqual(site({ opened: 1, intervalStart: NOW })["example.com"]);
	});

	it("doesn't count refreshes or navigation within the site", async () => {
		const mock = await load({ storage: site({ limit: 1 }) });

		await visit(mock, "https://example.com/");
		await visit(mock, "https://example.com/");
		await visit(mock, "https://example.com/page");

		expect(opened(mock)).toBe(1);
		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
	});

	it("counts returning from another site", async () => {
		const mock = await load({ storage: site({ limit: 5 }) });

		await visit(mock, "https://example.com/");
		await visit(mock, "https://other.com/");
		await visit(mock, "https://example.com/");

		expect(opened(mock)).toBe(2);
	});

	it("counts each tab", async () => {
		const mock = await load({ storage: site({ limit: 5 }) });

		await visit(mock, "https://example.com/", 1);
		await visit(mock, "https://example.com/", 2);

		expect(opened(mock)).toBe(2);
	});

	it("counts a tab once while its check is pending", async () => {
		const mock = await load({ storage: site({ limit: 5 }) });

		await Promise.all([visit(mock, "https://example.com/"), visit(mock, "https://example.com/")]);

		expect(opened(mock)).toBe(1);
	});

	it("forgets closed tabs", async () => {
		const mock = await load({ storage: site({ limit: 5 }) });

		await visit(mock, "https://example.com/");
		await mock.browser.tabs.onRemoved.dispatch(1);
		await visit(mock, "https://example.com/");

		expect(opened(mock)).toBe(2);
	});

	it("closes the tab when the limit is reached", async () => {
		const mock = await load({ storage: site({ opened: 2, intervalStart: NOW - HOUR / 2 }) });

		await visit(mock, "https://example.com/");

		expect(mock.browser.tabs.remove).toHaveBeenCalledWith(1);
		expect(mock.data).toEqual(site({ opened: 2, intervalStart: NOW - HOUR / 2 }));
	});

	it("checks a blocked tab again on its next update", async () => {
		const mock = await load({ storage: site({ opened: 2, intervalStart: NOW }) });

		await visit(mock, "https://example.com/");
		await visit(mock, "https://example.com/");

		expect(mock.browser.tabs.remove).toHaveBeenCalledTimes(2);
	});

	it.each([
		["h", 2, 2 * HOUR],
		["d", 3, 3 * DAY],
		["w", 2, 2 * WEEK],
	])("resets the count after %s × %i", async (interval, multiplier, duration) => {
		const within = await load({ storage: site({ opened: 2, interval, multiplier, intervalStart: NOW - duration + 1 }) });
		await visit(within, "https://example.com/");
		expect(within.browser.tabs.remove).toHaveBeenCalled();

		const after = await load({ storage: site({ opened: 2, interval, multiplier, intervalStart: NOW - duration - 1 }) });
		await visit(after, "https://example.com/");
		expect(after.browser.tabs.remove).not.toHaveBeenCalled();
		expect(opened(after)).toBe(1);
	});

	it("uses a multiplier of 1 for entries without one", async () => {
		const mock = await load({ storage: site({ opened: 2, multiplier: undefined, intervalStart: NOW - HOUR - 1 }) });

		await visit(mock, "https://example.com/");

		expect(opened(mock)).toBe(1);
	});

	it("doesn't extend the interval with later visits", async () => {
		const mock = await load({ storage: site() });

		await visit(mock, "https://example.com/", 1);
		vi.setSystemTime(NOW + 50 * 60 * 1000);
		await visit(mock, "https://example.com/", 2);
		vi.setSystemTime(NOW + HOUR + 1);
		await visit(mock, "https://example.com/", 3);

		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
		expect(mock.data).toEqual(site({ opened: 1, intervalStart: NOW + HOUR + 1 }));
	});

	it("starts a new interval for entries saved before intervals were tracked", async () => {
		const mock = await load({ storage: { "example.com": { opened: 5, limit: 2, interval: "h", multiplier: 1, lastOpenedOnAt: NOW } } });

		await visit(mock, "https://example.com/");

		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
		expect(mock.data["example.com"]).toMatchObject({ opened: 1, intervalStart: NOW });
	});

	it("resets the count for an unknown interval", async () => {
		const mock = await load({ storage: site({ opened: 2, interval: "x", intervalStart: NOW }) });

		await visit(mock, "https://example.com/");

		expect(opened(mock)).toBe(1);
	});
});

describe("tabs open at startup", () => {
	it("aren't counted or closed", async () => {
		const mock = await load({ storage: site({ opened: 2, intervalStart: NOW }), tabs: [{ id: 1, url: "https://example.com/" }] });

		await visit(mock, "https://example.com/");

		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
		expect(opened(mock)).toBe(2);
	});

	it("count when they navigate to the site", async () => {
		const mock = await load({
			storage: site({ limit: 5 }),
			tabs: [{ id: 1, url: "https://other.com/" }, { id: 2, url: "about:home" }, { id: 3 }],
		});

		await visit(mock, "https://example.com/", 1);
		await visit(mock, "https://example.com/", 2);
		await visit(mock, "https://example.com/", 3);

		expect(opened(mock)).toBe(3);
	});

	it("are known before updates are checked", async () => {
		const mock = createBrowser({ storage: site({ opened: 2, intervalStart: NOW }) });
		let resolveTabs!: (tabs: { id: number; url: string }[]) => void;
		mock.browser.tabs.query.mockReturnValueOnce(new Promise((resolve) => (resolveTabs = resolve)));
		vi.resetModules();
		await import("../background");

		const update = visit(mock, "https://example.com/");
		resolveTabs([{ id: 1, url: "https://example.com/" }]);
		await update;

		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
	});
});

describe("unloaded tabs", () => {
	function createUnloaded(mock: Mock, url: string) {
		return mock.browser.tabs.onCreated.dispatch({ id: 1, url, discarded: true });
	}

	it("aren't counted or closed when they load", async () => {
		const mock = await load({ storage: site({ opened: 2, intervalStart: NOW }) });

		await createUnloaded(mock, "https://example.com/");
		await visit(mock, "https://example.com/");

		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
		expect(opened(mock)).toBe(2);
	});

	it("count when they navigate to the site", async () => {
		const mock = await load({ storage: site() });

		await createUnloaded(mock, "about:blank");
		await visit(mock, "https://example.com/");

		expect(opened(mock)).toBe(1);
	});
});

describe("limit page", () => {
	it("replaces the tab when enabled", async () => {
		const mock = await load({ storage: { ...site({ opened: 2, intervalStart: NOW }), "#settings": { showLimitPage: true } } });

		await visit(mock, "https://example.com/");

		expect(mock.browser.tabs.update).toHaveBeenCalledWith(1, { url: "moz-extension://uuid/limit-reached.html?site=example.com" });
		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
	});
});

describe("tabs opened from the same site", () => {
	async function openFrom(mock: Mock, openerTabId: number, url: string, tabId = 2) {
		await mock.browser.tabs.onCreated.dispatch({ id: tabId, openerTabId });
		await mock.browser.tabs.onUpdated.dispatch(tabId, {}, { url, openerTabId });
	}

	const ignored = { "#settings": { ignoreSameSiteTabs: true } };

	it("count by default", async () => {
		const mock = await load({ storage: site({ limit: 5 }) });

		await visit(mock, "https://example.com/");
		await openFrom(mock, 1, "https://example.com/page");

		expect(opened(mock)).toBe(2);
	});

	it("aren't counted or closed when ignored", async () => {
		const mock = await load({ storage: { ...site(), ...ignored } });

		await visit(mock, "https://example.com/");
		await visit(mock, "https://example.com/", 3);
		await openFrom(mock, 1, "https://example.com/page");

		expect(opened(mock)).toBe(2);
		expect(mock.browser.tabs.remove).not.toHaveBeenCalled();
	});

	it("count when opened from another site", async () => {
		const mock = await load({ storage: { ...site({ limit: 5 }), ...ignored } });

		await visit(mock, "https://other.com/");
		await openFrom(mock, 1, "https://example.com/");

		expect(opened(mock)).toBe(1);
	});

	it("count when returning to the site later", async () => {
		const mock = await load({ storage: { ...site({ limit: 5 }), ...ignored } });

		await visit(mock, "https://example.com/");
		await openFrom(mock, 1, "https://other.com/");
		await mock.browser.tabs.onUpdated.dispatch(2, {}, { url: "https://example.com/", openerTabId: 1 });

		expect(opened(mock)).toBe(2);
	});
});

describe("refreshes", () => {
	const countReloads = (enabled: boolean) => ({ "#settings": { countReloads: enabled } });

	it("aren't listened to without the webNavigation permission", async () => {
		const mock = await load();

		expect(mock.browser.webNavigation.onCommitted.addListener).not.toHaveBeenCalled();
	});

	it("are listened to once the permission is granted", async () => {
		const mock = await load();

		await mock.browser.permissions.request({ permissions: ["webNavigation"] });
		await mock.browser.permissions.request({ permissions: ["webNavigation"] });

		expect(mock.browser.webNavigation.onCommitted.addListener).toHaveBeenCalledOnce();
	});

	it("are listened to when the permission was granted before startup", async () => {
		const mock = await load({ permissions: ["webNavigation"] });

		expect(mock.browser.webNavigation.onCommitted.addListener).toHaveBeenCalledOnce();
	});

	it("count when enabled", async () => {
		const mock = await load({ storage: { ...site(), ...countReloads(true) }, permissions: ["webNavigation"] });

		await visit(mock, "https://example.com/");
		await reload(mock);
		expect(opened(mock)).toBe(2);

		await reload(mock);
		expect(mock.browser.tabs.remove).toHaveBeenCalledWith(1);
	});

	it.each([
		["disabled", countReloads(false)],
		["not configured", {}],
	])("don't count when %s", async (_, settings) => {
		const mock = await load({ storage: { ...site(), ...settings }, permissions: ["webNavigation"] });

		await visit(mock, "https://example.com/");
		await reload(mock);

		expect(opened(mock)).toBe(1);
	});

	it.each([
		["in frames", { frameId: 1 }],
		["for other navigation", { transitionType: "link" }],
		["for http pages", { url: "http://example.com/" }],
	])("are ignored %s", async (_, details) => {
		const mock = await load({ storage: { ...site(), ...countReloads(true) }, permissions: ["webNavigation"] });

		await reload(mock, details);

		expect(opened(mock)).toBe(0);
	});
});
