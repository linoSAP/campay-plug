export type Environment = 'DEV' | 'PROD';

const BASE_URLS: Record<Environment, string> = {
     DEV: 'https://demo.campay.net',
    PROD: 'https://www.campay.net/api',
};

/**
 * Retourne l'URL de base selon l'environnement
 */
export function getBaseUrl(environment: Environment): string {
    return BASE_URLS[environment];
}

/**
 * URL pour obtenir le token d'authentification 
 */
export function getTokenUrl(environment: Environment): string {
    return `${getBaseUrl(environment)}/api/token/`;
}

/**
 * URL pour initier un paiement (initCollect)
 */
export function getCollectUrl(environment: Environment): string {
    return `${getBaseUrl(environment)}/api/collect/`;
}

/**
 * URL pour vérifier le statut d'une transaction
 */
export function getTransactionUrl(environment: Environment, reference: string): string {
    return `${getBaseUrl(environment)}/api/transaction/${reference}/`;
}

/**
 * URL pour créer un lien de paiement
 */
export function getPaymentLinkUrl(environment: Environment): string {
    return `${getBaseUrl(environment)}/api/get_payment_link/`;
}