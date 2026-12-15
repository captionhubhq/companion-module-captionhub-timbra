import { describe, expect, it, vi } from 'vitest'
import { authorizationHeader, TimbraApiError, TimbraClient, timbraApiUrl } from './api.js'

function clientWith(response: () => Promise<Response>) {
	const fetchMock = vi.fn<typeof fetch>(response)
	const client = new TimbraClient({
		apiUrl: 'https://app.captionhub.com/api/v1/timbra',
		authorization: 'key',
		fetch: fetchMock,
	})
	return { client, fetchMock }
}

async function errorFrom(promise: Promise<unknown>): Promise<TimbraApiError> {
	try {
		await promise
	} catch (error) {
		return error as TimbraApiError
	}
	throw new Error('Expected the request to fail')
}

describe('timbraApiUrl', () => {
	it('ignores a trailing slash on the address', () => {
		const url = timbraApiUrl('https://app.captionhub.com/')

		expect(url).toBe('https://app.captionhub.com/api/v1/timbra')
	})
})

describe('authorizationHeader', () => {
	it("adds a child team's ID after the API key", () => {
		const header = authorizationHeader('key', '123')

		expect(header).toBe('key|123')
	})

	it('sends the API key alone without a child team', () => {
		const header = authorizationHeader('key', '')

		expect(header).toBe('key')
	})
})

describe('TimbraClient', () => {
	it("returns the team's flows", async () => {
		const { client, fetchMock } = clientWith(async () => Response.json([{ flow_id: 'abc123', name: 'Main stage' }]))

		const flows = await client.getFlows()

		expect(flows).toEqual([{ flow_id: 'abc123', name: 'Main stage' }])
		expect(fetchMock.mock.calls[0][0]).toBe('https://app.captionhub.com/api/v1/timbra')
	})

	it('names the module and its version in the user agent', async () => {
		const { client, fetchMock } = clientWith(async () => Response.json([]))

		await client.getFlows()

		const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>
		expect(headers['User-Agent']).toMatch(/^companion-module-captionhub-timbra\/\d+\.\d+\.\d+$/)
	})

	it('rejects a response in a shape the module does not expect', async () => {
		const { client } = clientWith(async () => Response.json({ state: 'stopped', phase: 'paused' }))

		const error = await errorFrom(client.getStatus('abc123'))

		expect(error.message).toMatch(/^CaptionHub sent an unexpected response for \/abc123\/status/)
	})

	it("reports the API's own error message", async () => {
		const { client } = clientWith(async () => Response.json({ error: 'Insufficient credit' }, { status: 402 }))

		const error = await errorFrom(client.run('abc123', 'start'))

		expect(error.message).toBe('Insufficient credit')
		expect(error.status).toBe(402)
	})

	it('falls back to the HTTP status when the error body is not JSON', async () => {
		const { client } = clientWith(
			async () => new Response('<html>Bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }),
		)

		const error = await errorFrom(client.getStatus('abc123'))

		expect(error.message).toBe('502 Bad Gateway')
	})

	it('marks a rejected API key as an authentication failure', async () => {
		const { client } = clientWith(async () => Response.json({ error: 'Invalid API token' }, { status: 401 }))

		const error = await errorFrom(client.getFlows())

		expect(error.isAuthenticationFailure).toBe(true)
	})

	it('reports an unreachable server without an HTTP status', async () => {
		const { client } = clientWith(async () => Promise.reject(new TypeError('fetch failed')))

		const error = await errorFrom(client.getFlows())

		expect(error.message).toBe('Could not reach CaptionHub: fetch failed')
		expect(error.status).toBeUndefined()
	})
})
