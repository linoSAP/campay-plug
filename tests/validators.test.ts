import { describe, it, expect } from 'vitest';
import { validatePhone, validateAmount, validateReference, validateExternalReference, validateDescription } from '../src/validators.js';

describe('validators', () => {
    describe('validatePhone', () => {
        it('should accept valid MTN numbers', () => {
            expect(validatePhone('237677777777')).toBe(true);
            expect(validatePhone('237678888888')).toBe(true);
        });

        it('should accept valid Orange numbers', () => {
            expect(validatePhone('237699999999')).toBe(true);
            expect(validatePhone('237698888888')).toBe(true);
        });

        it('should reject invalid numbers', () => {
            expect(validatePhone('23760000000')).toBe(false); // trop court
            expect(validatePhone('2376000000000')).toBe(false); // trop long
            expect(validatePhone('691234567')).toBe(false); // sans indicatif
            expect(validatePhone('237512345678')).toBe(false); // ne commence pas par 6
            expect(validatePhone('')).toBe(false);
            expect(validatePhone(null as any)).toBe(false);
        });
    });

    describe('validateAmount', () => {
        it('should accept valid amounts', () => {
            expect(validateAmount('100')).toBe(true);
            expect(validateAmount('1500')).toBe(true);
            expect(validateAmount('25')).toBe(true);
        });

        it('should reject invalid amounts', () => {
            expect(validateAmount('0')).toBe(false);
            expect(validateAmount('-100')).toBe(false);
            expect(validateAmount('10.5')).toBe(false);
            expect(validateAmount('abc')).toBe(false);
            expect(validateAmount('')).toBe(false);
        });
    });

    describe('validateReference', () => {
        it('should accept non-empty strings', () => {
            expect(validateReference('abc-123')).toBe(true);
            expect(validateReference('bcedde9b-62a7-4421-96ac-2e6179552a1a')).toBe(true);
        });

        it('should reject empty or invalid', () => {
            expect(validateReference('')).toBe(false);
            expect(validateReference(null as any)).toBe(false);
        });
    });

    describe('validateExternalReference', () => {
        it('should accept strings up to 100 chars', () => {
            expect(validateExternalReference('CMD-001')).toBe(true);
            expect(validateExternalReference('a'.repeat(100))).toBe(true);
        });

        it('should reject strings longer than 100 chars', () => {
            expect(validateExternalReference('a'.repeat(101))).toBe(false);
        });
    });

    describe('validateDescription', () => {
        it('should accept non-empty descriptions', () => {
            expect(validateDescription('Achat produit')).toBe(true);
            expect(validateDescription('   Paiement commande   ')).toBe(true);
        });

        it('should reject empty descriptions', () => {
            expect(validateDescription('')).toBe(false);
            expect(validateDescription('   ')).toBe(false);
        });
    });
});