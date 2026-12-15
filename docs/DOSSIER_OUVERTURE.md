# MAXI SHOP 974 — Dossier d'ouverture
État du 15 décembre 2026. **Préparation uniquement. Ventes réelles verrouillées.**
Aucun identifiant fiscal, justificatif personnel, clé secrète ou coordonnées bancaires dans ce dossier.

## A. Informations à obtenir / vérifier
| Élément | Dépendance | Destination |
|---|---|---|
| SIREN, SIRET, RNE/RCS, date effective | Immatriculation INPI | Fiche professionnelle privée, puis mentions vérifiées |
| Adresse professionnelle et téléphone | Confirmation du vendeur | Mentions, CGV, facturation |
| TVA, versement libératoire, cotisations applicables en 2027, EORI si requis | SIE, CGSS/Urssaf, douane | Prix, facturation et simulateur |
| Importation et prix total | Réponse des douanes et conditions écrites du fournisseur/transporteur | Frais, CGV, devis serveur |
| Retour | Adresse réellement utilisable et frais directs | CGV, SAV |
| Médiateur | Convention ou affiliation effective avec médiateur référencé compétent | CGV et mentions |
| Conformité par produit | Documents fournisseur, droits de revente, composition/étiquetage, fabricant, opérateur responsable UE si applicable, avertissements, traçabilité, disponibilité et délai | Fiches articles, preuves privées à conserver |
| REP | Identification des filières applicables (textiles/chaussures, emballages notamment), assujettissement et IDU si requis | CGV, catalogue, organisation |
| RGPD | Rôles, contrats, destinataires et pays des prestataires, durées et garanties de transfert | Registre privé et politique |
| Domaine | Choix et achat expressément autorisés | Cloudflare, TLS, URLs Stripe et liens |
| Stripe | Compte production dédié validé, configuration et tests réels autorisés | Secrets serveur uniquement |
| E-mail | Installation du déclencheur Google, test de réception, puis modèles et service de production validés | Notifications |

## B. Demande à adresser à la douane
Destinataire officiel : pae-reunion@douane.finances.gouv.fr.
Source : https://www.douane.gouv.fr/les-cellules-conseil-aux-entreprises-cce
**Brouillon, non envoyé.**

Objet : Demande de conseil — vente en ligne et livraison directe à La Réunion

Bonjour,

Je prépare une micro-entreprise d'achat-revente en ligne de vêtements, chaussures, sacs et accessoires, destinée aux consommateurs à La Réunion. Mon immatriculation est en cours. Les fournisseurs pourraient expédier les colis directement aux clients, depuis l'étranger, sans transit par mon domicile.

Pourriez-vous m'indiquer les obligations applicables à ce circuit, notamment :
- l'identité de l'importateur et du redevable, les formalités et l'éventuel numéro EORI ;
- la base de calcul des droits de douane, TVA à l'importation, octroi de mer et octroi de mer régional, les règles concernant les petits colis et les justificatifs à conserver ;
- les modalités permettant de communiquer un prix total conforme avant la commande, sans facturation imprévue au client ;
- les documents et informations à obtenir du fournisseur et du transporteur.

Je souhaite mettre en place une procédure conforme avant toute vente réelle. Je peux vous communiquer les précisions nécessaires sur les pays d'origine, produits et modalités d'expédition.

Merci pour votre aide.
Cordialement,
MAXI SHOP 974

## C. Médiation
Consulter la liste officielle par secteur et solliciter les organismes effectivement compétents pour la vente en ligne à La Réunion.
https://www.economie.gouv.fr/mediation-conso/vous-etes-un-professionnel/choisir-un-mediateur-de-la-consommation
Demander conditions d'adhésion, tarifs annuels et par dossier, périmètre géographique, délai d'activation, coordonnées à afficher. Ne désigner aucun médiateur sans accord effectif.

## D. Domaine
Contrôle Cloudflare Registrar du 15/12/2026 : maxishop974.com disponible, coût indiqué 11,17 USD/an à l'enregistrement et au renouvellement. Disponibilité et prix à revérifier avant achat, taxes éventuelles non confirmées. Les extensions .fr et .re sont signalées non prises en charge par ce canal ; leur disponibilité n'a pas été établie.
Vérifier disponibilité auprès de l'Afnic et droits antérieurs : https://www.afnic.fr/noms-de-domaine/tout-savoir/whois-trouver-un-nom-de-domaine/
Aucun achat, domaine réservé ou modification DNS effectué.
Après achat : zone dédiée et certificat HTTPS, route Custom Domain vers le Worker MAXI SHOP uniquement, tests de liens, authentification, origines CORS, URLs de retour Stripe, politique de confidentialité et e-mails. Ne pas supprimer la prévisualisation avant validation.

## E. Test e-mail sans SIRET
1. Ouvrir le projet Google Apps Script MAXI SHOP déjà configuré.
2. Ajouter un fichier .gs distinct avec le contenu de apps-script/notifications-test.gs ; conserver Code.gs et les propriétés existantes.
3. Enregistrer et exécuter installerNotificationsMaxiTest ; autoriser uniquement les accès nécessaires. Ne jamais communiquer la clé.
4. Mettre volontairement une confirmation fictive en file dans Préouverture. Exécuter traiterNotificationsMaxiTest ou laisser le déclencheur la traiter ; contrôler Gmail et statut après actualisation.
5. Activer la mise en file automatique des futurs scénarios uniquement après réception confirmée. Désactiver ne supprime pas les tâches déjà en attente. arreterNotificationsMaxiTest supprime le déclencheur.
Le code actuel ne peut écrire qu'à la boîte MAXI SHOP. Aucun envoi client réel, aucune pièce jointe réelle, aucune donnée client.

## F. Contrat technique de production — à finaliser après validation A
- Prix, disponibilité, taxes et version CGV calculés et validés côté serveur. Les paramètres envoyés par le navigateur ne font pas autorité. Ne jamais lever la contrainte sales_enabled=false avant le feu vert final.
- Réservation de disponibilité par variante ou approvisionnement confirmé, expiration et réconciliation atomique. Séparer les commandes payées des sessions expirées.
- Enregistrer la commande et la preuve d'acceptation (version exacte du texte, date, total, délai), permettre la correction avant paiement. Envoyer la confirmation contractuelle sur support durable.
- Stripe production : compte exclusivement MAXI SHOP, clés et secret de webhook séparés, vérifier signature, mode live, compte, devise, montant, référence et idempotence. Réconcilier le statut côté serveur, gérer paiements tardifs, échecs, annulations, remboursements et rapprochements. Ne pas copier un identifiant sandbox dans la production.
- Facturation : identité et mentions légales définitives, date de vente/livraison pertinente, numérotation chronologique distincte de TEST, documents figés, avoirs en cas de correction, archivage comptable. Tenir le registre des achats et le livre des recettes. Vérifier calendrier de facturation électronique/e-reporting. Export actuel = test, pas un registre comptable conforme.
- Rétractation : accès consommateur sans frais pendant le délai, identifier le contrat et le demandeur de façon sûre, confirmer explicitement, enregistrer l'horodatage, accusé durable au client, gestion SAV et remboursement selon le droit. La version actuelle est une démonstration administrateur.
- E-mails réels : destinataire associé à la commande vérifiée, modèles versionnés, confirmation de vente durable, expédition/suivi, livraison, incident, accusé de rétractation et remboursement confirmé ; aucune donnée de paiement sensible. Déduplication, journal des échecs, reprise et quotas. Séparer de la file test.
- Conformité : intégrer l'encadré réglementaire intégral de l'annexe de D.211-2 applicable, finaliser CGV et mentions, tester la lisibilité et la preuve d'acceptation. Ne pas présumer que des taxes inconnues sont acceptées.
- RGPD : minimisation, contrôle d'accès, droits, durée, contrats et transferts hors EEE ; vérifier avant expédition de coordonnées clients.
- Audit : tests navigateur iPhone/desktop, multi-onglets, concurrence et expiration, webhooks répétés, erreurs fournisseur, retour/rétractation, restauration des sauvegardes. Contrôler Auth et mots de passe compromis. Effectuer un test autorisé de production après immatriculation et avant ouverture. Confirmer que le 1er janvier 2027 est toujours la date de début applicable.

## Sources
- CGV : https://entreprendre.service-public.gouv.fr/vosdroits/F33527
- E-commerce : https://entreprendre.service-public.gouv.fr/vosdroits/F23455
- Garanties (annexe D.211-2) : https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000045981314/
- Facturation : https://entreprendre.service-public.gouv.fr/vosdroits/F31808
- Registres : https://entreprendre.service-public.gouv.fr/vosdroits/F36018
- Dropshipping : https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques/dropshipping-comment-respecter-la-reglementation
- Fiscalité outre-mer : https://www.douane.gouv.fr/fiche/fiscalite-douaniere-dans-les-departements-doutre-mer
- Sécurité des produits : https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques/obligation-generale-de-securite
- REP : https://entreprendre.service-public.gouv.fr/vosdroits/F37937
- CNIL transferts : https://www.cnil.fr/fr/clauses-contractuelles-types-entre-responsable-de-traitement-et-sous-traitant
- Rétractation : https://www.economie.gouv.fr/particuliers/mes-droits-conso/bien-consommer/vente-distance-tout-savoir-sur-votre-droit-de-retractation

Ce dossier ne remplace pas un contrôle juridique ou fiscal individualisé. Les confirmations externes et les tests de production restent nécessaires.
