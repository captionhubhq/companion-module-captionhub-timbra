import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FlowStatus } from './api.js'
import ModuleInstance from './main.js'

// Companion constructs a module itself and talks to it over IPC, so the module
// can't take its HTTP client or its base class as an argument. These tests
// replace the global fetch with a fake CaptionHub, and the base class with a
// stand-in that records what the module tells Companion.
vi.mock('@companion-module/base', () => {
	class InstanceBase {
		label = 'timbra'
		logs: string[] = []
		connectionStatuses: { status: string; message: string | undefined }[] = []
		variables: Record<string, unknown> = {}
		actions: Record<string, { callback: (action: { options: { flow: string } }) => Promise<void> }> = {}

		log(_level: string, message: string) {
			this.logs.push(message)
		}
		updateStatus(status: string, message?: string) {
			this.connectionStatuses.push({ status, message })
		}
		setVariableValues(values: Record<string, unknown>) {
			Object.assign(this.variables, values)
		}
		setActionDefinitions(actions: InstanceBase['actions']) {
			this.actions = actions
		}
		setVariableDefinitions() {}
		setFeedbackDefinitions() {}
		setPresetDefinitions() {}
		checkFeedbacks() {}
	}

	return {
		InstanceBase,
		InstanceStatus: {
			Ok: 'ok',
			Connecting: 'connecting',
			BadConfig: 'bad_config',
			ConnectionFailure: 'connection_failure',
			AuthenticationFailure: 'authentication_failure',
			UnknownWarning: 'unknown_warning',
		},
	}
})

type RecordedModule = ModuleInstance & {
	logs: string[]
	connectionStatuses: { status: string; message: string | undefined }[]
	variables: Record<string, unknown>
	actions: Record<string, { callback: (action: { options: { flow: string } }) => Promise<void> }>
}

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

function status(overrides: Partial<FlowStatus> = {}): FlowStatus {
	return {
		state: 'stopped',
		phase: 'stopped',
		human_state: 'Captioning stopped',
		human_state_short: 'Stopped',
		active: false,
		muted: false,
		...overrides,
	}
}

// A CaptionHub API with one flow, abc123, that records each request. A
// response set to an Error makes that request fail as if the server were down.
function fakeApi(responses: Record<string, unknown>) {
	const requests: string[] = []
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string, init: RequestInit) => {
			const request = `${init.method} ${url.replace('https://app.captionhub.com/api/v1/timbra', '')}`
			requests.push(request)
			const response = responses[request] ?? { body: {}, status: 200 }
			if (response instanceof Error) throw response
			const { body, status: httpStatus } = response as { body: unknown; status: number }
			return Response.json(body, { status: httpStatus })
		}),
	)
	return requests
}

function ok(body: unknown) {
	return { body, status: 200 }
}

function apiRefusingStart(): Record<string, unknown> {
	return {
		'GET ': ok([{ flow_id: 'abc123', name: 'Main stage' }]),
		'GET /abc123/status': ok(status()),
		'PUT /abc123/start': { body: { error: 'Insufficient credit' }, status: 402 },
	}
}

async function startModule(pollInterval = 2): Promise<RecordedModule> {
	const instance = new ModuleInstance(undefined) as RecordedModule
	await instance.init({ server_url: '', team_id: '', poll_interval: pollInterval }, true, { api_key: 'key' })
	return instance
}

async function press(instance: RecordedModule, action: string) {
	await instance.actions[action].callback({ options: { flow: 'abc123' } })
}

describe('ModuleInstance', () => {
	it('starts a stopped flow with the start or stop button', async () => {
		const requests = fakeApi({
			'GET ': ok([{ flow_id: 'abc123', name: 'Main stage' }]),
			'GET /abc123/status': ok(status()),
		})
		const instance = await startModule()

		await press(instance, 'start_stop')

		expect(requests).toContain('PUT /abc123/start')
		expect(requests).not.toContain('PUT /abc123/stop')
	})

	it('stops a running flow with the start or stop button', async () => {
		const requests = fakeApi({
			'GET ': ok([{ flow_id: 'abc123', name: 'Main stage' }]),
			'GET /abc123/status': ok(status({ phase: 'generating', active: true })),
		})
		const instance = await startModule()

		await press(instance, 'start_stop')

		expect(requests).toContain('PUT /abc123/stop')
	})

	it('checks the status only of flows that a button uses', async () => {
		vi.useFakeTimers()
		const requests = fakeApi({
			'GET ': ok([
				{ flow_id: 'abc123', name: 'Main stage' },
				{ flow_id: 'def456', name: 'Keynote' },
			]),
			'GET /abc123/status': ok(status()),
		})
		const instance = await startModule()

		instance.watchFlow('button-1', 'abc123')
		await vi.advanceTimersByTimeAsync(4_000)

		expect(requests.filter((request) => request === 'GET /abc123/status').length).toBeGreaterThanOrEqual(2)
		expect(requests).not.toContain('GET /def456/status')
	})

	it('shows a flow as offline when its status check fails', async () => {
		fakeApi({
			'GET ': ok([{ flow_id: 'abc123', name: 'Main stage' }]),
			'GET /abc123/status': new TypeError('fetch failed'),
		})
		const instance = await startModule()

		await instance.refreshStatus('abc123')

		expect(instance.variables.abc123_status).toBe('Offline')
		expect(instance.unreachableFlowIds.has('abc123')).toBe(true)
	})

	it('keeps a failed action as a warning after the next status check', async () => {
		fakeApi(apiRefusingStart())
		const instance = await startModule()

		await press(instance, 'start')
		await instance.refreshStatus('abc123')

		expect(instance.connectionStatuses.at(-1)).toEqual({
			status: 'unknown_warning',
			message: 'Could not start flow Main stage: Insufficient credit',
		})
	})

	it('clears the warning once an action succeeds', async () => {
		const responses = apiRefusingStart()
		fakeApi(responses)
		const instance = await startModule()
		await press(instance, 'start')
		responses['PUT /abc123/start'] = ok({})

		await press(instance, 'start')

		expect(instance.connectionStatuses.at(-1)).toEqual({ status: 'ok', message: undefined })
	})

	it('logs a repeated error once until a request succeeds', async () => {
		const responses: Record<string, unknown> = {
			'GET ': ok([{ flow_id: 'abc123', name: 'Main stage' }]),
			'GET /abc123/status': new TypeError('fetch failed'),
		}
		fakeApi(responses)
		const instance = await startModule()

		await instance.refreshStatus('abc123')
		await instance.refreshStatus('abc123')
		responses['GET /abc123/status'] = ok(status())
		await instance.refreshStatus('abc123')
		responses['GET /abc123/status'] = new TypeError('fetch failed')
		await instance.refreshStatus('abc123')

		expect(instance.logs).toEqual([
			'Could not read the status of flow Main stage: Could not reach CaptionHub: fetch failed',
			'Could not read the status of flow Main stage: Could not reach CaptionHub: fetch failed',
		])
	})
})
