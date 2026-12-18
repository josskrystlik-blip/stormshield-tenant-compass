# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Déploiement on-prem

Consultez le [guide de déploiement on-prem sécurisé](docs/deploiement-on-prem.md) : pile Docker Compose tout-en-un ([`deploy/compose`](deploy/compose/README.md)) ou installation manuelle : backend local, variables, compilation Node, démarrage et contrôles avant production.

- `.env.example` : valeurs publiques de compilation.
- `deploy/runtime.env.example` : modèle serveur à renseigner hors du dépôt.
- Aucun secret réel n'est fourni ; le guide précise les intégrations restant à valider.

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS
