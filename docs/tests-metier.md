# Tests métier — couverture et limites

## Exécution

```sh
bun install --frozen-lockfile
bun run test
```

Le workflow `.github/workflows/ci.yml` exécute les tests et la couverture sur les PR (voir docs/ci-cd.md) une fois livré au dépôt GitHub. Il ne crée pas les PR ni les releases. Configurer ce contrôle comme obligatoire dans les protections de branche ; cette configuration distante n'est pas effectuée ici.

Toute fonctionnalité métier nouvelle ou modifiée doit être accompagnée de tests dès son introduction : succès, erreurs, permissions et effets attendus. Ne pas utiliser des tests de texte, de style ou des snapshots pour prouver une règle métier.

## Tests exécutables actuels

| Fonctionnalité         | Contrôles                                                                                                              | Niveau                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Inscription partenaire | E-mail, mot de passe, deux noms, refus de nom vide, absence de rôle fourni par le client                               | Client Auth simulé                                 |
| Organisations          | Partenaire/client, mode mock/live, modules initiaux, invitation admin, audit, validation d'entrée et erreur d'écriture | Validateurs et handlers réels, persistance simulée |
| Tenants de test        | Expiration par défaut et délai personnalisé, absence d'expiration pour un client normal                                | Handler réel, horloge fixée                        |
| Invitations            | Refus non-admin, quatre rôles, compte existant, lien de choix du mot de passe et erreur de livraison                   | Handler réel, Auth/persistance simulés             |
| Clés                   | Création, rotation, activation, désactivation, clé absente, miroir mock/live, échec SEP                                | Handler réel, SEP/persistance simulés              |
| KAS / DKE / logs       | Enregistrement et audit des trois configurations                                                                       | Handler réel, persistance simulée                  |
| Consommation           | Journée UTC / trente jours, filtres tenants, pagination exhaustive des compteurs, agrégation pondérée                   | Requête réelle, réponses simulées                  |
| SEP                    | Variables obligatoires, authentification Basic, contrat JSON et statut d'erreur                                        | Client réel, HTTP simulé                           |
| SIEM                   | JSON, Splunk HEC, CEF, erreurs réseau/HTTP, permissions du test et mémorisation du résultat                            | Client/handler réels, HTTP/persistance simulés     |

Ces tests ne valident pas les RLS, l'authentification du middleware, ni un serveur externe : le harnais de tests exécute les handlers sans la couche de transport TanStack. Ils décrivent le comportement existant et ne remplacent pas une recette réelle. Les tests du collecteur couvrent le format KmaaS v2, les lots JSON/NDJSON, les refus de jeton/tenant, les erreurs de persistance et de relais ; les tests PostgreSQL doivent exercer l'incrément atomique et les empreintes de corrélation.

## Couverture réelle restant obligatoire

- PostgreSQL : installation des migrations, triggers de création/confirmation, priorité des invitations, idempotence, impossibilité de choisir rôle/parent par métadonnées, isolation entre partenaires et héritage des rôles sur descendants.
- Comptes : confirmation avec une adresse de test recevant les e-mails, connexion/déconnexion, invitation, récupération et changement de mot de passe, refus des mots de passe divulgués.
- MFA : enrôlement, code correct/incorrect, niveau de session et exigence par tenant, récupération.
- Administration : lecture après écriture dans la console avec comptes admin/operator/viewer/auditor ; accès refusés sans effets externes.
- Consommation : calcul des totaux, échecs, regroupements quotidiens et export CSV, avec événements réels et cas limites.
- SEP live : création client/admin, clés, rotation et configurations sur une API de test autorisée.
- Collecte : point d'entrée présent ; tester avec un vrai export KmaaS et un SIEM recevant les logs, ainsi que les retransmissions après échec. Les empreintes expirent à 48 h ; au-delà, une retransmission peut être recomptée. Aucun buffer durable de logs n'est conservé.
- SIEM : destination de test authentifiée, événement reçu réellement et reprise sur incident ; les jetons HEC/Sentinel ne sont pas encore envoyés par le client actuel.
- On-prem : démarrage indépendant avec PostgreSQL et Auth compatibles, mise à jour et restauration. Le packaging/release et l'expiration automatique restent à livrer.

Ne pas transformer ces scénarios en tests toujours verts ou en assertions sur des copies de règles SQL. Les essais doivent appeler les fonctions et politiques réellement déployées sur un environnement isolé, avec plusieurs comptes et des données dédiées, sans modifier les données client.
