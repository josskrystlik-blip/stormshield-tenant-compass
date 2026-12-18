# Pile Docker Compose tout-en-un

PostgreSQL + Auth (GoTrue) + API REST (PostgREST) + migrations + console + passerelle nginx.
Une seule origine publique : la console, `/auth/v1` et `/rest/v1`.

```sh
cd deploy/compose
./generate-env.sh https://console.exemple.fr   # une fois ; défaut http://localhost:8080
docker compose up -d --build
```

- `generate-env.sh` crée `.env` (ignoré par Git) : mot de passe base, secret JWT, clés `anon` et `service_role` signées.
- `migrate` applique `drizzle/migrations/*.sql` une seule fois chacune (table `public.app_schema_migrations`) après la création de `auth.users` par Auth. Relancer la pile ne rejoue rien.
- `PUBLIC_URL` et `ANON_KEY` sont incorporés au build : `docker compose up -d --build` après modification.
- L'image `app` est construite localement, jamais tirée d'un registre : l'URL publique et la clé `anon` (propres à chaque installation) sont figées dans le bundle. Pour une version précise : `git checkout vX.Y.Z` puis `docker compose up -d --build`.
- `MAILER_AUTOCONFIRM=true` par défaut (local, sans e-mail). En production : `false` + variables `SMTP_*`.
- Les données de démo de `0000_migration.sql` sont insérées : à nettoyer avant ouverture aux clients (voir `docs/deploiement-on-prem.md`).
- Placer un reverse proxy HTTPS devant le port `HTTP_PORT`. Sauvegarder le volume `db-data`.

**Non testé en conditions réelles** : le démon Docker n'était pas disponible lors de l'écriture ; seule `docker compose config` a été validée.
