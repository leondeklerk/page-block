import { SETTINGS_KEY } from "./settings";

export type Interval = "h" | "d" | "w";

export type Site = {
	opened: number;
	limit: number;
	multiplier?: number;
	interval: Interval;
	intervalStart: number | null;
	// Saved by versions before 1.4.0 instead of intervalStart. Those versions reset the count one interval after the last visit, so taking it as the start keeps that count until then.
	lastOpenedOnAt?: number | null;
};

const intervalNames = {
	h: ["hour", "hours"],
	d: ["day", "days"],
	w: ["week", "weeks"],
} as const;

export function intervalEnd({ intervalStart, lastOpenedOnAt, interval, multiplier = 1 }: Site) {
	const start = intervalStart ?? lastOpenedOnAt;
	if (!start) {
		return null;
	}

	const end = new Date(start);
	switch (interval) {
		case "h":
			return end.setHours(end.getHours() + multiplier);
		case "d":
			return end.setDate(end.getDate() + multiplier);
		case "w":
			return end.setDate(end.getDate() + 7 * multiplier);
		default:
			return null;
	}
}

export function isInInterval(site: Site, now = Date.now()) {
	const end = intervalEnd(site);
	return end !== null && now <= end;
}

export function visitsUsed(site: Site, now = Date.now()) {
	return isInInterval(site, now) ? site.opened : 0;
}

export function describeInterval({ interval, multiplier = 1 }: Pick<Site, "interval" | "multiplier">) {
	const [singular, plural] = intervalNames[interval];
	return `${multiplier} ${multiplier > 1 ? plural : singular}`;
}

export function describeVisits(count: number) {
	return `${count} ${count > 1 ? "times" : "time"}`;
}

export async function getSites(): Promise<Record<string, Site>> {
	const data = await browser.storage.local.get();
	delete data[SETTINGS_KEY];
	return data;
}

export async function removeAllSites() {
	await browser.storage.local.remove(Object.keys(await getSites()));
}
