import { getSettings } from "./settings";
import { isInInterval, type Site } from "./sites";

const tabDomains: Record<number, string> = {};
const pending: Record<number, boolean> = {};

const reloadPermission: browser.permissions.Permissions = { permissions: ["webNavigation"] };

// Tabs that are already open when the extension starts, e.g. after a browser restart, aren't new visits
const existingTabsRecorded = browser.tabs.query({}).then((tabs) => {
	for (const tab of tabs) {
		tabDomains[tab.id!] = hostnameOf(tab);
	}
});

browser.tabs.onCreated.addListener((tab) => {
	// Unloaded tabs, like the ones a restored session creates, are already on their site
	tabDomains[tab.id!] = tab.discarded ? hostnameOf(tab) : "";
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
			const result = (await isOpenedFromSite(tabId, tab.openerTabId, currentHostname)) || (await checkIfTabAllowed(tab.url, tabId));
			if (result) {
				tabDomains[tabId] = currentHostname;
			}
			pending[tabId] = false;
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
