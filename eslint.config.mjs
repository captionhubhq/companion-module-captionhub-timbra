import { generateEslintConfig } from '@companion-module/tools/eslint/config.mjs'

const baseConfig = await generateEslintConfig({
	enableTypescript: true,
})

export default [
	...baseConfig,
	{
		// Tests import Vitest, which is a dev dependency and never ships in the package
		files: ['src/**/*.spec.ts'],
		rules: { 'n/no-unpublished-import': 'off' },
	},
]
