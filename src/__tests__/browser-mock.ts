import { vi } from "vitest";

type Permissions = { permissions?: string[] };
type Tab = { id?: number; url?: string; discarded?: boolean; openerTabId?: number };

export function createEvent<Args extends unknown[]>() {
	const listeners = new Set<(...args: Args) => unknown>();
	return {
		addListener: vi.fn((listener: (...args: Args) => unknown) => {
			listeners.add(listener);
		}),
		hasListener: (listener: (...args: Args) => unknown) => listeners.has(listener),
		dispatch: (...args: Args) => Promise.all([...listeners].map((listener) => listener(...args))),
	};
}

// Stored values are structured clones, as in Firefox, so storing a reactive proxy fails here too.
export function createBrowser({
	storage = {},
	permissions = [],
	tabs = [],
	tabValues = {},
	sessions = true,
}: {
	storage?: Record<string, unknown>;
	permissions?: string[];
	tabs?: Tab[];
	// Session values per tab, as Firefox restores them with a tab
	tabValues?: Record<number, Record<string, unknown>>;
	// Firefox for Android has no sessions API
	sessions?: boolean;
} = {}) {
	const data: Record<string, unknown> = structuredClone(storage);
	const values: Record<number, Record<string, unknown>> = structuredClone(tabValues);
	const granted = new Set(permissions);
	const onAdded = createEvent<[Permissions]>();

	const browser = {
		storage: {
			local: {
				get: vi.fn(async (keys?: string | string[] | null) => {
					const requested = keys == null ? Object.keys(data) : [keys].flat();
					return structuredClone(Object.fromEntries(requested.filter((key) => key in data).map((key) => [key, data[key]])));
				}),
				set: vi.fn(async (items: Record<string, unknown>) => {
					Object.assign(data, structuredClone(items));
				}),
				remove: vi.fn(async (keys: string | string[]) => {
					for (const key of [keys].flat()) {
						delete data[key];
					}
				}),
			},
		},
		tabs: {
			query: vi.fn(async (): Promise<Tab[]> => structuredClone(tabs)),
			remove: vi.fn<(tabId: number) => Promise<void>>(async () => {}),
			update: vi.fn<(tabId: number, properties: { url: string }) => Promise<void>>(async () => {}),
			getCurrent: vi.fn(async (): Promise<Tab> => ({ id: 1 })),
			onCreated: createEvent<[Tab]>(),
			onUpdated: createEvent<[number, object, Tab]>(),
			onRemoved: createEvent<[number]>(),
		},
		permissions: {
			contains: vi.fn(async ({ permissions = [] }: Permissions) => permissions.every((permission) => granted.has(permission))),
			request: vi.fn(async (request: Permissions) => {
				request.permissions?.forEach((permission) => granted.add(permission));
				await onAdded.dispatch(request);
				return true;
			}),
			remove: vi.fn(async ({ permissions = [] }: Permissions) => {
				permissions.forEach((permission) => granted.delete(permission));
				return true;
			}),
			onAdded,
		},
		sessions: sessions
			? {
					getTabValue: vi.fn(async (tabId: number, key: string) => structuredClone(values[tabId]?.[key])),
					setTabValue: vi.fn(async (tabId: number, key: string, value: unknown) => {
						values[tabId] = { ...values[tabId], [key]: structuredClone(value) };
					}),
				}
			: undefined,
		webNavigation: {
			onCommitted: createEvent<[{ tabId: number; frameId: number; url: string; transitionType: string }]>(),
		},
		runtime: {
			openOptionsPage: vi.fn(async () => {}),
			getURL: (path: string) => `moz-extension://uuid/${path}`,
		},
	};

	vi.stubGlobal("browser", browser);
	return { browser, data, granted, values };
}
