# Statistiques KmaaS et confidentialité

Le module logs SEP (`/api/v1/{tenantId}/admin/logs/conf`) exporte vers `/api/public/logs/ingest/{orgId}`. Utiliser l'authentification Basic prévue par l'API : `authentication.enable=true`, `type=basic`, un `user_id` dédié et le jeton de collecte comme `password`. Bearer est également accepté par le collecteur. Après rotation du jeton, mettre à jour la configuration SEP.

## Contrat testé

- Objets JSON, tableaux JSON et NDJSON ; maximum 5 000 logs et 5 Mio par requête, refus explicite sans troncature.
- KmaaS version 2 : `timestamp`, `severity`, `kind`, `category`, `action`, `correlation_id`, `tenant_id` (lorsqu'il existe, doit correspondre au `sep_tenant_id` configuré). Les formats versionnés autres que 2 sont refusés. Le format historique de la console `operation/module/outcome/occurred_at` reste accepté, sans garantie de compatibilité KmaaS v1.
- Sources : [champs communs](https://documentation.stormshield.eu/SEP/en/Content/V2_Log_Guide/logs_common_fields.htm), [HTTP](https://documentation.stormshield.eu/SEP/en/Content/V2_Log_Guide/kind_http.htm), catégories domain KAS/DKE/crypto_api/CSE du même guide. L'OpenAPI configure l'export mais ne définit pas son enveloppe : vérifier avec un export réel avant de déclarer l'intégration complète.

## Calculs

Chaque log unique incrémente « Logs reçus ». Seules les actions `kind=domain` des catégories KAS, DKE, crypto_api et CSE (hors `setup`) incrémentent « Opérations ». Une même corrélation + module + action ne compte qu'une fois. HTTP receive, authentification, setup et événements système ne sont pas des opérations de chiffrement.

Les sévérités `emerg/alert/crit/err` ou un bloc `error` indiquent un échec ; `info/notice/warning` un succès ; les autres résultats restent indéterminés. Une corrélation contradictoire conserve le premier résultat reçu ; ce n'est pas une reconstitution de traces complètes. L'horodatage est requis en v2, les dates futures au-delà de cinq minutes sont refusées. Les compteurs sont regroupés à l'heure UTC et affichés sur une journée UTC sélectionnée ou trente jours.

Les anciens événements sont repris comme compteurs `legacy` : ils ne sont pas assimilés à des opérations corrélées. Leur stockage historique est déprécié et reste présent jusqu'à une purge explicite ; aucun nouveau log n'y est écrit.

## Conservation et relais

Le contenu brut n'est ni inséré en base ni journalisé par le collecteur ; il existe en mémoire pendant la requête et est envoyé aux SIEM actifs. Seuls des compteurs et dernières dates de réception persistent. Des empreintes SHA-256 sans contenu de log empêchent le recomptage pendant 48 h ; purge horaire et à la prochaine réception pour le tenant. Prévoir la même tâche de purge sur l'installation PostgreSQL on-prem si pg_cron n'est pas disponible.

Les incréments sont transactionnels, sérialisés par tenant et réservés au service ; la lecture suit les droits de la hiérarchie. Les tableaux de bord ne lisent plus de logs, ni de résultats d'appels d'administration.

Le relais est sans file de reprise durable : une destination indisponible retourne HTTP 502 après mise à jour des compteurs ; KmaaS doit retransmettre. Les statistiques ne sont pas recomptées dans la fenêtre de 48 h, mais un SIEM ayant déjà accepté le lot peut recevoir un doublon. Sans SIEM actif, le collecteur accepte les compteurs, retourne `destinations=0`, et ne conserve pas les logs. Une erreur de statistiques retourne 503 ; une erreur de format/tenant 400 ; un jeton incorrect 401 ; un tenant inactif 403. Limite de six destinations simultanées.

Une garantie de livraison sans perte exige une politique de retransmission KmaaS et une déduplication SIEM ; elle ne peut pas être promise par un collecteur qui ne conserve pas les logs.

## Recette effectuée

Collecteur HTTP réel et base PostgreSQL, avec la session partenaire du demandeur : trois logs synthétiques (deux logs métier corrélés et un HTTP receive) donnent trois logs et une opération. La retransmission du même lot donne zéro nouvel incrément. La lecture dans l'onglet Consommation et le téléchargement CSV affichent ces compteurs ; aucune ligne n'est insérée dans l'ancien stockage. L'appel direct d'écriture des compteurs avec une session utilisateur est refusé, et les compteurs d'un autre partenaire ne sont pas lisibles. Le tenant temporaire et ses compteurs ont été supprimés après la recette. Affichage vérifié à 1280 et 390 pixels.

Ce contrôle n'utilise pas un serveur KmaaS réel, ni un SIEM authentifié : ces deux recettes restent à faire sur des environnements autorisés.
