import { describe, expect, it } from "vitest";
import { describeInterval, describeVisits, getSites, intervalEnd, removeAllSites, visitsUsed, type Site } from "../sites";
import { createBrowser } from "./browser-mock";

const START = new Date(2026, 0, 15, 12).getTime();

function site(entry: Partial<Site> = {}): Site {
	return { opened: 3, limit: 5, interval: "h", multiplier: 1, intervalStart: START, ...entry };
}

describe("intervalEnd", () => {
	it.each([
		["h", 2, new Date(2026, 0, 15, 14)],
		["d", 3, new Date(2026, 0, 18, 12)],
		["w", 2, new Date(2026, 0, 29, 12)],
		["h", undefined, new Date(2026, 0, 15, 13)],
	] as const)("adds the interval %s × %s to the start", (interval, multiplier, end) => {
		expect(intervalEnd(site({ interval, multiplier }))).toBe(end.getTime());
	});

	it("is null without a start", () => {
		expect(intervalEnd(site({ intervalStart: null }))).toBeNull();
	});

	it("starts at the last visit for entries saved before intervals were tracked", () => {
		const legacy = site({ lastOpenedOnAt: START });
		delete (legacy as Partial<Site>).intervalStart;

		expect(intervalEnd(legacy)).toBe(new Date(2026, 0, 15, 13).getTime());
	});

	it("prefers the interval start over the last visit", () => {
		expect(intervalEnd(site({ lastOpenedOnAt: START - 1 }))).toBe(new Date(2026, 0, 15, 13).getTime());
	});

	it("is null for an unknown interval", () => {
		expect(intervalEnd(site({ interval: "x" as Site["interval"] }))).toBeNull();
	});
});

describe("visitsUsed", () => {
	it("counts the visits until the interval ends", () => {
		expect(visitsUsed(site(), START + 60 * 60 * 1000)).toBe(3);
	});

	it("is 0 once the interval has ended", () => {
		expect(visitsUsed(site(), START + 60 * 60 * 1000 + 1)).toBe(0);
	});

	it("is 0 without an interval", () => {
		expect(visitsUsed(site({ intervalStart: null }))).toBe(0);
	});
});

it.each([
	[1, "h", "1 hour"],
	[2, "d", "2 days"],
	[undefined, "w", "1 week"],
] as const)("describeInterval describes %s × %s", (multiplier, interval, text) => {
	expect(describeInterval({ multiplier, interval })).toBe(text);
});

it.each([
	[1, "1 time"],
	[3, "3 times"],
])("describeVisits describes %i", (count, text) => {
	expect(describeVisits(count)).toBe(text);
});

it("getSites leaves out the settings", async () => {
	createBrowser({ storage: { "example.com": site(), "#settings": { showUsage: true } } });

	expect(await getSites()).toEqual({ "example.com": site() });
});

it("removeAllSites keeps the settings", async () => {
	const { data } = createBrowser({ storage: { "example.com": site(), "other.com": site(), "#settings": { showUsage: true } } });

	await removeAllSites();

	expect(data).toEqual({ "#settings": { showUsage: true } });
});
