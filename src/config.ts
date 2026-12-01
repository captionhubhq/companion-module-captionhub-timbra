import type { SomeCompanionConfigField } from '@companion-module/base'

export type ModuleConfig = {
	server_url: string
	team_id: string
	poll_interval: number
}

export type ModuleSecrets = {
	api_key: string
}

export const DEFAULT_SERVER_URL = 'https://app.captionhub.com'

export function GetConfigFields(): SomeCompanionConfigField[] {
	return [
		{
			type: 'static-text',
			id: 'info',
			label: 'Connecting to CaptionHub',
			value:
				'Create an API key in CaptionHub under Team settings, API keys. The buttons can then control every Timbra flow that team owns.',
			width: 12,
		},
		{
			type: 'secret-text',
			id: 'api_key',
			label: 'API key',
			width: 12,
		},
		{
			type: 'textinput',
			id: 'team_id',
			label: 'Child team ID (optional)',
			tooltip: "Only for a parent team's key that should act on one of its child teams",
			width: 6,
			default: '',
		},
		{
			type: 'number',
			id: 'poll_interval',
			label: 'Check flow status every (seconds)',
			width: 6,
			min: 1,
			max: 60,
			default: 2,
		},
		{
			type: 'textinput',
			id: 'server_url',
			label: 'CaptionHub address',
			tooltip: 'Leave as it is unless CaptionHub support gives you another address',
			width: 12,
			default: DEFAULT_SERVER_URL,
		},
	]
}
