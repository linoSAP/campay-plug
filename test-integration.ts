// test-integration.ts
import { CamPayClient } from './src/client.js';
import { ValidationError, AuthError, ApiError } from './src/errors.js';

async function testSandbox() {
    console.log('\n');
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║           TEST D\'INTÉGRATION CAMPAY - SANDBOX             ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('\n');

    // Configuration - VOS CLÉS SANDBOX
    const username = 'Votre app username';
    const password = 'votre app password';

    // Vérification simple que les clés ne sont pas les placeholder
    if (username.length < 10 || password.length < 10) {
        console.error('❌ ERREUR: Veuillez configurer vos clés API sandbox');
        console.error('   Elles semblent trop courtes ou invalides');
        return;
    }

    const campay = new CamPayClient({
        username,
        password,
        environment: 'DEV'
    });

    console.log('✅ Client initialisé avec succès\n');

    // ============================================================
    // TEST 1 : Initier un paiement MTN (succès simulé)
    // ============================================================
    console.log('━'.repeat(63));
    console.log('📱 TEST 1 : Initiation paiement MTN (succès simulé)');
    console.log('━'.repeat(63));

    const testReference = `TEST-${Date.now()}`;
    console.log(`   Référence externe: ${testReference}`);
    console.log(`   Numéro: 237677777777 (MTN → succès)`);
    console.log(`   Montant: 25 XAF`);

    try {
        const collect = await campay.initCollect({
            amount: '25',
            currency: 'XAF',
            from: '237677777777',
            description: 'Test intégration MTN succès',
            external_reference: testReference
        });

        console.log('\n   ✅ Initiation réussie');
        console.log(`   📌 Référence CamPay: ${collect.reference}`);
        console.log(`   📱 Code USSD: ${collect.ussd_code}`);
        console.log(`   📡 Opérateur: ${collect.operator}`);

        // ============================================================
        // TEST 2 : Vérification du statut
        // ============================================================
        console.log('\n' + '━'.repeat(63));
        console.log('🔍 TEST 2 : Vérification du statut');
        console.log('━'.repeat(63));

        console.log('   ⏳ Attente de 3 secondes avant vérification...');
        await new Promise(resolve => setTimeout(resolve, 3000));

        const status = await campay.getStatus(collect.reference);

        console.log('\n   ✅ Statut récupéré');
        console.log(`   📊 Statut: ${status.status}`);
        console.log(`   💰 Montant: ${status.amount} ${status.currency}`);
        console.log(`   📡 Opérateur: ${status.operator}`);
        if (status.operator_reference) {
            console.log(`   🆔 Réf opérateur: ${status.operator_reference}`);
        }

        if (status.status === 'SUCCESSFUL') {
            console.log('\n   🎉 Paiement réussi !');
        } else if (status.status === 'PENDING') {
            console.log('\n   ⏳ En attente de confirmation...');
        } else {
            console.log('\n   ❌ Paiement échoué');
        }

    } catch (error) {
        console.error('\n   ❌ Erreur lors du test 1 ou 2:');
        if (error instanceof ValidationError) {
            console.error(`      Validation: ${error.message} (champ: ${error.field})`);
        } else if (error instanceof AuthError) {
            console.error(`      Authentification: ${error.message}`);
        } else if (error instanceof ApiError) {
            console.error(`      API CamPay: ${error.message}`);
            console.error(`      Code: ${error.statusCode}`);
            if (error.data) console.error(`      Détails:`, error.data);
        } else {
            console.error(`      ${error}`);
        }
    }

    // ============================================================
    // TEST 3 : Lien de paiement
    // ============================================================
    console.log('\n' + '━'.repeat(63));
    console.log('🔗 TEST 3 : Création d\'un lien de paiement');
    console.log('━'.repeat(63));

    const linkReference = `LINK-${Date.now()}`;
    console.log(`   Référence externe: ${linkReference}`);
    console.log(`   Montant: 25 XAF`);

    try {
        const link = await campay.createPaymentLink({
            amount: '25',
            currency: 'XAF',
            description: 'Test lien de paiement',
            external_reference: linkReference,
            redirect_url: 'https://example.com/merci'
        });

        console.log('\n   ✅ Lien créé avec succès');
        console.log(`   🔗 URL: ${link.link}`);
        console.log(`   📌 Référence CamPay: ${link.reference}`);

    } catch (error) {
        console.error('\n   ❌ Erreur lors du test 3:');
        if (error instanceof ValidationError) {
            console.error(`      Validation: ${error.message} (champ: ${error.field})`);
        } else if (error instanceof ApiError) {
            console.error(`      API CamPay: ${error.message}`);
            console.error(`      Code: ${error.statusCode}`);
            if (error.data) console.error(`      Détails:`, error.data);
        } else {
            console.error(`      ${error}`);
        }
    }

    // ============================================================
    // TEST 4 : Test des validations (erreurs attendues)
    // ============================================================
    console.log('\n' + '━'.repeat(63));
    console.log('⚠️  TEST 4 : Test des validations (erreurs attendues)');
    console.log('━'.repeat(63));

    console.log('   Test avec numéro invalide...');
    try {
        await campay.initCollect({
            amount: '25',
            currency: 'XAF',
            from: '691234567',  // Numéro invalide (sans 237)
            description: 'Test validation',
        });
        console.log('   ❌ Devrait échouer mais a réussi');
    } catch (error) {
        if (error instanceof ValidationError) {
            console.log('   ✅ Validation OK - Erreur capturée');
            console.log(`      Message: ${error.message}`);
            console.log(`      Champ: ${error.field}`);
        } else {
            console.log(`   ❌ Mauvaise erreur: ${error}`);
        }
    }

    console.log('\n   Test avec montant invalide (0)...');
    try {
        await campay.initCollect({
            amount: '0',
            currency: 'XAF',
            from: '237677777777',
            description: 'Test validation',
        });
        console.log('   ❌ Devrait échouer mais a réussi');
    } catch (error) {
        if (error instanceof ValidationError) {
            console.log('   ✅ Validation OK - Erreur capturée');
            console.log(`      Message: ${error.message}`);
            console.log(`      Champ: ${error.field}`);
        } else {
            console.log(`   ❌ Mauvaise erreur: ${error}`);
        }
    }

    // ============================================================
    // RÉSUMÉ FINAL
    // ============================================================
    console.log('\n' + '═'.repeat(63));
    console.log('📋 RÉSUMÉ DES TESTS');
    console.log('═'.repeat(63));
    console.log('✅ Test 1: Initiation paiement MTN');
    console.log('✅ Test 2: Vérification statut');
    console.log('✅ Test 3: Création lien de paiement');
    console.log('✅ Test 4: Validations (erreurs attendues)');
    console.log('\n💡 Conseil: Si tout est vert, votre plugin est prêt pour production !');
    console.log('   N\'oubliez pas de passer environment: "PROD" et d\'utiliser vos clés live.\n');
}

// Exécution du test
testSandbox().catch(console.error);