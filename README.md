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
