import type { CompanionActionDefinition } from '@companion-module/base'
import type { FlowCommand } from './api.js'
import { flowOption } from './flow_option.js'
import type ModuleInstance from './main.js'

type FlowOptions = { options: { flow: string } }

export type ActionsSchema = {
	start: FlowOptions
	stop: FlowOptions
	start_stop: FlowOptions
	restart: FlowOptions
	mute: FlowOptions
	unmute: FlowOptions
	mute_unmute: FlowOptions
	clear: FlowOptions
}

export function UpdateActions(self: ModuleInstance): void {
	// Every action targets one flow. Subscribing tells the module which flows
	// are on buttons, so it polls their status.
	const flowAction = (
		name: string,
		description: string,
		callback: (flowId: string) => Promise<void>,
	): CompanionActionDefinition<FlowOptions> => ({
		name,
		description,
		options: [flowOption(self)],
		optionsToMonitorForSubscribe: ['flow'],
		subscribe: (action) => self.watchFlow(action.id, action.options.flow),
		unsubscribe: (action) => self.unwatchFlow(action.id),
		callback: async (action) => callback(action.options.flow),
	})

	const run = (command: FlowCommand) => async (flowId: string) => self.runCommand(flowId, command)

	const currentStatus = async (flowId: string) => self.statuses.get(flowId) ?? (await self.refreshStatus(flowId))

	self.setActionDefinitions({
		start: flowAction('Start flow', 'Start captioning. The team is charged while the flow runs.', run('start')),
		stop: flowAction('Stop flow', 'Stop captioning', run('stop')),
		start_stop: flowAction(
			'Start or stop flow',
			'Stop the flow if it is running, otherwise start it',
			async (flowId) => {
				const status = await currentStatus(flowId)
				if (!status) return
				await self.runCommand(flowId, status.active ? 'stop' : 'start')
			},
		),
		restart: flowAction('Restart flow', 'Stop the flow and start it again', run('restart')),
		mute: flowAction('Mute captions', 'Stop showing captions while the flow keeps running', run('mute')),
		unmute: flowAction('Unmute captions', 'Show captions again', run('unmute')),
		mute_unmute: flowAction('Mute or unmute captions', 'Switch between muted and unmuted captions', async (flowId) => {
			const status = await currentStatus(flowId)
			if (!status) return
			await self.runCommand(flowId, status.muted ? 'unmute' : 'mute')
		}),
		clear: flowAction('Clear transcript', 'Clear the transcript an in-room flow is showing', run('clear')),
	})
}
