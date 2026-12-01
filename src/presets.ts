import type { CompanionPresetDefinitions, CompanionPresetSection } from '@companion-module/base'
import { COLOURS } from './feedbacks.js'
import type { ModuleSchema } from './main.js'
import type ModuleInstance from './main.js'

// Ready-made buttons for each flow: start or stop with the flow's status on
// the button, mute or unmute, and clear the transcript.
export function UpdatePresets(self: ModuleInstance): void {
	const presets: CompanionPresetDefinitions<ModuleSchema> = {}
	const structure: CompanionPresetSection<ModuleSchema>[] = []

	for (const flow of self.flows) {
		const id = flow.flow_id
		const variable = (name: string) => `$(${self.label}:${id}_${name})`

		presets[`${id}_start_stop`] = {
			type: 'simple',
			name: `Start or stop ${flow.name}`,
			style: {
				text: `${variable('name')}\\n${variable('status')}`,
				size: 'auto',
				color: COLOURS.white,
				bgcolor: COLOURS.black,
			},
			steps: [{ down: [{ actionId: 'start_stop', options: { flow: id } }], up: [] }],
			feedbacks: [
				{ feedbackId: 'flow_phase', options: { flow: id, phase: 'generating' }, style: { bgcolor: COLOURS.running } },
				{ feedbackId: 'flow_phase', options: { flow: id, phase: 'listening' }, style: { bgcolor: COLOURS.busy } },
				{ feedbackId: 'flow_phase', options: { flow: id, phase: 'starting' }, style: { bgcolor: COLOURS.busy } },
				{ feedbackId: 'flow_phase', options: { flow: id, phase: 'stopping' }, style: { bgcolor: COLOURS.busy } },
				{ feedbackId: 'flow_phase', options: { flow: id, phase: 'errored' }, style: { bgcolor: COLOURS.error } },
				{ feedbackId: 'flow_unreachable', options: { flow: id }, style: { bgcolor: COLOURS.error } },
			],
		}

		presets[`${id}_mute_unmute`] = {
			type: 'simple',
			name: `Mute or unmute ${flow.name}`,
			style: { text: 'Mute', size: 'auto', color: COLOURS.white, bgcolor: COLOURS.black },
			steps: [{ down: [{ actionId: 'mute_unmute', options: { flow: id } }], up: [] }],
			feedbacks: [
				{ feedbackId: 'flow_muted', options: { flow: id }, style: { bgcolor: COLOURS.muted, text: 'Muted' } },
			],
		}

		presets[`${id}_clear`] = {
			type: 'simple',
			name: `Clear the transcript of ${flow.name}`,
			style: { text: 'Clear', size: 'auto', color: COLOURS.white, bgcolor: COLOURS.black },
			steps: [{ down: [{ actionId: 'clear', options: { flow: id } }], up: [] }],
			feedbacks: [],
		}

		structure.push({
			id,
			name: flow.name,
			definitions: [
				{
					id: `${id}_buttons`,
					name: flow.name,
					type: 'simple',
					presets: [`${id}_start_stop`, `${id}_mute_unmute`, `${id}_clear`],
				},
			],
		})
	}

	self.setPresetDefinitions(structure, presets)
}
