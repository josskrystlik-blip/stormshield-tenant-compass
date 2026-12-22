<div align="center">

# 🛡️ SEP Console

**Administrez vos tenants SEP depuis une seule console : hiérarchie multi-organisations, droits hérités, SSO, consommation et déploiement chez vous en une commande.**

[![CI](https://github.com/josskrystlik-blip/stormshield-tenant-compass/actions/workflows/ci.yml/badge.svg)](https://github.com/josskrystlik-blip/stormshield-tenant-compass/actions/workflows/ci.yml)
[![Compose smoke](https://github.com/josskrystlik-blip/stormshield-tenant-compass/actions/workflows/compose-smoke.yml/badge.svg)](https://github.com/josskrystlik-blip/stormshield-tenant-compass/actions/workflows/compose-smoke.yml)
[![Dernière version](https://img.shields.io/github/v/release/josskrystlik-blip/stormshield-tenant-compass?label=version)](https://github.com/josskrystlik-blip/stormshield-tenant-compass/releases)
![TanStack Start](https://img.shields.io/badge/TanStack%20Start-React%2019-0b5cad)
![Français / English](https://img.shields.io/badge/UI-FR%20%C2%B7%20EN-f47b20)

[Installer](#-installer-en-une-commande) · [Fonctions](#-fonctions) · [Documentation](#-documentation) · [Développer](#-développer)

<img src="docs/screenshots/tableau-de-bord.jpg" alt="Tableau de bord de SEP Console : indicateurs, opérations sur 30 jours et liste des organisations" width="900">

<sub>Captures réalisées sur une instance de démonstration avec des données fictives.</sub>

</div>

---

## ✨ Fonctions

|                                   |                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 🏢 **Hiérarchie d'organisations** | Plateforme → partenaires → clients. Un rôle donné sur une organisation s'applique à toutes celles qui en dépendent. |
| 🔐 **Connexion d'entreprise**     | E-mail, Microsoft Entra ID et Okta (OIDC) liés à un domaine de messagerie, MFA imposable par organisation.          |
| 🗝️ **Clés et configuration**      | Clés par module (KAS, DKE, crypto), versions, rotation automatique, configuration par tenant.                       |
| 📈 **Consommation**               | Compteurs horaires, succès et échecs, par opération et par module, avec export.                                     |
| 📡 **SIEM et audit**              | Destinations SIEM configurables et journal d'audit des actions.                                                     |
| 🧪 **Mode simulé ou réel**        | Chaque organisation fonctionne avec des données locales (essais, démos) ou appelle l'API SEP configurée.            |
| 🌍 **Français et anglais**        | Interface bilingue.                                                                                                 |
| 🏠 **Chez vous**                  | Pile Docker Compose tout-en-un ou installation manuelle sur votre infrastructure.                                   |

## 🖼️ Aperçu

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/connexion.jpg" alt="Page de connexion avec e-mail, Google, Microsoft et Okta"><br><sub><b>Connexion</b> : e-mail ou SSO d'entreprise.</sub></td>
    <td width="50%"><img src="docs/screenshots/cles.jpg" alt="Onglet Clés d'un tenant : liste des clés, versions et rotation"><br><sub><b>Clés</b> : versions, rotation, activation.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/consommation.jpg" alt="Onglet Consommation : activité par heure, par opération et par module"><br><sub><b>Consommation</b> : activité par heure, opération et module.</sub></td>
    <td width="50%"><img src="docs/screenshots/securite.jpg" alt="Onglet Sécurité : MFA obligatoire et mode API simulé ou réel"><br><sub><b>Sécurité</b> : MFA et mode API de l'organisation.</sub></td>
  </tr>
</table>

## 🚀 Installer en une commande

Prérequis : Docker avec le plugin Compose.

```sh
git clone https://github.com/josskrystlik-blip/stormshield-tenant-compass.git
cd stormshield-tenant-compass/deploy/compose
./generate-env.sh https://console.example.com   # une fois : secrets et clés signées
docker compose up -d --build
```

La pile démarre PostgreSQL, l'authentification, l'API REST, les migrations, la console et une passerelle HTTP, le tout sur **une seule origine**. Placez ensuite un reverse proxy HTTPS devant le port 8080 et créez le premier administrateur.

> **À savoir.** L'image de la console est toujours construite sur votre serveur : l'adresse publique et la clé d'accès de votre installation sont intégrées à la compilation. Pour une version précise, `git checkout vX.Y.Z` avant `docker compose up -d --build`.
>
> La recette sur une infrastructure cliente reste à effectuer avant la production. Un test de fumée automatique (construction, migrations, passerelle, inscription) valide la pile à chaque changement.

Le guide complet couvre HTTPS, le premier administrateur, SEP, la recette et l'exploitation : **[docs/deploiement-on-prem.md](docs/deploiement-on-prem.md)**. L'installation manuelle (backend fourni par le client) y est aussi décrite.

## 📚 Documentation

| Document                                           | Contenu                                                                                |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [Déploiement on-prem](docs/deploiement-on-prem.md) | Compose tout-en-un, installation manuelle, HTTPS, premier administrateur, exploitation |
| [Pile Compose](deploy/compose/README.md)           | Services, variables, sauvegarde                                                        |
| [Statistiques KmaaS](docs/statistiques-kmaas.md)   | Export des logs SEP et compteurs de consommation                                       |
| [CI/CD et versions](docs/ci-cd.md)                 | Pipelines, release automatique, test de fumée                                          |
| [Tests métier](docs/tests-metier.md)               | Couverture et vérifications d'intégration restantes                                    |

`.env.example` donne les valeurs publiques de compilation et `deploy/runtime.env.example` le modèle serveur, à renseigner hors du dépôt. Aucun secret réel n'est fourni.

## 🧑‍💻 Développer

```sh
bun install
bun run dev          # http://localhost:3000
```

| Commande            | Rôle                |
| ------------------- | ------------------- |
| `bun run test`      | tests (Vitest)      |
| `bun run lint`      | ESLint              |
| `bun run typecheck` | TypeScript          |
| `bun run build`     | build de production |

Sans configuration Supabase, la console démarre avec un client simulé : la connexion n'est alors pas disponible. Pour un environnement complet, utilisez la [pile Compose](#-installer-en-une-commande).

Les versions sont publiées automatiquement après chaque `cd` réussi sur `main`, à partir des commits conventionnels (`feat:`, `fix:`, `type!:`). Voir [docs/ci-cd.md](docs/ci-cd.md).

## 🧱 Technologies

TanStack Start · React 19 · TypeScript · Tailwind CSS · Supabase (Postgres, Auth, REST) · Docker Compose.

## 💜 Construit avec Lovable

Ce projet est connecté à [Lovable](https://lovable.dev) : les changements faits dans l'éditeur sont commités dans ce dépôt, et ceux poussés ici reviennent dans l'éditeur. Le schéma de base et certains fichiers générés se modifient depuis Lovable ; voir [AGENTS.md](AGENTS.md).
