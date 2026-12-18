# SEP Console — déploiement on-prem sécurisé

## Périmètre et limites

Ce guide décrit une installation Linux derrière HTTPS, avec un backend d'authentification et de données exploité par le client. Deux voies existent :

- **Voie A — Docker Compose tout-en-un** (section 0) : une pile `deploy/compose/` embarquant PostgreSQL, Auth, API REST, migrations, console et passerelle. Recommandée pour une installation simple ; non encore recettée sur une infrastructure cliente.
- **Voie B — installation manuelle** (sections 1 à 6) : backend compatible fourni par le client, compilation Node et systemd.

Les sections 7 à 11 (HTTPS, premier administrateur, SEP, recette, exploitation) s'appliquent aux deux voies. La recette sur une infrastructure cliente reste à effectuer avant production.

Héberger seulement la console en conservant Lovable Cloud est une installation **hybride**, pas entièrement on-prem. Une installation indépendante exige un backend auto-hébergé compatible avec les clients du dépôt : API REST, Auth, schéma `auth`, rôles `anon` / `authenticated` / `service_role`, fonctions d'authentification et politiques RLS. **PostgreSQL seul ne suffit pas.** Les clés privilégiées et le mot de passe de la base Lovable Cloud ne sont pas disponibles : fournir les identifiants de votre propre installation. Ne pas recopier les coordonnées ou données du service hébergé.

## 0. Voie A : Docker Compose tout-en-un

La pile `deploy/compose/docker-compose.yml` démarre : `db` (PostgreSQL), `auth` (GoTrue), `rest` (PostgREST), `migrate` (job unique), `app` (console, compilée par `deploy/compose/Dockerfile`) et `gateway` (nginx, port `HTTP_PORT`, 8080 par défaut). La console, `/auth/v1` et `/rest/v1` sont servis sur **une seule origine**, sans CORS. Prérequis : Docker Engine avec le plugin Compose, DNS et reverse proxy HTTPS (section 7) devant la passerelle.

```sh
cd deploy/compose
./generate-env.sh https://console.client.example   # une fois ; sans argument : http://localhost:8080
docker compose up -d --build
docker compose ps
```

- `generate-env.sh` crée `deploy/compose/.env` (mode 600, exclu de Git) : mot de passe PostgreSQL, secret JWT et clés `anon` / `service_role` signées avec ce secret. Il refuse d'écraser un `.env` existant. Conserver ce fichier dans un coffre ; ne jamais le publier ni l'inclure dans une archive.
- `PUBLIC_URL` et `ANON_KEY` sont incorporés au navigateur à la compilation : relancer `docker compose up -d --build` après modification. Un changement de secret serveur n'exige qu'un redémarrage du service concerné.
- `migrate` attend la création de `auth.users` par Auth, puis applique **toutes** les migrations `drizzle/migrations/*.sql` (0000 à 0007) dans l'ordre, chacune une fois, dans une transaction, avec un registre `public.app_schema_migrations`. Redémarrer la pile ne rejoue rien. Un échec bloque le démarrage de `app` : consulter `docker compose logs migrate`.
- Les mots de passe des rôles de service sont fixés au **premier** démarrage du volume `db-data`. Changer `POSTGRES_PASSWORD` ensuite exige de modifier aussi les rôles dans la base.
- `MAILER_AUTOCONFIRM=true` par défaut pour un essai sans e-mail. **En production, le passer à `false` et renseigner `SMTP_*`** : sinon les comptes sont confirmés sans vérification d'adresse.
- SEP live : renseigner `SEP_API_URL`, `SEP_API_KEY_NAME` et `SEP_API_KEY_VALUE` dans `.env`, puis `docker compose up -d app`.
- Ne publier que le port de la passerelle (derrière HTTPS). Ne pas exposer PostgreSQL, Auth ni PostgREST. Sauvegarder le volume `db-data` (par exemple `docker compose exec db pg_dumpall -U supabase_admin`) et tester la restauration.
- **Pas d'image prête à tirer.** L'image `app` est toujours construite sur le serveur (`--build`), y compris pour une version publiée : `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` sont figées dans le bundle navigateur, et la clé `anon` est un JWT signé avec le `JWT_SECRET` propre à chaque installation. Une image unique ne peut donc pas servir plusieurs déploiements, et `supabase-js` refuse une URL relative. Pour déployer une version précise : `git fetch --tags && git checkout vX.Y.Z`, puis `docker compose up -d --build`. L'image et l'archive de la release (`release.yml`) servent à la voie B, pas à cette voie.
- Mises à jour : sauvegarder, `git pull`, `docker compose up -d --build`. Les nouvelles migrations sont appliquées automatiquement ; revenir à l'ancienne image n'annule pas une migration.

Les données de démo insérées par `0000_migration.sql` (section 2) s'appliquent aussi ici : les examiner et les nettoyer avant ouverture aux clients. Les sections 1 à 6 ne sont pas nécessaires avec cette voie ; passer aux sections 7 à 11.

## 1. Prérequis

- Linux maintenu, Node.js 24 LTS, Bun compatible avec `bun.lock` ; épingler les versions de la chaîne de livraison et des services du backend.
- DNS, certificat TLS valide, reverse proxy maintenu et SMTP pour confirmations, invitations et récupération de mot de passe.
- Backend compatible installé selon sa documentation officielle, avec ses propres secrets et sauvegardes. SMTP, signature des jetons et fournisseurs d'identité se configurent dans ce backend, pas dans la console.
- API publique HTTPS du backend accessible aux navigateurs ; le serveur peut utiliser une adresse privée de cette même installation.
- N'exposer que HTTPS aux utilisateurs. Garder Node, PostgreSQL et l'administration du backend sur des réseaux restreints.
- Filtrer les sorties serveur vers le backend, SEP et les seules destinations SIEM autorisées. Les URL SIEM sont configurables : prévenir les accès à des services internes non autorisés par un filtrage réseau.

## 2. Initialiser les données locales

Sur un backend **neuf et isolé**, initialiser d'abord ses services Auth, leurs schémas et rôles. Vérifier la disponibilité de `gen_random_uuid()` et `gen_random_bytes()`. Appliquer une seule fois chacune, dans l'ordre numérique, **toutes** les migrations de `drizzle/migrations/` (0000 à 0007 : `0000_migration`, `0001_migration`, `0002_partner_self_signup`, `0003_harden_demo_readonly`, `0004_test_tenant_expiry`, `0005_priority2_security`, `0006_sso_connections`, `0007_usage_hourly_counters`). `0004` et `0007` exigent l'extension `pg_cron`.

Exemple depuis une machine d'administration, à répéter dans cet ordre avec le bon fichier :

```sh
psql --host=DB_HOST --port=5432 --username=DB_MIGRATOR --dbname=DB_NAME \
  --set=ON_ERROR_STOP=1 --single-transaction \
  --file=drizzle/migrations/0000_migration.sql
```

Remplacer les noms symboliques par vos valeurs. Fournir le mot de passe avec un fichier protégé ou un gestionnaire de secrets, jamais dans les arguments. Vérifier le certificat TLS des connexions distantes. Employer un compte de migration temporaire autorisé à créer les triggers applicatifs sur les utilisateurs, puis révoquer ses droits ; ne pas donner ces droits à la console.

Ces scripts supposent le backend compatible déjà initialisé. Conserver un registre des migrations : elles ne sont pas réexécutables sans suivi et ne doivent pas être relancées sur une base existante. Ne pas utiliser `drizzle-kit push` comme procédure de production. Sauvegarder avant chaque évolution.

**Attention aux données fictives :** le premier script insère des organisations de démo/test, des clés simulées, environ 2 500 événements et une destination SIEM fictive. Examiner ces données et prévoir un nettoyage par migration contrôlée avant ouverture aux clients. Ce ne sont ni des clés SEP réelles ni des consommations de production ; ne pas activer les destinations fictives.

## 3. Variables publiques à la compilation

Copier `.env.example` vers `.env.production.local` sur la machine de compilation uniquement.

| Variable                        | Valeur                                                                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | URL HTTPS de l'API du backend local accessible au navigateur, pas une chaîne PostgreSQL.                                                      |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clé publique de cette même installation. La protection des données repose sur l'identité et les RLS, pas sur la confidentialité de cette clé. |
| `VITE_SUPABASE_PROJECT_ID`      | Facultatif : non lu par le code applicatif actuel.                                                                                            |

**Tout `VITE_` est incorporé au navigateur : aucun secret sous ce préfixe.** Une modification exige une nouvelle compilation et livraison, pas seulement un redémarrage. Utiliser une machine de compilation isolée contenant uniquement les valeurs publiques ; ne pas y charger la clé privilégiée ou les clés SEP.

Vérifier qu'un ancien `.env` ou l'environnement CI ne fournit pas les valeurs du service hébergé. Ne jamais publier les fichiers `.env` réels : vérifier leur exclusion dans votre dépôt et vos archives de livraison. Le fichier d'exécution doit rester hors du dépôt. Les modèles sont volontairement vides.

## 4. Variables privées à l'exécution

Copier `deploy/runtime.env.example` vers `/etc/sep-console/runtime.env`, hors du dépôt et de `.output/public`, puis renseigner :

| Variable                                 | Usage                                                                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                               | `production`.                                                                                                                               |
| `NITRO_HOST` / `NITRO_PORT`              | `127.0.0.1` / `3000`, avec proxy sur le même hôte.                                                                                          |
| `SUPABASE_URL`                           | Obligatoire : API accessible au serveur, correspondant au même backend que l'URL publique. Une adresse privée est possible.                 |
| `SUPABASE_PUBLISHABLE_KEY`               | Obligatoire : même clé publique que celle de compilation.                                                                                   |
| `SUPABASE_SERVICE_ROLE_KEY`              | Clé privilégiée délivrée par votre backend auto-hébergé, nécessaire notamment aux invitations ; contourne les RLS, donc serveur uniquement. |
| `SEP_API_URL`                            | Mode live uniquement : URL de base HTTPS de SEP, sans les chemins d'opération.                                                              |
| `SEP_API_KEY_NAME` / `SEP_API_KEY_VALUE` | Mode live uniquement : identifiant et valeur de clé ; le client actuel utilise l'authentification Basic.                                    |

Ne pas inventer de clé privilégiée, utiliser une clé publique à sa place ou partager une clé entre installations. Le mode mock/live est un réglage par organisation, pas une variable globale `API_MODE`. Les jetons de collecte sont également propres aux organisations. `LOVABLE_CRON_SECRET*` n'est pas nécessaire au démarrage actuel ; le nettoyage automatique des tenants de test n'est pas livré.

Après saisie sécurisée :

```sh
sudo chown root:root /etc/sep-console/runtime.env
sudo chmod 600 /etc/sep-console/runtime.env
```

Utiliser `NOM=valeur`, sans `export`, selon la syntaxe `EnvironmentFile` de systemd, y compris pour les caractères spéciaux. Ne pas sourcer un fichier tiers, afficher l'environnement ou activer `set -x`. Préférer l'injection par un gestionnaire de secrets si disponible. Ne jamais joindre les valeurs aux journaux, captures ou tickets.

## 5. Compiler hors de Lovable pour Node

Sur une copie propre du dépôt, après configuration des valeurs publiques :

```sh
bun install --frozen-lockfile
bun run test
NITRO_PRESET=node-server bun run build
test -f .output/server/index.mjs
```

La configuration cible Lovable par défaut ; `NITRO_PRESET=node-server` sélectionne Node pour une compilation **extérieure** à Lovable. Ne pas réutiliser une sortie publiée par Lovable, ajouter un second plugin ou modifier les intégrations générées.

Livrer **tout** `.output` (serveur et ressources publiques) sous `/opt/sep-console/current`, sans secrets ni fichiers de développement. Scanner les dépendances et artefacts. Si l'entrée Node n'existe pas, arrêter la procédure : la sortie n'est pas celle attendue. Ne pas utiliser `bun run dev` ou `vite preview` en production.

## 6. Démarrage restreint avec systemd

Créer un utilisateur système `sep-console` sans connexion interactive. Il doit pouvoir lire l'artefact sans le modifier ; les dossiers restent sous contrôle administrateur. Adapter le chemin de Node à votre installation.

Exemple `/etc/systemd/system/sep-console.service` :

```ini
[Unit]
Description=Stormshield SEP Console
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
User=sep-console
Group=sep-console
WorkingDirectory=/opt/sep-console/current
EnvironmentFile=/etc/sep-console/runtime.env
ExecStart=/usr/bin/node /opt/sep-console/current/.output/server/index.mjs
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
RestrictSUIDSGID=true
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
```

```sh
sudo systemd-analyze verify /etc/systemd/system/sep-console.service
sudo systemctl daemon-reload
sudo systemctl enable --now sep-console
sudo systemctl status sep-console --no-pager
curl --fail --silent --output /dev/null http://127.0.0.1:3000/
```

Le dernier contrôle vérifie seulement la page publique, pas l'accès aux données. Restreindre l'accès aux journaux : certaines erreurs SEP peuvent inclure un extrait de réponse externe.

## 7. Reverse proxy et HTTPS

Exemple Nginx sur le même hôte. **Remplacer le domaine et les chemins de certificat**, qui sont fictifs :

```nginx
server {
    listen 80;
    server_name console.client.example;
    return 301 https://console.client.example$request_uri;
}
server {
    listen 443 ssl;
    server_name console.client.example;
    ssl_certificate /etc/ssl/sep-console/fullchain.pem;
    ssl_certificate_key /etc/ssl/sep-console/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 1m;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header X-Frame-Options DENY always;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header Authorization $http_authorization;
    }
}
```

Valider avec `nginx -t` avant rechargement. Conserver `Authorization`, utilisé par les actions authentifiées. Ajouter des limitations de débit sur la console et les API Auth et ajuster la limite de taille après validation des flux. Tester une CSP avec les domaines nécessaires, notamment `connect-src` pour le backend. Activer HSTS après validation du domaine et de HTTPS.

Ne jamais désactiver la vérification TLS : installer l'autorité interne dans le magasin de confiance du runtime si nécessaire. Ne pas exposer la console aux clients avant l'initialisation contrôlée de l'administrateur.

## 8. Authentification et premier administrateur

Dans le backend local, régler l'URL du site sur l'origine HTTPS de la console et autoriser les retours `/auth` et `/reset-password` de cette origine, sans joker global. Activer la confirmation par e-mail, interdire les comptes anonymes et tester SMTP.

**Avant l'ouverture publique**, créer un compte initial contrôlé via l'administration Auth du backend, sans métadonnées d'inscription partenaire. Sur une base neuve, le mécanisme actuel attribue l'administration plateforme au premier compte non partenaire si aucune adhésion plateforme n'existe. Vérifier son rôle dans `memberships` et son accès réel : ne pas laisser un tiers occuper ce rôle pendant l'installation. Une inscription publique partenaire n'amorce pas la plateforme ; après confirmation elle crée un partenaire isolé avec administration fixée par le trigger.

Activer et tester le MFA des administrateurs, son exigence et la procédure de récupération. Le formulaire d'inscription accepte actuellement six caractères minimum : configurer une politique forte dans le backend et vérifier le comportement du formulaire avant ouverture. Les rôles viennent seulement de `memberships`, jamais de métadonnées choisies par l'utilisateur.

Un rôle parent s'applique aux descendants : tester l'isolation entre **deux partenaires distincts**, pas seulement deux clients du même partenaire. Ne jamais désactiver les RLS pour résoudre une erreur d'accès.

**Google/SSO :** le bouton Google actuel utilise une intégration Lovable ; ce guide ne le transforme pas en fournisseur autonome. L'adapter et le tester avant de le proposer dans une installation indépendante. SAML/OIDC nécessite une configuration et une recette avec l'IdP du client. Valider d'abord e-mail/mot de passe.

## 9. SEP, collecte et SIEM : limites actuelles

Configurer les trois variables SEP puis tester une organisation en live avec une API de test autorisée. Les identifiants sont actuellement globaux au service, pas distincts par tenant. Garder les autres organisations en mock jusqu'à validation.

**Collecte à livrer avant activation :** le code configure `/api/public/logs/ingest/{orgId}` et la base contient un `ingest_token`, mais aucun fichier de route de collecte n'est présent dans l'état actuel du dépôt. Ne pas annoncer ce flux comme opérationnel. Livrer et tester ce point d'entrée avec vérification du jeton propre à l'organisation, limites de taille et de débit, écriture des événements et transfert au SIEM. Ne jamais ouvrir un collecteur sans authentification.

Le transfert SIEM actuel envoie un corps HTTPS mais aucun jeton d'authentification Splunk HEC/Sentinel. Prévoir une passerelle authentifiée ou une adaptation validée ; CEF est un format, pas un transport syslog. Tester un événement réel jusqu'au SIEM et les pannes ; ne pas supposer une file de reprise persistante. Protéger jetons et événements et définir leur rétention.

## 10. Recette avant production

- HTTPS valide, accès direct au port Node interdit.
- Confirmation, invitation, récupération et déconnexion testées avec une vraie adresse de test.
- Administrateur initial attribué sans possibilité d'amorçage plateforme par inscription partenaire.
- Deux partenaires isolés en lecture et écriture, permissions et MFA testés avec un compte moins privilégié.
- Aucun secret privilégié dans le navigateur, les ressources publiques, les journaux ou le dépôt.
- API SEP live validée sur tenant de test ; événement réel visible dans la console puis le SIEM uniquement après livraison de la collecte.
- Sauvegarde et restauration des données et paramètres Auth testées séparément, secrets restaurés depuis un coffre.

Un démarrage réussi ne remplace pas cette recette. Cette intervention documente le déploiement ; elle ne certifie pas une installation réelle.

## 11. Exploitation et diagnostic

Livrer des artefacts versionnés immuables. Sauvegarder avant migration et préparer le retour arrière : revenir à l'ancien code n'annule pas la migration. Redémarrer après modification d'un secret serveur ; recompiler après modification d'une variable `VITE_`. Révoquer les anciennes clés après validation du remplacement.

| Symptôme                                            | Contrôle                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `.env` absent dans Git                              | Normal : renseigner les modèles localement, ne pas publier le vrai fichier.                                  |
| Entrée Node absente                                 | Compiler hors Lovable avec le preset Node, pas une sortie Cloudflare.                                        |
| Page publique OK mais actions refusées              | Variables serveur, cohérence URL/clé, transmission de `Authorization`, session et rôles. Conserver les RLS.  |
| E-mail absent ou retour erroné                      | SMTP, URL du site et liste exacte des URL de retour du backend local.                                        |
| `migrate` en échec / `app` ne démarre pas (Compose) | `docker compose logs migrate auth db` ; vérifier `pg_cron` et que `.env` provient bien de `generate-env.sh`. |
| Échec SEP live                                      | Trois variables, droits, réseau et certificat ; ne pas afficher clé ou réponse complète.                     |
| Collecte 404                                        | Point d'entrée manquant : livraison et recette nécessaires, pas un contournement au proxy.                   |

Surveiller disponibilité Auth/API, erreurs, espace disque et certificats. Définir une rétention, des sauvegardes chiffrées et des exercices de restauration. Maintenir runtimes et dépendances.
