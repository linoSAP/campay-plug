/**
 * Classe de base pour toutes les erreurs CamPay
 */
export class CamPayError extends Error {
  public readonly code?: string;
  public readonly statusCode?: number;

  constructor(message: string, code?: string, statusCode?: number) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Erreur d'authentification (clé invalide, accès refusé)
 */
export class AuthError extends CamPayError {
  constructor(message: string = 'Authentication failed', statusCode?: number) {
    super(message, 'AUTH_ERROR', statusCode);
    this.name = 'AuthError'; 
  }
}

/**
 * Erreur de validation des paramètres
 */
export class ValidationError extends CamPayError {
  public readonly field?: string;

  constructor(message: string = 'Invalid parameters', field?: string) {
    super(message, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
    this.field = field;
  }
}

/**
 * Erreur retournée par l'API CamPay
 */
export class ApiError extends CamPayError {
  public readonly data?: unknown;

  constructor(message: string, statusCode?: number, data?: unknown, code?: string) {
    super(message, code || 'API_ERROR', statusCode);
    this.name = 'ApiError';
    this.data = data;
  }
}

/**
 * Erreur réseau (timeout, perte de connexion, etc.)
 */
export class NetworkError extends CamPayError {
  constructor(message: string = 'Network error') {
    super(message, 'NETWORK_ERROR');
    this.name = 'NetworkError';
  }
}

/**
 * Erreur de configuration (clés manquantes, environnement invalide)
 */
export class ConfigError extends CamPayError {
  constructor(message: string = 'Configuration error') {
    super(message, 'CONFIG_ERROR');
    this.name = 'ConfigError';
  }
}

/**
 * Erreur de taux limit (trop de requêtes)
 */
export class RateLimitError extends CamPayError {
  public readonly retryAfterSeconds?: number;

  constructor(message: string = 'Rate limit exceeded', retryAfterSeconds?: number) {
    super(message, 'RATE_LIMIT_ERROR', 429);
    this.name = 'RateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}