# CI/CD

```text
PR          -> ci.yml      : lint, typecheck, tests + couverture, build de vérification, sécurité (parallèle)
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

Fusionner, attendre le succès de `cd`, puis `git tag vX.Y.Z <commit> && git push --tags`.
Taguer un commit qui n'est pas passé par `cd` échoue volontairement.

## Prévu

Tests d'intégration PostgreSQL réels : job nocturne/manuel à ajouter quand l'environnement isolé existera.
