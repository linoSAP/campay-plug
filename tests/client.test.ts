import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CamPayClient } from '../src/client.js';
import { AuthError, ConfigError, RateLimitError, ValidationError } from '../src/errors.js';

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

describe('CamPayClient', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        delete process.env.CAMPAY_USERNAME;
        delete process.env.CAMPAY_PASSWORD;
        delete process.env.CAMPAY_ENVIRONMENT;
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe('constructor', () => {
        it('should accept explicit config', () => {
            const client = new CamPayClient({
                username: 'test_user',
                password: 'test_pass',
                environment: 'DEV',
            });

            expect(client).toBeInstanceOf(CamPayClient);
        });

        it('should read credentials from environment variables', () => {
            process.env.CAMPAY_USERNAME = 'env_user';
            process.env.CAMPAY_PASSWORD = 'env_pass';
            process.env.CAMPAY_ENVIRONMENT = 'PROD';

            expect(() => new CamPayClient()).not.toThrow();
        });

        it('should throw ConfigError when credentials missing', () => {
            expect(() => new CamPayClient({})).toThrow(ConfigError);
        });
    });

    describe('initCollect validation', () => {
        let client: CamPayClient;

        beforeEach(() => {
            client = new CamPayClient({
                username: 'test_user',
                password: 'test_pass',
                environment: 'DEV',
            });
        });

        it('should throw ValidationError for invalid phone', async () => {
            await expect(client.initCollect({
                amount: '100',
                currency: 'XAF',
                from: 'invalid',
                description: 'Test payment',
            })).rejects.toThrow(ValidationError);
        });

        it('should throw ValidationError for invalid amount', async () => {
            await expect(client.initCollect({
                amount: '0',
                currency: 'XAF',
                from: '237677777777',
                description: 'Test payment',
            })).rejects.toThrow(ValidationError);
        });

        it('should throw ValidationError for empty description', async () => {
            await expect(client.initCollect({
                amount: '100',
                currency: 'XAF',
                from: '237677777777',
                description: '',
            })).rejects.toThrow(ValidationError);
        });
    });

    describe('authenticated flows', () => {
        it('should retry initCollect once after an authentication failure', async () => {
            fetchMock
                .mockResolvedValueOnce(mockResponse({ body: { token: 'token-1' } }))
                .mockResolvedValueOnce(mockResponse({
                    status: 401,
                    statusText: 'Unauthorized',
                    body: { message: 'Token expired' },
                }))
                .mockResolvedValueOnce(mockResponse({ body: { token: 'token-2' } }))
                .mockResolvedValueOnce(mockResponse({
                    body: {
                        reference: 'ref-123',
                        ussd_code: '*126#',
                        operator: 'mtn',
                    },
                }));

            const client = new CamPayClient({
                username: 'test_user',
                password: 'test_pass',
                environment: 'DEV',
            });

            const result = await client.initCollect({
                amount: '100',
                currency: 'XAF',
                from: '237677777777',
                description: 'Retry test',
            });

            expect(result).toEqual({
                reference: 'ref-123',
                ussd_code: '*126#',
                operator: 'mtn',
            });
            expect(fetchMock).toHaveBeenCalledTimes(4);
            expect(fetchMock).toHaveBeenNthCalledWith(
                2,
                'https://demo.campay.net/api/collect/',
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Authorization: 'Token token-1',
                    }),
                })
            );
            expect(fetchMock).toHaveBeenNthCalledWith(
                4,
                'https://demo.campay.net/api/collect/',
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Authorization: 'Token token-2',
                    }),
                })
            );
        });

        it('should not retry when the API is rate limited', async () => {
            fetchMock
                .mockResolvedValueOnce(mockResponse({ body: { token: 'token-1' } }))
                .mockResolvedValueOnce(mockResponse({
                    status: 429,
                    statusText: 'Too Many Requests',
                    body: { message: 'Slow down' },
                    headers: { 'retry-after': '30' },
                }));

            const client = new CamPayClient({
                username: 'test_user',
                password: 'test_pass',
                environment: 'DEV',
            });

            const error = await client.initCollect({
                amount: '100',
                currency: 'XAF',
                from: '237677777777',
                description: 'Rate limit test',
            }).catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(RateLimitError);
            expect(error.retryAfterSeconds).toBe(30);
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });

        it('should reuse the same token across successful authenticated requests', async () => {
            fetchMock
                .mockResolvedValueOnce(mockResponse({ body: { token: 'shared-token' } }))
                .mockResolvedValueOnce(mockResponse({
                    body: {
                        reference: 'ref-123',
                        ussd_code: '*126#',
                        operator: 'mtn',
                    },
                }))
                .mockResolvedValueOnce(mockResponse({
                    body: {
                        reference: 'ref-123',
                        status: 'SUCCESSFUL',
                        amount: 100,
                        currency: 'XAF',
                        operator: 'MTN',
                    },
                }));

            const client = new CamPayClient({
                username: 'test_user',
                password: 'test_pass',
                environment: 'DEV',
            });

            await client.initCollect({
                amount: '100',
                currency: 'XAF',
                from: '237677777777',
                description: 'Shared token test',
            });

            const status = await client.getStatus('ref-123');

            expect(status.status).toBe('SUCCESSFUL');
            expect(fetchMock).toHaveBeenCalledTimes(3);
            expect(fetchMock).toHaveBeenNthCalledWith(
                3,
                'https://demo.campay.net/api/transaction/ref-123/',
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Authorization: 'Token shared-token',
                    }),
                })
            );
        });

        it('should surface authentication errors when re-authentication also fails', async () => {
            fetchMock
                .mockResolvedValueOnce(mockResponse({ body: { token: 'token-1' } }))
                .mockResolvedValueOnce(mockResponse({
                    status: 401,
                    statusText: 'Unauthorized',
                    body: { message: 'Expired token' },
                }))
                .mockResolvedValueOnce(mockResponse({
                    status: 401,
                    statusText: 'Unauthorized',
                    body: { message: 'Bad credentials' },
                }));

            const client = new CamPayClient({
                username: 'test_user',
                password: 'test_pass',
                environment: 'DEV',
            });

            const error = await client.getStatus('ref-123').catch((caughtError) => caughtError);

            expect(error).toBeInstanceOf(AuthError);
            expect(error.message).toBe('Bad credentials');
            expect(fetchMock).toHaveBeenCalledTimes(3);
        });

        it('should validate payment link currency as XAF only', async () => {
            const client = new CamPayClient({
                username: 'test_user',
                password: 'test_pass',
                environment: 'DEV',
            });

            await expect(client.createPaymentLink({
                amount: '5000',
                currency: 'USD' as any,
            })).rejects.toThrow(ValidationError);
        });
    });
});
