import { fetchToken, initCollect, getTransactionStatus, createPaymentLink } from './api.js';
import { validatePhone, validateAmount, validateReference, validateExternalReference } from './validators.js';
import { ValidationError, ConfigError, AuthError } from './errors.js';
import type { CamPayConfig, CollectParams, InitCollectResponse, TransactionStatusResponse, PaymentLinkParams, PaymentLinkResponse } from './types.js';
import type { Environment } from './endpoints.js';

export class CamPayClient {
    private config: CamPayConfig;
    private token: string | null = null;

    constructor(config?: Partial<CamPayConfig>) {
        this.config = this.loadConfig(config);
    }

    /**
     * Charge la configuration avec fallback vers les variables d'environnement
     */
    private loadConfig(config?: Partial<CamPayConfig>): CamPayConfig {
        const username = config?.username ?? process.env.CAMPAY_USERNAME;
        const password = config?.password ?? process.env.CAMPAY_PASSWORD;
        const environment = (config?.environment ?? process.env.CAMPAY_ENVIRONMENT ?? 'DEV') as Environment;

        if (!username || !password) {
            throw new ConfigError(
                'CamPay credentials missing. Provide them in constructor or set CAMPAY_USERNAME and CAMPAY_PASSWORD environment variables.'
            );
        }

        if (environment !== 'DEV' && environment !== 'PROD') {
            throw new ConfigError(`Invalid environment: ${environment}. Must be 'DEV' or 'PROD'.`);
        }

        return { username, password, environment };
    }

    /**
     * Récupère un token (le réutilise s'il existe déjà)
     */
    private async ensureToken(): Promise<string> {
        if (this.token) {
            return this.token;
        }

        this.token = await fetchToken(
            this.config.username,
            this.config.password,
            this.config.environment
        );

        return this.token;
    }

    /**
     * Exécute une opération authentifiée et retente une seule fois après ré-authentification.
     */
    private async withTokenRetry<T>(operation: (token: string) => Promise<T>): Promise<T> {
        const token = await this.ensureToken();

        try {
            return await operation(token);
        } catch (error) {
            if (!(error instanceof AuthError)) {
                throw error;
            }

            this.invalidateToken();
            const refreshedToken = await this.ensureToken();
            return await operation(refreshedToken);
        }
    }

    /**
     * Invalide le token (utile après une erreur 401)
     */
    public invalidateToken(): void {
        this.token = null;
    }

    /**
     * Initie un paiement (collect)
     */
    async initCollect(params: CollectParams): Promise<InitCollectResponse> {
        // Validation des paramètres
        if (!validatePhone(params.from)) {
            throw new ValidationError(`Invalid phone number: ${params.from}`, 'from');
        }

        if (!validateAmount(params.amount)) {
            throw new ValidationError(`Invalid amount: ${params.amount}. Must be a positive number.`, 'amount');
        }

        if (!params.description || params.description.trim() === '') {
            throw new ValidationError('Description is required', 'description');
        }

        if (params.external_reference && !validateExternalReference(params.external_reference)) {
            throw new ValidationError('External reference too long (max 100 chars)', 'external_reference');
        }

        return await this.withTokenRetry((token) =>
            initCollect(token, params, this.config.environment)
        );
    }

    /**
     * Vérifie le statut d'une transaction
     */
    async getStatus(reference: string): Promise<TransactionStatusResponse> {
        if (!validateReference(reference)) {
            throw new ValidationError(`Invalid reference: ${reference}`, 'reference');
        }

        return await this.withTokenRetry((token) =>
            getTransactionStatus(token, reference, this.config.environment)
        );
    }

    /**
     * Crée un lien de paiement
     */
    async createPaymentLink(params: PaymentLinkParams): Promise<PaymentLinkResponse> {
        // Validation des paramètres
        if (!validateAmount(params.amount)) {
            throw new ValidationError(`Invalid amount: ${params.amount}. Must be a positive number.`, 'amount');
        }

        if (params.currency !== 'XAF') {
            throw new ValidationError(`Invalid currency: ${params.currency}. Only XAF is supported.`, 'currency');
        }

        if (params.external_reference && !validateExternalReference(params.external_reference)) {
            throw new ValidationError('External reference too long (max 100 chars)', 'external_reference');
        }

        return await this.withTokenRetry((token) =>
            createPaymentLink(token, params, this.config.environment)
        );
    }
}
