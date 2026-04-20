import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPaymentLink, fetchToken, getTransactionStatus, initCollect } from '../src/api.js';
import { ApiError, AuthError, NetworkError, RateLimitError } from '../src/errors.js';

const fetchMock = vi.fn();

function mockResponse(options: {
    status?: number;
    statusText?: string;
    body?: unknown;
    headers?: Record<string, string>;
    jsonRejects?: boolean;
} = {}): Response {
    const {
        status = 200,
        statusText = 'OK',
        body,
        headers = {},
        jsonRejects = false,
    } = options;

    const normalizedHeaders = Object.fromEntries(
        Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])
    );

    return {
        ok: status >= 200 && status < 300,
        status,
        statusText,
        headers: {
            get: (name: string) => normalizedHeaders[name.toLowerCase()] ?? null,
        },
        json: jsonRejects
            ? vi.fn().mockRejectedValue(new Error('Invalid JSON'))
            : vi.fn().mockResolvedValue(body),
    } as unknown as Response;
}

describe('api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe('fetchToken', () => {
        it('should request a token and return it', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                body: { token: 'secure-token' },
            }));

            await expect(fetchToken('user', 'pass', 'DEV')).resolves.toBe('secure-token');
            expect(fetchMock).toHaveBeenCalledWith(
                'https://demo.campay.net/api/token/',
                expect.objectContaining({
                    method: 'POST',
                    body: JSON.stringify({ username: 'user', password: 'pass' }),
                })
            );
        });

        it('should throw AuthError on invalid credentials', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                status: 401,
                statusText: 'Unauthorized',
                body: { message: 'Invalid credentials' },
            }));

            const error = await fetchToken('user', 'pass', 'DEV').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(AuthError);
            expect(error.message).toBe('Invalid credentials');
            expect(error.statusCode).toBe(401);
        });

        it('should throw RateLimitError and parse retry-after headers', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                status: 429,
                statusText: 'Too Many Requests',
                body: { message: 'Slow down' },
                headers: { 'retry-after': '45' },
            }));

            const error = await fetchToken('user', 'pass', 'DEV').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(RateLimitError);
            expect(error.message).toBe('Slow down');
            expect(error.retryAfterSeconds).toBe(45);
        });

        it('should wrap fetch failures in NetworkError', async () => {
            fetchMock.mockRejectedValueOnce(new Error('socket hang up'));

            const error = await fetchToken('user', 'pass', 'DEV').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(NetworkError);
            expect(error.message).toContain('socket hang up');
        });
    });

    describe('initCollect', () => {
        const collectParams = {
            amount: '1500',
            currency: 'XAF' as const,
            from: '237677777777',
            description: 'Commande test',
            external_reference: 'CMD-001',
        };

        it('should return the collect response', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                body: {
                    reference: 'collect-ref',
                    ussd_code: '*126#',
                    operator: 'mtn',
                },
            }));

            await expect(initCollect('token', collectParams, 'DEV')).resolves.toEqual({
                reference: 'collect-ref',
                ussd_code: '*126#',
                operator: 'mtn',
            });
            expect(fetchMock).toHaveBeenCalledWith(
                'https://demo.campay.net/api/collect/',
                expect.objectContaining({
                    method: 'POST',
                    headers: expect.objectContaining({
                        Authorization: 'Token token',
                    }),
                    body: JSON.stringify(collectParams),
                })
            );
        });

        it('should throw AuthError on 401 and preserve the response message', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                status: 401,
                statusText: 'Unauthorized',
                body: { detail: 'Expired token' },
            }));

            const error = await initCollect('token', collectParams, 'DEV').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(AuthError);
            expect(error.message).toBe('Expired token');
        });

        it('should throw RateLimitError on 429', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                status: 429,
                statusText: 'Too Many Requests',
                body: { error: 'Too many collect requests' },
                headers: { 'retry-after': '15' },
            }));

            const error = await initCollect('token', collectParams, 'DEV').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(RateLimitError);
            expect(error.retryAfterSeconds).toBe(15);
        });

        it('should throw ApiError and expose the payload on other API failures', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                status: 400,
                statusText: 'Bad Request',
                body: { message: 'Invalid operator' },
            }));

            const error = await initCollect('token', collectParams, 'DEV').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(ApiError);
            expect(error.message).toBe('Invalid operator');
            expect(error.data).toEqual({ message: 'Invalid operator' });
        });
    });

    describe('getTransactionStatus', () => {
        it('should return the transaction status response', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                body: {
                    reference: 'ref-123',
                    status: 'SUCCESSFUL',
                    amount: 1500,
                    currency: 'XAF',
                    operator: 'MTN',
                },
            }));

            await expect(getTransactionStatus('token', 'ref-123', 'PROD')).resolves.toEqual({
                reference: 'ref-123',
                status: 'SUCCESSFUL',
                amount: 1500,
                currency: 'XAF',
                operator: 'MTN',
            });
            expect(fetchMock).toHaveBeenCalledWith(
                'https://app.campay.net/api/transaction/ref-123/',
                expect.objectContaining({
                    method: 'GET',
                    headers: expect.objectContaining({
                        Authorization: 'Token token',
                    }),
                })
            );
        });

        it('should map 404 responses to TRANSACTION_NOT_FOUND ApiError', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                status: 404,
                statusText: 'Not Found',
                body: { message: 'Missing transaction' },
            }));

            const error = await getTransactionStatus('token', 'missing-ref', 'DEV').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(ApiError);
            expect(error.message).toBe('Transaction missing-ref not found');
            expect(error.code).toBe('TRANSACTION_NOT_FOUND');
            expect(error.statusCode).toBe(404);
        });
    });

    describe('createPaymentLink', () => {
        const linkParams = {
            amount: 5000,
            currency: 'XAF' as const,
            description: 'Facture avril',
            external_reference: 'FACT-001',
            redirect_url: 'https://example.com/success',
            failure_redirect_url: 'https://example.com/failure',
        };

        it('should create a payment link and pass through redirect fields', async () => {
            fetchMock.mockResolvedValueOnce(mockResponse({
                body: {
                    link: 'https://pay.campay.net/ref-123',
                    reference: 'ref-123',
                },
            }));

            await expect(createPaymentLink('token', linkParams, 'DEV')).resolves.toEqual({
                link: 'https://pay.campay.net/ref-123',
                reference: 'ref-123',
            });
            expect(fetchMock).toHaveBeenCalledWith(
                'https://demo.campay.net/api/get_payment_link/',
                expect.objectContaining({
                    body: JSON.stringify(linkParams),
                })
            );
        });

        it('should wrap network failures in NetworkError', async () => {
            fetchMock.mockRejectedValueOnce(new Error('connection reset'));

            const error = await createPaymentLink('token', linkParams, 'DEV').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(NetworkError);
            expect(error.message).toContain('connection reset');
        });
    });
});
