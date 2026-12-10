/// <reference types="vitest/config" />
import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import vueDevTools from "vite-plugin-vue-devtools";

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [vue(), tailwindcss(), vueDevTools()],
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
	server: {
		port: 8080,
	},
	build: {
		rolldownOptions: {
			input: {
				popup: fileURLToPath(new URL("./index.html", import.meta.url)),
				settings: fileURLToPath(new URL("./settings.html", import.meta.url)),
				"limit-reached": fileURLToPath(new URL("./limit-reached.html", import.meta.url)),
				background: fileURLToPath(new URL("./src/background.ts", import.meta.url)),
			},
			output: {
				// The manifest refers to the background script by name
				entryFileNames: (chunk) => (chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js"),
			},
		},
	},
	test: {
		environment: "jsdom",
		unstubGlobals: true,
		coverage: {
			include: ["src/**/*.{ts,vue}"],
			exclude: ["src/**/__tests__/**"],
			thresholds: {
				100: true,
			},
		},
	},
});
