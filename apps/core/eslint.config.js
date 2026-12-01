import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
	{ ignores: ["dist", "coverage"] },
	js.configs.recommended,
	...tseslint.configs.recommended,
	{
		rules: {
			"no-warning-comments": "error",
			"@typescript-eslint/no-unused-vars": [
				"error",
				{ argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
			],
			"@typescript-eslint/no-non-null-assertion": "off",
		},
	},
	{
		files: ["src/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: ["node:*", "react", "react-native", "react-native-*", "expo*"],
							message: "The core runs in the client and the server.",
						},
					],
				},
			],
		},
	},
);
