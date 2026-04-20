/**
 * Valide un numéro de téléphone camerounais
 * Format attendu: 2376XXXXXXXX (indicatif 237 + 9 chiffres commençant par 6)
 * @example "237677777777"
 */
export function validatePhone(phone: string): boolean {
    if (!phone || typeof phone !== 'string') {
        return false;
    }

    // Nettoie les espaces et caractères indésirables
    const cleaned = phone.replace(/\s+/g, '');

    // Format strict: commence par 237, suivi de 6, puis 8 chiffres
    const phoneRegex = /^2376[0-9]{8}$/;

    return phoneRegex.test(cleaned);
}

/**
 * Valide un montant (string)
 * @example "1500" (valide), "0" (invalide), "-500" (invalide)
 */
export function validateAmount(amount: string | number): boolean {
    const amountStr = typeof amount === 'number' ? amount.toString() : amount;
    if (!amountStr || typeof amountStr !== 'string') {
        return false;
    }
    const num = Number(amountStr);
    if (isNaN(num) || !Number.isInteger(num) || num <= 0) {
        return false;
    }
    return true;
}

/**
 * Valide une référence CamPay (UUID ou string non vide)
 */
export function validateReference(reference: string): boolean {
    if (!reference || typeof reference !== 'string') {
        return false;
    }

    return reference.trim().length > 0;
}

/**
 * Valide une référence externe (votre ref métier)
 * Règle: max 100 caractères
 */
export function validateExternalReference(externalReference: string): boolean {
    if (!externalReference || typeof externalReference !== 'string') {
        return false;
    }

    return externalReference.length <= 100;
}

/**
 * Valide la description (non vide)
 */
export function validateDescription(description: string): boolean {
    if (!description || typeof description !== 'string') {
        return false;
    }

    return description.trim().length > 0;
}