// A Companion connection to CaptionHub Timbra, so an operator can start, stop
// and mute live captioning from a Stream Deck and see each flow's state on
// its buttons.
//
// The module asks the API for a flow's status on a timer. It only asks about
// flows that a button uses, so a team with many flows doesn't send one request
// per flow per tick.

import { InstanceBase, InstanceStatus, type SomeCompanionConfigField } from '@companion-module/base'
import {
	authorizationHeader,
	TimbraApiError,
	TimbraClient,
	timbraApiUrl,
	type Flow,
	type FlowCommand,
	type FlowStatus,
} from './api.js'
import { DEFAULT_SERVER_URL, GetConfigFields, type ModuleConfig, type ModuleSecrets } from './config.js'
import { UpdateActions, type ActionsSchema } from './actions.js'
import { UpdateFeedbacks, type FeedbacksSchema } from './feedbacks.js'
import { UpdatePresets } from './presets.js'
import { UpdateVariableDefinitions, variableValuesFor, type VariablesSchema } from './variables.js'
import { UpgradeScripts } from './upgrades.js'

export type ModuleSchema = {
	config: ModuleConfig
	secrets: ModuleSecrets
	actions: ActionsSchema
	feedbacks: FeedbacksSchema
	variables: VariablesSchema
}

export { UpgradeScripts }

// New flows show up in the dropdowns within this long, without a restart.
const FLOW_LIST_REFRESH_MS = 60_000

export default class ModuleInstance extends InstanceBase<ModuleSchema> {
	config!: ModuleConfig
	#flows: Flow[] = []
	readonly #statuses = new Map<string, FlowStatus>()
	// Flows whose last status check failed, so their buttons can show that
	// they are out of touch rather than look stopped.
	readonly #unreachableFlowIds = new Set<string>()

	#client: TimbraClient | undefined
	// Which flow each action or feedback on a button points at, keyed by that
	// action's or feedback's id. Its values are the flows worth polling.
	readonly #flowsInUse = new Map<string, string>()
	#pollTimer: NodeJS.Timeout | undefined
	#flowListTimer: NodeJS.Timeout | undefined
	// Goes up whenever the settings change. A polling round that started under
	// older settings sees the change when it finishes, and stops instead of
	// running alongside the new loop.
	#generation = 0
	// The errors logged since the last successful request. A connection that
	// stays down then logs each problem once, not on every status check.
	readonly #loggedErrors = new Set<string>()
	// Why the last button press failed, such as "Insufficient credit". It shows
	// as a warning on the connection until a press succeeds, because an operator
	// mid-show watches the Connections page, not the log.
	#failedAction: string | undefined

	// Read-only views for the actions, feedbacks, variables and presets. Only
	// this class changes the state behind them.
	get flows(): readonly Flow[] {
		return this.#flows
	}

	get statuses(): ReadonlyMap<string, FlowStatus> {
		return this.#statuses
	}

	get unreachableFlowIds(): ReadonlySet<string> {
		return this.#unreachableFlowIds
	}

	async init(config: ModuleConfig, _isFirstInit: boolean, secrets: ModuleSecrets): Promise<void> {
		this.updateDefinitions()
		await this.configUpdated(config, secrets)
	}

	async destroy(): Promise<void> {
		this.#stopTimers()
		this.#generation++
	}

	async configUpdated(config: ModuleConfig, secrets: ModuleSecrets): Promise<void> {
		this.config = config
		this.#stopTimers()
		this.#generation++
		this.#statuses.clear()
		this.#unreachableFlowIds.clear()
		this.#failedAction = undefined

		if (!secrets.api_key) {
			this.#client = undefined
			this.updateStatus(InstanceStatus.BadConfig, 'Enter an API key')
			return
		}

		this.#client = new TimbraClient({
			apiUrl: timbraApiUrl(config.server_url || DEFAULT_SERVER_URL),
			authorization: authorizationHeader(secrets.api_key.trim(), (config.team_id ?? '').trim()),
			fetch,
		})
		this.updateStatus(InstanceStatus.Connecting)

		await this.#refreshFlowList(this.#generation)
		// Each polling round catches and reports its own errors.
		void this.#poll(this.#generation)
	}

	getConfigFields(): SomeCompanionConfigField[] {
		return GetConfigFields()
	}

	updateDefinitions(): void {
		UpdateActions(this)
		UpdateFeedbacks(this)
		UpdatePresets(this)
		UpdateVariableDefinitions(this)
	}

	watchFlow(id: string, flowId: string): void {
		const isNewFlow = !this.#watchedFlowIds().has(flowId)
		this.#flowsInUse.set(id, flowId)
		// refreshStatus catches and reports its own errors
		if (isNewFlow && flowId) void this.refreshStatus(flowId)
	}

	unwatchFlow(id: string): void {
		this.#flowsInUse.delete(id)
	}

	async runCommand(flowId: string, command: FlowCommand): Promise<void> {
		if (!this.#client || !flowId) return

		const context = `Could not ${command} flow ${this.flowName(flowId)}`
		try {
			await this.#client.run(flowId, command)
			this.#failedAction = undefined
		} catch (error) {
			this.#failedAction = `${context}: ${errorText(error)}`
			this.#reportError(error, context)
		}
		await this.refreshStatus(flowId)
	}

	async refreshStatus(flowId: string): Promise<FlowStatus | undefined> {
		if (!this.#client) return undefined

		try {
			const status = await this.#client.getStatus(flowId)
			this.#statuses.set(flowId, status)
			this.#unreachableFlowIds.delete(flowId)
			this.#loggedErrors.clear()
			this.#reportReachable()
		} catch (error) {
			this.#statuses.delete(flowId)
			this.#unreachableFlowIds.add(flowId)
			this.#reportError(error, `Could not read the status of flow ${this.flowName(flowId)}`)
		}

		this.setVariableValues(variableValuesFor(flowId, this))
		this.checkFeedbacks('flow_phase', 'flow_muted', 'flow_unreachable')
		return this.#statuses.get(flowId)
	}

	flowName(flowId: string): string {
		return this.#flows.find((flow) => flow.flow_id === flowId)?.name ?? flowId
	}

	#watchedFlowIds(): Set<string> {
		return new Set([...this.#flowsInUse.values()].filter(Boolean))
	}

	// Polls one round, then schedules the next, so a slow response can't make
	// rounds pile up behind each other.
	async #poll(generation: number): Promise<void> {
		await Promise.all([...this.#watchedFlowIds()].map(async (flowId) => this.refreshStatus(flowId)))

		const intervalSeconds = Math.max(1, this.config.poll_interval || 2)
		if (generation !== this.#generation) return
		// The next round catches and reports its own errors, like this one
		this.#pollTimer = setTimeout(() => void this.#poll(generation), intervalSeconds * 1000)
	}

	async #refreshFlowList(generation: number): Promise<void> {
		if (!this.#client) return

		try {
			const flows = await this.#client.getFlows()
			const listChanged = JSON.stringify(flows.map(namesOnly)) !== JSON.stringify(this.#flows.map(namesOnly))
			this.#flows = flows
			this.#loggedErrors.clear()
			this.#reportReachable()
			if (listChanged) {
				this.updateDefinitions()
				this.setVariableValues(Object.assign({}, ...flows.map((flow) => variableValuesFor(flow.flow_id, this))))
			}
		} catch (error) {
			this.#reportError(error, 'Could not list flows')
		}

		if (generation !== this.#generation) return
		// The next refresh catches and reports its own errors, like this one
		this.#flowListTimer = setTimeout(() => void this.#refreshFlowList(generation), FLOW_LIST_REFRESH_MS)
	}

	#reportReachable(): void {
		if (this.#failedAction) {
			this.updateStatus(InstanceStatus.UnknownWarning, this.#failedAction)
		} else {
			this.updateStatus(InstanceStatus.Ok)
		}
	}

	#reportError(error: unknown, context: string): void {
		const message = errorText(error)
		const logLine = `${context}: ${message}`
		if (!this.#loggedErrors.has(logLine)) {
			this.#loggedErrors.add(logLine)
			this.log('error', logLine)
		}

		if (error instanceof TimbraApiError && error.isAuthenticationFailure) {
			this.updateStatus(InstanceStatus.AuthenticationFailure, 'The API key was rejected')
		} else if (error instanceof TimbraApiError && error.status === undefined) {
			this.updateStatus(InstanceStatus.ConnectionFailure, message)
		}
	}

	#stopTimers(): void {
		clearTimeout(this.#pollTimer)
		clearTimeout(this.#flowListTimer)
	}
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

function namesOnly(flow: Flow): [string, string] {
	return [flow.flow_id, flow.name]
}
