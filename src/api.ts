import { AuthError, ApiError, NetworkError, RateLimitError } from './errors.js';
import { getTokenUrl, getCollectUrl, getTransactionUrl, getPaymentLinkUrl } from './endpoints.js';
import type { Environment } from './endpoints.js';
import type { CollectParams, InitCollectResponse, TransactionStatusResponse, PaymentLinkParams, PaymentLinkResponse } from './types.js';

interface TokenResponse {
    token: string;
}

interface ErrorResponseBody {
    message?: string;
    detail?: string;
    error?: string;
    errors?: unknown;
}

async function parseJsonSafely(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return undefined;
    }
}

function getErrorMessage(fallbackMessage: string, errorData: unknown): string {
    if (!errorData || typeof errorData !== 'object') {
        return fallbackMessage;
    }

    const { message, detail, error } = errorData as ErrorResponseBody;
    return message || detail || error || fallbackMessage;
}

function getRetryAfterSeconds(response: Response): number | undefined {
    const retryAfterHeader = response.headers.get('retry-after');

    if (!retryAfterHeader) {
        return undefined;
    }

    const retryAfterSeconds = Number(retryAfterHeader);
    return Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0
        ? retryAfterSeconds
        : undefined;
}

async function throwForErrorResponse(
    response: Response,
    fallbackMessage: string,
    options?: {
        notFoundMessage?: string;
        notFoundCode?: string;
    }
): Promise<never> {
    const errorData = await parseJsonSafely(response);
    const message = getErrorMessage(fallbackMessage, errorData);

    if (response.status === 401 || response.status === 403) {
        throw new AuthError(message, response.status);
    }

    if (response.status === 429) {
        throw new RateLimitError(message, getRetryAfterSeconds(response));
    }

    if (response.status === 404 && options?.notFoundMessage) {
        throw new ApiError(
            options.notFoundMessage,
            404,
            errorData,
            options.notFoundCode
        );
    }

    throw new ApiError(message, response.status, errorData);
}
/**
 * Récupère le token d'authentification auprès de CamPay
 */
export async function fetchToken(
    username: string,
    password: string,
    environment: Environment
): Promise<string> {
    const url = getTokenUrl(environment);

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password }),
        });

        if (!response.ok) {
            await throwForErrorResponse(
                response,
                `Authentication failed: ${response.status} ${response.statusText}`
            );
        }

        const data = await response.json() as TokenResponse;
        return data.token;
    } catch (error) {
        if (error instanceof AuthError || error instanceof ApiError || error instanceof RateLimitError) {
            throw error;
        }

        if (error instanceof Error) {
            throw new NetworkError(`Network error while fetching token: ${error.message}`);
        }

        throw new NetworkError('Unknown network error while fetching token');
    }
}

/**
 * Initie un paiement (retourne immédiatement avec référence)
 */
export async function initCollect(
    token: string,
    params: CollectParams,
    environment: Environment
): Promise<InitCollectResponse> {
    const url = getCollectUrl(environment);

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Token ${token}`,
            },
            body: JSON.stringify(params),
        });

        if (!response.ok) {
            await throwForErrorResponse(
                response,
                `Collect failed: ${response.status} ${response.statusText}`
            );
        }

        return await response.json() as InitCollectResponse;
    } catch (error) {
        if (error instanceof AuthError || error instanceof ApiError || error instanceof RateLimitError) {
            throw error;
        }

        if (error instanceof Error) {
            throw new NetworkError(`Network error during collect: ${error.message}`);
        }

        throw new NetworkError('Unknown network error during collect');
    }
}

/**
 * Vérifie le statut d'une transaction
 */
export async function getTransactionStatus(
    token: string,
    reference: string,
    environment: Environment
): Promise<TransactionStatusResponse> {
    const url = getTransactionUrl(environment, reference);

    try {
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Authorization': `Token ${token}`,
            },
        });

        if (!response.ok) {
            await throwForErrorResponse(
                response,
                `Status check failed: ${response.status} ${response.statusText}`,
                {
                    notFoundMessage: `Transaction ${reference} not found`,
                    notFoundCode: 'TRANSACTION_NOT_FOUND',
                }
            );
        }

        return await response.json() as TransactionStatusResponse;
    } catch (error) {
        if (error instanceof AuthError || error instanceof ApiError || error instanceof RateLimitError) {
            throw error;
        }

        if (error instanceof Error) {
            throw new NetworkError(`Network error during status check: ${error.message}`);
        }

        throw new NetworkError('Unknown network error during status check');
    }
}

/**
 * Crée un lien de paiement
 */
export async function createPaymentLink(
    token: string,
    params: PaymentLinkParams,
    environment: Environment
): Promise<PaymentLinkResponse> {
    const url = getPaymentLinkUrl(environment);

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Token ${token}`,
            },
            body: JSON.stringify(params),
        });

        if (!response.ok) {
            await throwForErrorResponse(
                response,
                `Payment link creation failed: ${response.status} ${response.statusText}`
            );
        }

        return await response.json() as PaymentLinkResponse;
    } catch (error) {
        if (error instanceof AuthError || error instanceof ApiError || error instanceof RateLimitError) {
            throw error;
        }

        if (error instanceof Error) {
            throw new NetworkError(`Network error during payment link creation: ${error.message}`);
        }

        throw new NetworkError('Unknown network error during payment link creation');
    }
}
