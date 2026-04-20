// Export de la classe principale
export { CamPayClient } from './client.js';

// Export de tous les types pour l'autocomplétion
export type {
    CamPayConfig,
    CollectParams,
    InitCollectResponse,
    CollectResponse,
    TransactionStatusResponse,
    PaymentLinkParams,
    PaymentLinkResponse,
} from './types.js';

// Export des erreurs pour que les projets hôtes puissent les attraper
export {
    CamPayError,
    AuthError,
    ValidationError,
    ApiError,
    NetworkError,
    ConfigError,
    RateLimitError,
} from './errors.js';