// Builds the public static site into site/dist: landing page + client-facing docs rendered from docs/*.md.
// Usage: node site/build.mjs   (needs `marked`, installed at build time: npm install --no-save --prefix site marked@15)
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "site", "dist");
const repo = process.env.GITHUB_REPOSITORY || "josskrystlik-blip/stormshield-tenant-compass";
const gh = `https://github.com/${repo}`;

// Only client-facing documents are published. ci-cd.md and tests-metier.md stay internal.
const docs = [
  { file: "deploiement-on-prem.md", slug: "deploiement-on-prem", title: "Déploiement on-prem" },
  { file: "statistiques-kmaas.md", slug: "statistiques-kmaas", title: "Statistiques KmaaS" },
];

const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const layout = (title, body, depth = 0) => {
  const up = "../".repeat(depth);
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — SEP Console</title>
<link rel="stylesheet" href="${up}style.css">
</head>
<body>
<header class="top"><a class="brand" href="${up}index.html">SEP Console</a>
<nav><a href="${up}index.html#fonctions">Fonctions</a>${docs
    .map((d) => `<a href="${up}docs/${d.slug}.html">${esc(d.title)}</a>`)
    .join("")}<a href="${up}index.html#versions">Versions</a></nav></header>
<main>
${body}
</main>
<footer>Site généré depuis le dépôt <a href="${gh}">${esc(repo)}</a>. Documentation sans valeur contractuelle ; elle décrit l'état du code au moment de la publication.</footer>
</body>
</html>
`;
};

// Rewrite relative links: published docs stay on the site, anything else points to the repository.
function fixLinks(html) {
  return html.replace(/href="([^"#:]+?)(#[^"]*)?"/g, (m, path, hash = "") => {
    const name = path.split("/").pop();
    const doc = docs.find((d) => d.file === name);
    if (doc) return `href="${doc.slug}.html${hash}"`;
    const clean = path.replace(/^(\.\.\/|\.\/)+/, "").replace(/^\//, "");
    const fromDocs = path.startsWith("../") ? clean : `docs/${clean}`;
    return `href="${gh}/blob/main/${fromDocs}${hash}"`;
  });
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "docs"), { recursive: true });
cpSync(join(root, "site", "static"), out, { recursive: true });

for (const d of docs) {
  const md = readFileSync(join(root, "docs", d.file), "utf8");
  const html = fixLinks(marked.parse(md));
  writeFileSync(
    join(out, "docs", `${d.slug}.html`),
    layout(d.title, `<article class="doc">${html}</article>`, 1),
  );
}

// Versions: optional releases.json produced by the workflow (gh api .../releases).
let versions = "<p>La liste des versions sera disponible après la première publication.</p>";
const rel = join(root, "site", "releases.json");
if (existsSync(rel)) {
  const list = JSON.parse(readFileSync(rel, "utf8"))
    .filter((r) => !r.draft && !r.prerelease)
    .slice(0, 10);
  if (list.length) {
    versions = `<ul class="versions">${list
      .map(
        (r) =>
          `<li><a href="${esc(r.html_url)}"><strong>${esc(r.tag_name)}</strong></a> <span>${esc(
            String(r.published_at || "").slice(0, 10),
          )}</span></li>`,
      )
      .join("")}</ul>`;
  }
}

const index = readFileSync(join(root, "site", "index.template.html"), "utf8")
  .replaceAll("{{GH}}", gh)
  .replace("{{VERSIONS}}", versions);
writeFileSync(join(out, "index.html"), layout("Console de gestion des tenants SEP", index));
console.log(`site built: ${out}`);
