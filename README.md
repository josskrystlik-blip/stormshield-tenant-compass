<div align="center">

# 🛡️ SEP Console

**Administrez vos tenants Stormshield SEP depuis une seule console : hiérarchie multi-organisations, droits hérités, KMaaS OpenAPI v4.6, quotas, carte des origines et assistants de pilotage.**

[![CI](https://github.com/josskrystlik-blip/stormshield-tenant-compass/actions/workflows/ci.yml/badge.svg)](https://github.com/josskrystlik-blip/stormshield-tenant-compass/actions/workflows/ci.yml)
[![Compose smoke](https://github.com/josskrystlik-blip/stormshield-tenant-compass/actions/workflows/compose-smoke.yml/badge.svg)](https://github.com/josskrystlik-blip/stormshield-tenant-compass/actions/workflows/compose-smoke.yml)
[![Dernière version](https://img.shields.io/github/v/release/josskrystlik-blip/stormshield-tenant-compass?label=version)](https://github.com/josskrystlik-blip/stormshield-tenant-compass/releases)
![TanStack Start](https://img.shields.io/badge/TanStack%20Start-React%2019-0b5cad)
![Français / English](https://img.shields.io/badge/UI-FR%20%C2%B7%20EN-f47b20)

[Fonctions](#-fonctions) · [Documentation](#-documentation) · [Installer](#-déploiement-on-prem) · [Développer](#-développer)

<img src="docs/screenshots/tableau-de-bord.jpg" alt="Tableau de bord de SEP Console : indicateurs, opérations sur 30 jours et liste des organisations" width="900">

<sub>Captures issues d'une instance de démonstration antérieure avec des données fictives (à rafraîchir pour refléter la carte des origines, les quotas et les nouveaux assistants).</sub>

</div>

---

## ✨ Fonctions

|                                       |                                                                                                                                                                                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🏢 **Hiérarchie d'organisations**     | Plateforme → partenaires → clients (production ou tenants de test avec expiration). Un rôle donné sur un parent s'applique à tous ses descendants. Édition des rôles membres, retrait et révocation d'invitations.                        |
| 🔐 **Connexion & SSO**                | Connexion **Google** (Firebase Auth) avec création autonome d'espace partenaire isolé si non invité, et **mode démo interactif** en mémoire accessible sans compte depuis `/auth`. Configuration SSO Entra ID / Okta et correspondances groupe → rôle par organisation. |
| 🧭 **Assistants guidés (wizards)**    | **Prise en main** en 3 étapes (auto-lancé tant que non terminé, relançable depuis le tableau de bord et les paramètres) et **Briefing de connexion** détectant les impacts clients/partenaires (expirations, quotas, clés, SIEM, silence de logs, config KMaaS) avec actions directes et report 24 h sauvegardé par utilisateur côté serveur. |
| 🗝️ **Clés & KMaaS OpenAPI v4.6**      | Modules `kas`, `dke`, `crypto` et `kacls`, synchronisation KMaaS, rotation automatique, endpoints `/health`, `/status`, `/certs` et clé publique `/dke`. Fiche **Tenant KMaaS Stormshield** en lecture seule par client et contrôle serveur (sans exposer les secrets) des variables `SEP_API_*` dans Paramètres pour les admins plateforme. |
| 📈 **Consommation, quotas & rapports** | Compteurs horaires dédupliqués sur 48 h par empreinte SHA-256, alertes de quota mensuel indicatives (**80 %** / **100 %**) et **rapport mensuel UTC** exportable en CSV ou imprimable en PDF.                                          |
| 🌍 **Carte des origines**             | Carte mondiale animée des origines de connexion par pays (globale et filtrable par client, onglet **Carte**), calculée en mémoire sans jamais stocker d'adresses IP brutes.                                                              |
| 📡 **SIEM & audit**                   | Destinations SIEM activables, modifiables et testables (validation SSRF HTTPS stricte), journal d'audit filtrable, export CSV et bouton **Envoyer au SIEM**.                                                                             |
| 🧪 **Mode simulé ou réel par client** | Bascule `mock` ↔ `live` par organisation client depuis l'onglet **Sécurité** pour tester sans risque ou interroger l'API Stormshield configurée côté serveur.                                                                             |
| 🌐 **Français et anglais**            | Interface entièrement bilingue (`FR` / `EN`).                                                                                                                                                                                            |
| 🏠 **SaaS ou sur site**               | Backend PostgreSQL (Cloud SQL + Drizzle ORM) ou pile Docker Compose pour déploiement auto-hébergé.                                                                                                                                       |

## 🖼️ Aperçu

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/connexion.jpg" alt="Page de connexion de démonstration"><br><sub><b>Connexion</b> : aperçu historique (la page actuelle propose Google et le mode démo interactif ; le SSO est configuré par organisation).</sub></td>
    <td width="50%"><img src="docs/screenshots/cles.jpg" alt="Onglet Clés d'un tenant : liste des clés, versions et rotation"><br><sub><b>Clés</b> : versions, rotation, synchronisation KMaaS et clé publique DKE.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/consommation.jpg" alt="Onglet Consommation : activité par heure, par opération et par module"><br><sub><b>Consommation</b> : activité par heure, opération et module.</sub></td>
    <td width="50%"><img src="docs/screenshots/securite.jpg" alt="Onglet Sécurité : MFA obligatoire et mode API simulé ou réel"><br><sub><b>Sécurité</b> : MFA, quota mensuel et mode API simulé ou réel.</sub></td>
  </tr>
</table>

## 🚀 Déploiement on-prem

Prérequis : Docker avec le plugin Compose.

```sh
git clone https://github.com/josskrystlik-blip/stormshield-tenant-compass.git
cd stormshield-tenant-compass/deploy/compose
./generate-env.sh https://console.example.com   # une fois : secrets et clés signées
docker compose up -d --build
```

La pile `deploy/compose/` démarre PostgreSQL, l'authentification (GoTrue), l'API REST (PostgREST), les migrations, la console et une passerelle nginx sur **une seule origine**. Placez ensuite un reverse proxy HTTPS devant le port 8080 et créez le premier administrateur.

> **À savoir.** L'application hébergée actuelle s'appuie sur **Cloud SQL PostgreSQL (Drizzle ORM)** et **Firebase Auth**, tandis que `deploy/compose/` conserve la pile auto-hébergée historique. Vérifiez les variables d'environnement requises avant la mise en production.
>
> La recette sur une infrastructure cliente reste à effectuer avant la production. Un test de fumée automatique (construction, migrations, passerelle, inscription) valide la pile Compose à chaque changement.

Le guide complet couvre HTTPS, le premier administrateur, SEP, la recette et l'exploitation : **[docs/deploiement-on-prem.md](docs/deploiement-on-prem.md)**.

## 📚 Documentation

| Document                                           | Contenu                                                                                |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [Déploiement on-prem](docs/deploiement-on-prem.md) | Compose tout-en-un, installation manuelle, HTTPS, premier administrateur, exploitation |
| [Pile Compose](deploy/compose/README.md)           | Services, variables, sauvegarde                                                        |
| [Statistiques KmaaS](docs/statistiques-kmaas.md)   | Export des logs SEP et compteurs de consommation                                       |
| [CI/CD et versions](docs/ci-cd.md)                 | Pipelines, release automatique, test de fumée, GitHub Pages (`pages.yml`)              |
| [Tests métier](docs/tests-metier.md)               | Couverture et vérifications d'intégration restantes                                    |

### Variables serveur KMaaS (optionnelles pour le mode réel)

Les identifiants Stormshield KMaaS restent strictement côté serveur et ne sont jamais transmis au navigateur :

- `SEP_API_URL` : URL de base KMaaS (par ex. `https://cse.mysds.io`).
- `SEP_API_KEY_NAME` / `SEP_API_KEY_VALUE` : identifiants HTTP Basic.
- `SEP_KEY_VERSION_NO_PREFIX` : option (`true`/`1`) pour omettre `/api/v1` sur la route de création de version de clé si votre passerelle suit le chemin OpenAPI v4.6.0 non préfixé.

L'identifiant tenant (`sep_tenant_id`) et l'URL du tenant sont provisionnés par le backend Stormshield et affichés en lecture seule dans l'onglet **Configuration** de chaque client. Les administrateurs de la plateforme peuvent vérifier l'état de ces variables serveur dans **Paramètres → Backend Stormshield KMaaS**.

`.env.example` liste les variables de référence et `deploy/runtime.env.example` le modèle serveur, à renseigner hors du dépôt. Aucun secret réel n'est fourni.

## 🧑‍💻 Développer

```sh
npm install          # ou bun install
npm run dev          # http://localhost:3000
```

| Commande            | Rôle                |
| ------------------- | ------------------- |
| `npm run test`      | tests (Vitest)      |
| `npm run lint`      | ESLint              |
| `npm run typecheck` | TypeScript          |
| `npm run build`     | build de production |

Un **mode démo interactif** (données réalistes en mémoire : quotas dépassés/en alerte, tenant de test proche d'expiration, rotation de clé échue, destination SIEM en erreur et flux géolocalisés) est accessible directement depuis la page `/auth` sans base de données ni compte externe.

Les versions sont publiées automatiquement après chaque `cd` réussi sur `main`, à partir des commits conventionnels (`feat:`, `fix:`, `type!:`). Voir [docs/ci-cd.md](docs/ci-cd.md).

## 🧱 Technologies

TanStack Start · React 19 · TypeScript · Tailwind CSS v4 · PostgreSQL (Cloud SQL & Drizzle ORM) · Firebase Auth · Recharts · d3-geo · geoip-country · Vitest · Docker Compose.

## 💜 Construit avec Lovable

Ce projet est connecté à [Lovable](https://lovable.dev) : les changements faits dans l'éditeur sont commités dans ce dépôt, et ceux poussés ici reviennent dans l'éditeur. Consultez [AGENTS.md](AGENTS.md) pour les conventions d'architecture et les fichiers gérés automatiquement.

