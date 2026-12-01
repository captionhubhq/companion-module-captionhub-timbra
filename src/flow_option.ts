import type { CompanionInputFieldDropdown } from '@companion-module/base'
import type ModuleInstance from './main.js'

// The flow picker shared by every action and feedback. It lists the team's
// flows by name, and also accepts a typed flow ID for a flow created after the
// list was last fetched.
export function flowOption(self: ModuleInstance): CompanionInputFieldDropdown<'flow'> {
	return {
		type: 'dropdown',
		id: 'flow',
		label: 'Flow',
		choices: self.flows.map((flow) => ({ id: flow.flow_id, label: flow.name })),
		default: self.flows[0]?.flow_id ?? '',
		allowCustom: true,
		minChoicesForSearch: 10,
	}
}
