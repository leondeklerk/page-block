import { flushPromises } from "@vue/test-utils";
import { beforeEach, expect, it, vi } from "vitest";
import { createBrowser } from "./browser-mock";

beforeEach(() => {
	document.body.innerHTML = '<div id="app"></div>';
	vi.resetModules();
	createBrowser();
});

it("mounts the popup", async () => {
	await import("../main");
	await flushPromises();

	expect(document.body.textContent).toContain("Set monitored site");
});

it("mounts the settings page", async () => {
	await import("../settings-main");
	await flushPromises();

	expect(document.body.textContent).toContain("Count page refreshes as visits");
});

it("mounts the limit reached page", async () => {
	await import("../limit-reached-main");
	await flushPromises();

	expect(document.body.textContent).toContain("Limit reached");
});
