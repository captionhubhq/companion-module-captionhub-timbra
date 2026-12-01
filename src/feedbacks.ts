import { FLOW_PHASES, type FlowPhase } from './api.js'
import { flowOption } from './flow_option.js'
import type ModuleInstance from './main.js'

export const COLOURS = {
	white: 0xffffff,
	black: 0x000000,
	running: 0x007a33,
	busy: 0x00509e,
	error: 0xc00000,
	muted: 0x505050,
}

export type FeedbacksSchema = {
	flow_phase: { type: 'boolean'; options: { flow: string; phase: FlowPhase } }
	flow_muted: { type: 'boolean'; options: { flow: string } }
	flow_unreachable: { type: 'boolean'; options: { flow: string } }
}

export function UpdateFeedbacks(self: ModuleInstance): void {
	self.setFeedbackDefinitions({
		flow_phase: {
			name: 'Flow is in a phase',
			description: 'Change the button style while a flow is starting, running, stopped or in error',
			type: 'boolean',
			defaultStyle: { bgcolor: COLOURS.running, color: COLOURS.white },
			options: [
				flowOption(self),
				{
					type: 'dropdown',
					id: 'phase',
					label: 'Phase',
					choices: FLOW_PHASES,
					default: 'generating',
				},
			],
			callback: (feedback) => {
				self.watchFlow(feedback.id, feedback.options.flow)
				return self.statuses.get(feedback.options.flow)?.phase === feedback.options.phase
			},
			unsubscribe: (feedback) => self.unwatchFlow(feedback.id),
		},
		flow_muted: {
			name: 'Captions are muted',
			description: "Change the button style while a flow's captions are muted",
			type: 'boolean',
			defaultStyle: { bgcolor: COLOURS.muted, color: COLOURS.white },
			options: [flowOption(self)],
			callback: (feedback) => {
				self.watchFlow(feedback.id, feedback.options.flow)
				return self.statuses.get(feedback.options.flow)?.muted === true
			},
			unsubscribe: (feedback) => self.unwatchFlow(feedback.id),
		},
		flow_unreachable: {
			name: 'Flow status unavailable',
			description: "Change the button style while the module can't read a flow's status from CaptionHub",
			type: 'boolean',
			defaultStyle: { bgcolor: COLOURS.error, color: COLOURS.white },
			options: [flowOption(self)],
			callback: (feedback) => {
				self.watchFlow(feedback.id, feedback.options.flow)
				return self.unreachableFlowIds.has(feedback.options.flow)
			},
			unsubscribe: (feedback) => self.unwatchFlow(feedback.id),
		},
	})
}
