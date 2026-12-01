import { build } from "esbuild";

await build({
	bundle: true,
	platform: "node",
	target: "node24",
	format: "esm",
	banner: {
		js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
	},
	entryPoints: ["src/server.ts"],
	outfile: "dist/web.mjs",
});
