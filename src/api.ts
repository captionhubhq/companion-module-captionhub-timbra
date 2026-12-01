// Talks to the CaptionHub public API on behalf of the module, so actions and
// feedbacks deal in flows and statuses rather than HTTP requests.
//
// A "flow" is one live captioning job in Timbra, CaptionHub's live captioning
// product. Every call is authenticated with a team API token. A reseller acting
// for one of its child teams appends that team's id after a pipe character.

export type FlowPhase = 'stopped' | 'starting' | 'listening' | 'generating' | 'stopping' | 'errored'

export const FLOW_PHASES: { id: FlowPhase; label: string }[] = [
	{ id: 'stopped', label: 'Stopped' },
	{ id: 'starting', label: 'Starting' },
	{ id: 'listening', label: 'Listening (waiting for audio)' },
	{ id: 'generating', label: 'Generating captions' },
	{ id: 'stopping', label: 'Stopping' },
	{ id: 'errored', label: 'Error' },
]

export interface Flow {
	flow_id: string
	name: string
}

export interface FlowStatus {
	state: string
	phase: FlowPhase
	human_state: string
	human_state_short: string
	active: boolean
	muted: boolean
}

export type FlowCommand = 'start' | 'stop' | 'restart' | 'mute' | 'unmute' | 'clear'

export class TimbraApiError extends Error {
	readonly status: number | undefined

	constructor(message: string, status?: number) {
		super(message)
		this.status = status
	}

	get isAuthenticationFailure(): boolean {
		return this.status === 401
	}
}

// Long enough for a slow API response, short enough that a dropped
// connection shows on the buttons within one polling round.
const REQUEST_TIMEOUT_MS = 10_000

export class TimbraClient {
	readonly #baseUrl: string
	readonly #authorization: string

	constructor({ serverUrl, apiKey, teamId }: { serverUrl: string; apiKey: string; teamId: string }) {
		this.#baseUrl = `${serverUrl.replace(/\/+$/, '')}/api/v1/timbra`
		this.#authorization = teamId ? `${apiKey}|${teamId}` : apiKey
	}

	async getFlows(): Promise<Flow[]> {
		return this.#request<Flow[]>('GET', '')
	}

	async getStatus(flowId: string): Promise<FlowStatus> {
		return this.#request<FlowStatus>('GET', `/${encodeURIComponent(flowId)}/status`)
	}

	async run(flowId: string, command: FlowCommand): Promise<void> {
		await this.#request('PUT', `/${encodeURIComponent(flowId)}/${command}`)
	}

	async #request<T>(method: 'GET' | 'PUT', path: string): Promise<T> {
		let response: Response
		try {
			response = await fetch(`${this.#baseUrl}${path}`, {
				method,
				headers: { Authorization: this.#authorization, Accept: 'application/json' },
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			})
		} catch (error) {
			throw new TimbraApiError(`Could not reach CaptionHub: ${(error as Error).message}`)
		}

		const body = await response.text()
		if (!response.ok) {
			throw new TimbraApiError(errorMessage(body, response), response.status)
		}

		return (body ? JSON.parse(body) : undefined) as T
	}
}

// The API answers errors with { "error": "..." }. Fall back to the HTTP status
// text when a proxy in between answers instead.
function errorMessage(body: string, response: Response): string {
	try {
		const parsed = JSON.parse(body) as { error?: unknown }
		if (typeof parsed.error === 'string') return parsed.error
	} catch {
		// Not JSON
	}
	return `${response.status} ${response.statusText}`.trim()
}
