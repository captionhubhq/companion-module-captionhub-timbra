import type { CompanionStaticUpgradeScript } from '@companion-module/base'
import type { ModuleConfig, ModuleSecrets } from './config.js'

// Upgrade scripts rewrite saved buttons when an action or option changes
// shape. Companion runs each one once per connection, so they are append-only.
export const UpgradeScripts: CompanionStaticUpgradeScript<ModuleConfig, ModuleSecrets>[] = []
