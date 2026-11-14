# CI/CD

```text
PR          -> ci.yml      : lint, typecheck, tests + couverture, build de vérification (parallèle)
merge main  -> cd.yml      : tests, build Node, archive + sha256 (artefact 30 j), image ghcr :sha-<commit> et :main
tag v*      -> release.yml : reprend l'archive et l'image du commit (aucun rebuild), tags :vX.Y.Z/:latest, release GitHub
```

## Maîtrise des coûts

- La CI ne tourne que sur les PR (pas sur chaque push de branche) ; un nouveau commit annule l'exécution précédente.
- PR uniquement documentaire : jobs ignorés, statut `ci` vert.
- Cache des dépendances bun et des couches Docker.
- Docker, archive et release uniquement après fusion.

## Couverture

Seuils dans `vitest.config.ts` (sur `src/lib`), à relever quand la couverture progresse, jamais à baisser. Résumé visible dans chaque exécution.

## À configurer dans GitHub

- Protection de `main` : statut obligatoire `ci`, PR obligatoire, pas de push direct.
- Variables de dépôt `VITE_SUPABASE_*` (valeurs publiques) pour cd.yml.

## Publier une version

Fusionner, attendre le succès de `cd`, puis `git tag vX.Y.Z <commit> && git push --tags`.
Taguer un commit qui n'est pas passé par `cd` échoue volontairement.

## Prévu

Tests d'intégration PostgreSQL réels : job nocturne/manuel à ajouter quand l'environnement isolé existera.
