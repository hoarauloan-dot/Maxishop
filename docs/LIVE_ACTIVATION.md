# MAXI SHOP 974 — ouverture réelle (verrouillée)

État vérifié au 16 décembre 2026 : `live_checkout_config.sales_enabled=false`, avec une contrainte SQL qui interdit `true`. Aucun achat réel ne doit être tenté. La clé Stripe restreinte et le secret du webhook sont configurés côté Supabase ; la destination Stripe est activée avec les 7 événements prévus. La signature invalide est refusée (HTTP 400) et la commande est toujours refusée sous verrou (HTTP 423). Aucun événement de paiement réel n'a encore été rapproché.

## Parcours prévu

1. Le client accepte les CGV et voit un devis recalculé par `build_customer_order_quote` à partir des prix publiés, du transport et des frais d'import configurés côté serveur.
2. `begin_live_checkout` crée la commande, la réservation du stock et un code privé de suivi dans une seule transaction. Une serrure de transaction protège les commandes concurrentes. Le total est recontrôlé avant toute demande à Stripe.
3. La fonction `maxishop-live-checkout` vérifie le compte Stripe, crée une session Checkout en mode réel avec une clé d'idempotence, puis lie la session et son échéance à la commande. Le bouton public reste inactif tant que la configuration est verrouillée.
4. Le webhook `maxishop-live-webhook` vérifie la signature sur le corps brut, le compte et la session relue chez Stripe, puis rapproche le paiement, la réservation et la file de notification. Une anomalie de stock lors d'un paiement tardif nécessite un traitement manuel ; elle n'est jamais présentée comme une commande à expédier.
5. Le suivi client utilise une référence et un code aléatoire de 256 bits, enregistré uniquement sous forme hachée côté base. Le navigateur conserve localement le code après la redirection.

## Prérequis avant tout essai de vente

- Informations professionnelles et régime fiscal vérifiés : identité et adresse de l'entrepreneur individuel, mention et calcul de TVA applicables, CGV définitives. Le SIRET est encore en cours d'attribution ; son absence seule ne doit pas servir de blocage général, mais la mention provisoire sur les factures doit être validée pour ce dossier. Le profil de MAXI Gestion permet de saisir le SIRET ultérieurement sans modifier le code. Les modèles de facture et d'avoir doivent être validés avec leurs mentions complètes. Le registre de numérotation seul ne constitue pas un document conforme.
- La synthèse INPI indique le 01/01/2027 comme début d'activité et la formalité est encore en cours. Avant une vente antérieure, vérifier le texte et la portée de la confirmation écrite évoquée par l'entrepreneur, puis mettre en cohérence la formalité et les documents commerciaux si nécessaire.
- Transport, frais d'import facturés, disponibilité réelle des tailles, provenance et délais confirmés. Compléter `live_checkout_config.import_cents` et `legal_version` uniquement avec des valeurs approuvées.
- Clé Stripe réelle restreinte configurée dans les secrets Supabase sous `MAXISHOP_STRIPE_LIVE_KEY` ; secret de signature sous `MAXISHOP_STRIPE_WEBHOOK_SECRET`. Ne jamais les mettre dans GitHub, le navigateur ou un journal. Le compte attendu est `acct_1UmI7M90Q48mVFgJ`. Contrôler à nouveau ces secrets après toute rotation.
- Destination HTTPS `https://ybfuprezzfdgobqxqxnu.supabase.co/functions/v1/maxishop-live-webhook` enregistrée et activée dans Stripe avec les événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `refund.created`, `refund.updated`, `refund.failed`. Il reste à vérifier une livraison et un rapprochement réels après l'ouverture autorisée. Les avoirs exigent un remboursement confirmé dans le registre vérifié.
- Connecter un expéditeur transactionnel vérifié et tester le traitement idempotent des tâches `live_notification_jobs`. Une tâche en file n'est pas un message envoyé.
- Vérifier le retour client et la conservation du code de suivi sur iPhone, le paiement asynchrone, l'expiration, l'échec, la reprise après panne, les quantités simultanées, le remboursement et les avoirs en environnement isolé. Aucun paiement réel durant la préparation.
- Une revue finale et une migration spécifique seront nécessaires pour retirer la contrainte `sales_enabled=false`. Ne jamais lever ce verrou par une modification isolée.

## Vérifications faites sans vente réelle

Migration de réservation appliquée ; appel SQL refusé sous verrou sans insertion de commande ni de réservation. Fonction Checkout déployée et testée par requête de contrôle : HTTP 423 `sales_locked` avec clé détectée. Le webhook répond HTTP 400 `invalid_signature` à une requête falsifiée ; ce contrôle ne constitue pas un test de livraison valide. Six contrôles simulés couvrent notamment les remboursements et l'ignorance des événements issus d'autres intégrations du même compte Stripe. Aucune commande réelle, facture, note de crédit ni tâche de notification réelle n'existe ; les quatre anciennes commandes test sont conservées. Aucun document fiscal ni e-mail réel n'a été émis. Le SIRET et les mentions de TVA restent absents du profil vendeur dans Supabase.
