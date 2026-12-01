import type ModuleInstance from './main.js'

// Four variables per flow, named after its flow ID, such as
// $(timbra:a87scd5abt_status).
export type VariablesSchema = Record<string, string | boolean | undefined>

export function UpdateVariableDefinitions(self: ModuleInstance): void {
	const definitions: Record<string, { name: string }> = {}
	for (const flow of self.flows) {
		definitions[`${flow.flow_id}_name`] = { name: `${flow.name}: name` }
		definitions[`${flow.flow_id}_status`] = { name: `${flow.name}: status` }
		definitions[`${flow.flow_id}_phase`] = { name: `${flow.name}: phase` }
		definitions[`${flow.flow_id}_muted`] = { name: `${flow.name}: captions muted` }
	}
	self.setVariableDefinitions(definitions)
}

export function variableValuesFor(flowId: string, self: ModuleInstance): VariablesSchema {
	const status = self.statuses.get(flowId)
	const statusText = self.unreachableFlowIds.has(flowId) ? 'Offline' : (status?.human_state_short ?? '')
	return {
		[`${flowId}_name`]: self.flowName(flowId),
		[`${flowId}_status`]: statusText,
		[`${flowId}_phase`]: status?.phase ?? '',
		[`${flowId}_muted`]: status?.muted ?? false,
	}
}
