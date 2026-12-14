# MAXI SHOP 974

Version de préparation 0.1.0. Site statique et administration Supabase. Les produits restent en brouillon avant vérification des prix, stocks, provenance et authenticité. Aucun paiement ni commande réelle. Ne jamais déposer une clé secrète Supabase dans ce dépôt public. L'administration nécessite un utilisateur authentifié explicitement inscrit dans public.admins.

## Préouverture — 13 décembre 2026
- Boutique publique : catalogue et panier de simulation, sans vente réelle.
- Administration : produits, commandes test, historique client réel vide, finances et fournisseurs en simulation.
- Stripe : compte MaxiShop sandbox uniquement, Checkout, retour automatique et webhook signé. Ne pas utiliser de données personnelles ni de carte réelle en test.
- Les commandes test du nouveau parcours utilisent un profil fixe de démonstration. La confirmation téléchargeable n'est ni une facture ni un e-mail envoyé.
- Coûts : inconnus distincts des zéros ; résultat simulé avant charges générales. Aucun achat fournisseur automatisé.
- Avant lancement : vérifier provenance et conformité, identité professionnelle, CGV, TVA, frais import/livraison, politique de retour, médiateur, protection des données, parcours de commande réel, gestion de stock, remboursements et e-mail. Activer Stripe live seulement après validation explicite.
- Tests navigateur : catalogue, panier, remplissage démo, enregistrement admin, paiement carte fictive, retour et statut, confirmation fictive, coûts et suivi, contrôle non-admin.

## Mise à jour du 14 décembre 2026
- Deux installations iPhone indépendantes (boutique et gestion).
- Préouverture : checklist privée, boîte d'aperçus de confirmation, demandes de remboursement fictives intégrales ou partielles. Aucun e-mail transmis et aucun appel Stripe de remboursement depuis le site.
- Les aperçus sont créés par la base après confirmation du paiement de démonstration ; une seule ligne par commande.
- Devis serveur : prix du catalogue, tailles et stocks contrôlés ; frais de livraison et d'import à fournir par un futur serveur de confiance. Aucune route publique et aucune réservation de stock.
- Verrou DB : insertion de commandes réelles interdite, même pour le service serveur ; levée uniquement par une migration explicite après validation des prérequis. Le mode test reste indépendant.
- À tester : affichage Préouverture, aperçu e-mail, demande de remboursement fictive puis annulation, vérifier que les paiements Stripe ne changent pas. Avant production, finaliser le parcours client réel, réservation et gestion de stock, règles de frais et livraison, envoi transactionnel et remboursement Stripe.

## Laboratoire stock — 14 décembre 2026
- `stock-lab.html` depuis Préouverture : trois références inventées avec stock par variante, panier multi-articles, réservation de 15 minutes, confirmation, annulation et expiration simulées. Les réservations expirées ne consomment plus de stock et sont rapprochées lors d’une opération suivante.
- Les RPC de simulation sérialisent les opérations avec un verrou transactionnel et enregistrent les prix côté base. Une référence identique ne crée pas de doublon ; un panier différent avec la même référence est refusé. Accès administrateur uniquement. Les écritures directes des administrateurs sur les tables de simulation ne sont pas un modèle de sécurité de production.
- Vérifications SQL transactionnelles annulées : rupture, panier multi-articles, prix injecté ignoré, répétition, annulation, confirmation, expiration réelle d'une date passée, accès non-admin. Aucun effet sur les commandes Stripe test ni les produits.
- Production (non activée) : décider stock physique ou approvisionnement à la commande et disponibilité par taille, puis créer des réservations privées liées aux commandes clients avec accès serveur exclusif. L’expiration devra être coordonnée avec l’expiration de la session de paiement et la vérification de paiement, sans libérer une commande payée. Un webhook signé devra confirmer ou rapprocher les stocks et les commandes de façon atomique et idempotente ; une reprise en cas de panne, les remboursements et les tests concurrents devront être validés. Le verrou des ventes réelles reste en place. Ne pas utiliser les boutons de simulation comme preuve de paiement.

## Approvisionnement — choix validé par Loan
Lancement sur commande, évolution vers un modèle hybride. `procurement_config` conserve le mode par défaut et `product_procurement_overrides` prépare les exceptions par produit. Configuration privée sans effet sur la boutique actuelle, sans disponibilité fournisseur présumée ni réservation physique. Le circuit de livraison reste à confirmer. Aucune commande réelle avant validation des fournisseurs, de la provenance, des délais et des obligations commerciales ; le verrou de production reste actif.

Décision livraison : directement du fournisseur au client au lancement. Le futur modèle hybride pourra prévoir un circuit distinct pour les articles physiquement stockés. Aucun transfert de coordonnées client au fournisseur ni achat automatique n'est activé. Les frais, taxes, délais, conditions de retour et règles de protection des données restent à confirmer.

Décision tarifaire : livraison gratuite au client, frais de transport intégrés aux prix affichés. Configuration du supplément transport à 0 centime ; taxes et frais d'import à vérifier et non présumés nuls. Les prix existants ne sont pas modifiés et leur rentabilité reste à vérifier. Ventes réelles verrouillées.

Décisions préouverture validées : délai cible de 3 à 4 semaines, sous réserve de confirmation des fournisseurs. SAV et retours : espace dédié à prévoir, annulation avant transmission au fournisseur, traitement des colis non reçus, produits non conformes et rétractations selon les droits applicables. Conditions définitives et adresse de retour à valider. Loan vérifiera la provenance, l'authenticité et la légalité de la revente ; aucun de ces prérequis n'est marqué terminé. Taxes d'importation en attente, ventes réelles verrouillées.

Service client : e-mail uniquement, adresse de contact dédiée fournie par Loan (enregistrée dans la checklist privée). Pas de WhatsApp ni de messagerie client intégrée. Suivi interne SAV à développer. Envoi automatique à configurer ; aucune connexion Gmail ni envoi actif.

## SAV et livraisons — mise à jour du 14 décembre 2026
- `service.html` : dossiers SAV de simulation, états, solution de clôture obligatoire, historique des échanges fictifs, lien vers les demandes de remboursement, suivi fournisseur et contrôle manuel fictif de disponibilité sur les commandes payées.
- `test_delivery_events` : historique des changements de statut, transporteur, référence et date estimée. Aperçus de notifications d'expédition, livraison et incident sur les commandes test payées lorsque leur statut change ; aucun envoi ni achat réel. Pas de reconstitution rétroactive des événements antérieurs.
- Finances : marge limitée aux commandes entièrement chiffrées, coûts connus et demandes de remboursement fictives distinctes des encaissements.
- Vérifications SQL avec rollback : SAV, clôture, échanges, déduplication des notifications lors d'un réenregistrement identique, contrôle fournisseur et refus d'une commande impayée, suppression des tests non payés, accès non-admin. Le script de test de disponibilité a été corrigé puis exécuté avec succès. Contrôles de liens et des identifiants HTML effectués avant déploiement. Test navigateur authentifié restant à effectuer.
- Séparation : ventes réelles toujours bloquées, catalogue et paiements de test conservés. Production, achats fournisseurs, remboursement Stripe réel et service d'envoi non activés. Les justificatifs, tarifs, taxes et obligations légales doivent être validés avant ouverture.

## Audit de préouverture — 14 décembre 2026
- Étapes 30–40 : tests fonctionnels validés par Loan. Audit statique : 21 fichiers du Worker comparés à GitHub, 22 tables publiques avec RLS ; 20 tables privées testées en lecture sous un rôle authentifié non administrateur sans lignes visibles. Les permissions anonymes ont été contrôlées. Aucune modification du catalogue, des commandes test et des paiements (4, total 390 EUR).
- Corrections déployées : masquage de l'administration sur événement SIGNED_OUT et restauration depuis le cache de navigation ; statistiques de commandes sur tous les résultats filtrés ; avertissement si le panier est ajusté ; textes de préouverture et cohérence livraison gratuite, délai cible 3–4 semaines à confirmer. Les six fichiers corrigés ont été comparés exactement au Worker après déploiement. Retest navigateur nécessaire ; pas de test de charge, audit de pénétration indépendant ou validation de production.
- Advisor sécurité : protection des mots de passe compromis désactivée (à examiner dans Auth) ; test_payment_events volontairement sans politique publique, réservé au serveur. Aucun nouveau paiement, aucun envoi de mail, aucune vente réelle. Les frais import, la provenance, la conformité, le statut professionnel, les CGV et les services de production restent des prérequis.

## Connexion e-mail — 14 décembre 2026
- Étape 42.8 : Loan confirme la réception du message de connexion depuis MAXI Gestion, via la fonction `maxishop-mail-connection-test` et Google Apps Script. Envoi unique vers la boîte du vendeur. Les paramètres sensibles restent dans les secrets Supabase et les propriétés du script ; aucune valeur dans le dépôt.
- Les notifications clients restent des aperçus ; pas d'envoi automatique en production. La file d'envoi, l'idempotence, les reprises, les quotas, la confidentialité et les modèles définitifs restent à valider avant ouverture.
