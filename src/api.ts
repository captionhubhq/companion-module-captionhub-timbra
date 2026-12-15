// Talks to the CaptionHub public API on behalf of the module, so actions and
// feedbacks deal in flows and statuses rather than HTTP requests.
//
// A "flow" is one live captioning job in Timbra, CaptionHub's live captioning
// product. Every call is authenticated with a team API token. A reseller acting
// for one of its child teams appends that team's id after a pipe character.

import { type Static, Type, type TSchema } from 'typebox'
import { Value } from 'typebox/value'
import packageJson from '../package.json' with { type: 'json' }

// The phases a flow moves through, as the API's status endpoint reports them.
const FlowPhase = Type.Union([
	Type.Literal('stopped'),
	Type.Literal('starting'),
	Type.Literal('listening'),
	Type.Literal('generating'),
	Type.Literal('stopping'),
	Type.Literal('errored'),
])
export type FlowPhase = Static<typeof FlowPhase>

export const FLOW_PHASES: { id: FlowPhase; label: string }[] = [
	{ id: 'stopped', label: 'Stopped' },
	{ id: 'starting', label: 'Starting' },
	{ id: 'listening', label: 'Listening (waiting for audio)' },
	{ id: 'generating', label: 'Generating captions' },
	{ id: 'stopping', label: 'Stopping' },
	{ id: 'errored', label: 'Error' },
]

const Flow = Type.Object({
	flow_id: Type.String(),
	name: Type.String(),
})
export type Flow = Static<typeof Flow>

const FlowList = Type.Array(Flow)

const FlowStatus = Type.Object({
	state: Type.String(),
	phase: FlowPhase,
	human_state: Type.String(),
	human_state_short: Type.String(),
	active: Type.Boolean(),
	muted: Type.Boolean(),
})
export type FlowStatus = Static<typeof FlowStatus>

// What the API sends with a failed request
const ErrorBody = Type.Object({ error: Type.String() })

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

// Tells CaptionHub which integration, and which version of it, sent a request.
const USER_AGENT = `companion-module-captionhub-timbra/${packageJson.version}`

// Long enough for a slow API response, short enough that a dropped
// connection shows on the buttons within one polling round.
const REQUEST_TIMEOUT_MS = 10_000

export function timbraApiUrl(serverUrl: string): string {
	return `${serverUrl.replace(/\/+$/, '')}/api/v1/timbra`
}

export function authorizationHeader(apiKey: string, teamId: string): string {
	return teamId ? `${apiKey}|${teamId}` : apiKey
}

export class TimbraClient {
	readonly #apiUrl: string
	readonly #authorization: string
	readonly #fetch: typeof fetch

	constructor(dependencies: { apiUrl: string; authorization: string; fetch: typeof fetch }) {
		this.#apiUrl = dependencies.apiUrl
		this.#authorization = dependencies.authorization
		this.#fetch = dependencies.fetch
	}

	async getFlows(): Promise<Flow[]> {
		const path = ''
		return checked(FlowList, await this.#request('GET', path), path)
	}

	async getStatus(flowId: string): Promise<FlowStatus> {
		const path = `/${encodeURIComponent(flowId)}/status`
		return checked(FlowStatus, await this.#request('GET', path), path)
	}

	async run(flowId: string, command: FlowCommand): Promise<void> {
		await this.#request('PUT', `/${encodeURIComponent(flowId)}/${command}`)
	}

	async #request(method: 'GET' | 'PUT', path: string): Promise<unknown> {
		let response: Response
		try {
			response = await this.#fetch(`${this.#apiUrl}${path}`, {
				method,
				headers: {
					Authorization: this.#authorization,
					Accept: 'application/json',
					'User-Agent': USER_AGENT,
				},
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			})
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error)
			throw new TimbraApiError(`Could not reach CaptionHub: ${reason}`)
		}

		const body = await response.text()
		if (!response.ok) {
			throw new TimbraApiError(errorMessage(body, response), response.status)
		}

		return body ? JSON.parse(body) : undefined
	}
}

// Checks a response against the shape the module relies on, so a change on
// CaptionHub's side fails here with a clear message instead of somewhere later.
function checked<Schema extends TSchema>(schema: Schema, body: unknown, path: string): Static<Schema> {
	if (Value.Check(schema, body)) return body

	const [failure] = Value.Errors(schema, body)
	throw new TimbraApiError(
		`CaptionHub sent an unexpected response for ${path || '/'}: ${failure.instancePath} ${failure.message}`,
	)
}

// The API answers errors with { "error": "..." }. Fall back to the HTTP status
// text when a proxy in between answers instead.
function errorMessage(body: string, response: Response): string {
	try {
		const parsed: unknown = JSON.parse(body)
		if (Value.Check(ErrorBody, parsed)) return parsed.error
	} catch {
		// The body isn't JSON, so use the status line below
	}

	return `${response.status} ${response.statusText}`.trim()
}
