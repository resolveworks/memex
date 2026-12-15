import { afterEach, beforeEach, vi, type Mock } from 'vitest';

/** Installs a `fetch` double for each test and returns it, reset between tests. */
export function useFetchMock(): Mock<typeof fetch> {
	const mock = vi.fn<typeof fetch>();

	beforeEach(() => {
		vi.stubGlobal('fetch', mock);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		mock.mockReset();
	});

	return mock;
}
