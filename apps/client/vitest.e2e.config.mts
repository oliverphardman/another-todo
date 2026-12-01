import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const stub = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
	define: { __DEV__: true },
	resolve: {
		alias: {
			"react-native-svg": stub("./test/support/react-native-svg.tsx"),
			"react-native": "react-native-web",
		},
	},
	test: {
		environment: "jsdom",
		include: ["e2e/**/*.e2e.test.ts"],
		setupFiles: ["./test/support/setup.ts"],
		testTimeout: 30_000,
		hookTimeout: 30_000,
	},
});
