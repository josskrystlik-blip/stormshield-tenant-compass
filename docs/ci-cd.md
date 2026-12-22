# CI/CD

```text
PR          -> ci.yml      : lint, typecheck, tests + couverture, build de vérification, sécurité (parallèle)
merge main  -> cd.yml      : tests, build Node, archive + sha256 (artefact 30 j), image ghcr :sha-<commit> et :main
cd réussi   -> auto-release.yml : calcule le tag vX.Y.Z (commits conventionnels), le pousse, lance release.yml
PR (deploy/compose, drizzle, deps) + lundi -> compose-smoke.yml : monte la pile Compose, migrations, sonde passerelle/Auth/REST, inscription
push main (site/, docs publiées) + release -> pages.yml : site public GitHub Pages
tag v*      -> release.yml : reprend l'archive et l'image du commit (aucun rebuild), tags :vX.Y.Z/:latest, release GitHub
```

## Maîtrise des coûts

- La CI ne tourne que sur les PR (pas sur chaque push de branche) ; un nouveau commit annule l'exécution précédente.
- PR uniquement documentaire : jobs ignorés, statut `ci` vert.
- Cache des dépendances bun et des couches Docker.
- Docker, archive et release uniquement après fusion.

## Test de fumée de la pile Compose

`compose-smoke.yml` construit `deploy/compose` sur un runner, applique les migrations sur une base vierge, vérifie le registre `app_schema_migrations`, sonde la passerelle, Auth et REST, puis crée un compte via `/auth/v1/signup`. Il est volontairement hors de `ci.yml` (pas de Docker sur le pipeline de PR) : il ne tourne que si `deploy/compose/**`, `drizzle/migrations/**`, `package.json` ou `bun.lock` changent, chaque lundi (dérive des images amont) et à la demande. Ce n'est pas un statut requis. En cas d'échec, les logs des services sont affichés dans le job. Il ne remplace pas un essai réel avec SMTP et HTTPS.

## Site public (GitHub Pages)

`pages.yml` publie un site statique pour les clients : page de présentation (`site/`), `docs/deploiement-on-prem.md`, `docs/statistiques-kmaas.md` et la liste des dernières versions (API des releases). Seuls ces deux documents sont publiés ; `ci-cd.md` et `tests-metier.md` restent internes. Le site est reconstruit à chaque merge touchant `site/**` ou ces documents, et après chaque release. **Réglage unique, côté administrateur du dépôt :** Settings, Pages, Source « GitHub Actions ». Test local : `npm install --no-save --prefix site marked@15 && node site/build.mjs`, sortie dans `site/dist/`. Relire les documents publiés avant de les modifier : ils deviennent publics.

## Couverture

Seuils dans `vitest.config.ts` (sur `src/lib`), à relever quand la couverture progresse, jamais à baisser. Résumé visible dans chaque exécution.

## Sécurité des PR et des dépendances

- `security.yml` est appelé par la CI ; son échec bloque le statut obligatoire `ci`.
- `bun audit` analyse le verrouillage `bun.lock`, dépendances directes, transitives et de développement incluses, sans installation ni exécution de scripts de packages. Les avis CVE/GHSA **high/critical** bloquent ; les autres restent dans le rapport JSON. Une panne du service d'audit fait échouer le contrôle bloquant.
- Semgrep 1.145.0 analyse le code JS/TS et les secrets avec les collections publiques `p/javascript`, `p/typescript`, `p/secrets`. Les résultats de sévérité **ERROR** bloquent. Les collections suivent leurs mises à jour publiques ; l'outil est fixé. Aucune clé privée n'est nécessaire et les métriques sont désactivées.
- Rapports JSON conservés 14 jours dans les artefacts GitHub. Aucun résultat n'est masqué par une liste d'exceptions CVE.
- Recontrôle chaque lundi à 05:25 UTC sur la branche par défaut et lancement manuel possible, sans build ni package : de nouvelles CVE peuvent apparaître sans modification de code.
- Dependabot conserve ses propositions hebdomadaires pour les packages et les actions GitHub.
- Ce sont des contrôles de dépendances et une analyse statique, pas un pentest ni une preuve d'isolation PostgreSQL. Les tests d'autorisation existants continuent ; les attaques réelles/DAST nécessitent un environnement isolé et ne ciblent pas la production.
- Les dépendances déjà vulnérables feront échouer la nouvelle CI : leurs mises à jour doivent passer par une PR séparée et les tests de non-régression, jamais par une désactivation du contrôle.

## À configurer dans GitHub

- Protection de `main` : statut obligatoire `ci`, PR obligatoire, pas de push direct.
- Variables de dépôt `VITE_SUPABASE_*` (valeurs publiques) pour cd.yml.

## Publier une version

**Automatique :** après chaque `cd` réussi sur `main`, `auto-release.yml` calcule la version suivante depuis le dernier tag `vX.Y.Z` en lisant les messages de commit (y compris le titre de PR repris dans le commit de fusion) : `type!:` ou `BREAKING CHANGE` → majeur (en 0.x : mineur, la 1.0.0 reste un tag manuel volontaire), `feat:` → mineur, `fix:` → correctif. Seuls ces commits comptent : sans au moins un `feat:`, `fix:` ou changement cassant depuis le dernier tag (commits Lovable non typés, `chore`, `docs`, `ci`), aucune release n'est créée. Il pousse le tag puis lance `release.yml` dessus (un tag poussé avec `GITHUB_TOKEN` ne déclenche pas `release.yml` seul). Les fusions purement documentaires ne lancent pas `cd`, donc pas de release. Aucun tag n'est créé si le commit est déjà tagué ou si rien n'a changé depuis le dernier tag.

Prérequis : aucune règle de protection de tags bloquant `v*` pour `github-actions[bot]`, et `Settings > Actions > Workflow permissions` autorisant l'écriture.

**Manuel (toujours possible) :** `git tag vX.Y.Z <commit> && git push --tags`, une fois `cd` réussi. Taguer un commit qui n'est pas passé par `cd` échoue volontairement. Un tag manuel déjà présent sur le commit empêche la release automatique.

## Prévu

Tests d'intégration PostgreSQL réels : job nocturne/manuel à ajouter quand l'environnement isolé existera.
