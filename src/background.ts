import { getSettings } from "./settings";
import { isInInterval, type Site } from "./sites";

const tabDomains: Record<number, string> = {};
const pending: Record<number, boolean> = {};

const reloadPermission: browser.permissions.Permissions = { permissions: ["webNavigation"] };

// Firefox keeps session values with a tab when it restores it, after a restart or when reopening a closed tab or window.
// Firefox for Android has no sessions API, there restored tabs that load count as visits.
const sessions = browser.sessions as typeof browser.sessions | undefined;
const VISIT_KEY = "visit";
type Visit = { hostname: string; id: string };

// Tabs that are already open when the extension starts, e.g. after a browser restart, aren't new visits
const existingTabsRecorded = browser.tabs.query({}).then((tabs) => {
	for (const tab of tabs) {
		recordOpenTab(tab);
	}
});

browser.tabs.onCreated.addListener((tab) => {
	// Unloaded tabs, like the ones a restored session creates, are already on their site
	if (tab.discarded) {
		recordOpenTab(tab);
	} else {
		tabDomains[tab.id!] = "";
	}
});

browser.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
	await existingTabsRecorded;

	if (tab.url?.startsWith("https")) {
		const currentHostname = new URL(tab.url).hostname;

		if (tabDomains[tabId] !== currentHostname) {
			if (pending[tabId]) {
				return;
			}
			pending[tabId] = true;
			try {
				if (await isRestored(tabId, currentHostname)) {
					tabDomains[tabId] = currentHostname;
				} else if ((await isOpenedFromSite(tabId, tab.openerTabId, currentHostname)) || (await checkIfTabAllowed(tab.url, tabId))) {
					tabDomains[tabId] = currentHostname;
					await rememberVisit(tabId, currentHostname);
				}
			} finally {
				// A failed check must not stop the tab from being checked again
				delete pending[tabId];
			}
		}
	}
});

browser.tabs.onRemoved.addListener((tabId) => {
	delete tabDomains[tabId];
	delete pending[tabId];
});

// Refreshes don't change the hostname, so onUpdated skips them. Counting them needs the optional webNavigation permission, granted at runtime.
addReloadListener();
browser.permissions.onAdded.addListener(addReloadListener);

async function addReloadListener() {
	if ((await browser.permissions.contains(reloadPermission)) && !browser.webNavigation.onCommitted.hasListener(onReload)) {
		browser.webNavigation.onCommitted.addListener(onReload);
	}
}

async function onReload(details: browser.webNavigation._OnCommittedDetails) {
	if (details.frameId !== 0 || details.transitionType !== "reload" || !details.url.startsWith("https")) {
		return;
	}

	if ((await getSettings()).countReloads) {
		await checkIfTabAllowed(details.url, details.tabId);
	}
}

function recordOpenTab(tab: browser.tabs.Tab) {
	const hostname = hostnameOf(tab);
	tabDomains[tab.id!] = hostname;
	// Tabs opened before this version have no visit stored yet
	if (hostname) {
		rememberVisit(tab.id!, hostname).catch(console.error);
	}
}

// Each visit gets its own id, so a duplicated tab, which gets the original's session values, can be told apart from a restored one
async function rememberVisit(tabId: number, hostname: string) {
	const visit: Visit = { hostname, id: crypto.randomUUID() };
	await sessions?.setTabValue(tabId, VISIT_KEY, visit);
}

// A restored tab that loads the site it was on continues that visit. Firefox creates the tab that was selected as a new, empty tab and then loads its site, so without this it would look like a new visit.
async function isRestored(tabId: number, hostname: string) {
	const visit = (await sessions?.getTabValue(tabId, VISIT_KEY)) as Visit | undefined;
	if (visit?.hostname !== hostname) {
		return false;
	}

	const others = Object.keys(tabDomains)
		.map(Number)
		.filter((id) => id !== tabId && tabDomains[id] === hostname);
	const otherVisits = await Promise.all(others.map((id) => sessions!.getTabValue(id, VISIT_KEY) as Promise<Visit | undefined>));
	// The original tab is still open, so this one is a duplicate
	return !otherVisits.some((other) => other?.id === visit.id);
}

// A new tab opened from a link on the site is part of that visit
async function isOpenedFromSite(tabId: number, openerTabId: number | undefined, hostname: string) {
	return tabDomains[tabId] === "" && openerTabId !== undefined && tabDomains[openerTabId] === hostname && (await getSettings()).ignoreSameSiteTabs;
}

async function checkIfTabAllowed(url: string, tabId: number) {
	const hostname = new URL(url).hostname;

	const data: Record<string, Site> = await browser.storage.local.get(hostname);

	const siteData = data[hostname];

	if (!siteData) {
		return true;
	}

	const now = Date.now();

	// The interval starts at its first visit, later visits don't extend it
	if (isInInterval(siteData, now)) {
		if (siteData.opened >= siteData.limit) {
			await block(tabId, hostname);
			return false;
		}
	} else {
		siteData.opened = 0;
		siteData.intervalStart = now;
	}

	siteData.opened++;

	await browser.storage.local.set(data);
	return true;
}

async function block(tabId: number, hostname: string) {
	if ((await getSettings()).showLimitPage) {
		await browser.tabs.update(tabId, { url: browser.runtime.getURL(`limit-reached.html?site=${encodeURIComponent(hostname)}`) });
	} else {
		await browser.tabs.remove(tabId);
	}
}

function hostnameOf(tab: browser.tabs.Tab) {
	return tab.url?.startsWith("https") ? new URL(tab.url).hostname : "";
}
