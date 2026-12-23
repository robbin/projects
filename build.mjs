#!/usr/bin/env node
// Build script: refresh star / language data from the public GitHub API,
// then render projects.json into static English (default) and Chinese pages.
//
// Usage:
//   node build.mjs            # fetch GitHub metadata, then write index.html & zh-CN/index.html
//   node build.mjs --offline  # skip the network, render from projects.json
//
// Zero dependencies. Anonymous GitHub API access (60 requests/hour per IP).

import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const DATA_FILE = join(ROOT, "projects.json");
const API = "https://api.github.com/repos/";
const LOCALES = ["en", "zh"];

const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;
const isHttpsUrl = (v) => {
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
};

function checkLocalizedText(value, fieldPath, errors) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    errors.push(`${fieldPath} must be an object with en and zh strings`);
    return;
  }
  for (const lang of LOCALES) {
    if (!nonEmpty(value[lang])) {
      errors.push(`${fieldPath}.${lang} must be a non-empty string`);
    }
  }
}

function checkLocalizedList(value, fieldPath, errors) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    errors.push(`${fieldPath} must be an object with en and zh string arrays`);
    return;
  }
  for (const lang of LOCALES) {
    if (!Array.isArray(value[lang]) || value[lang].length === 0 || !value[lang].every(nonEmpty)) {
      errors.push(`${fieldPath}.${lang} must be a non-empty string array`);
    }
  }
}

function checkHref(value, fieldPath, errors) {
  if (typeof value === "string") {
    if (!isHttpsUrl(value)) errors.push(`${fieldPath} must be a valid https URL`);
    return;
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const lang of LOCALES) {
      if (!isHttpsUrl(value[lang])) {
        errors.push(`${fieldPath}.${lang} must be a valid https URL`);
      }
    }
    return;
  }
  errors.push(`${fieldPath} must be an https URL or an { en, zh } object of https URLs`);
}

// ---------------------------------------------------------------------------
// 0. Schema validation
// ---------------------------------------------------------------------------

export function validateData(doc) {
  const errors = [];
  if (!doc || typeof doc !== "object") throw new Error("projects.json must be an object");
  if (!nonEmpty(doc.site?.domain)) errors.push("site.domain must be a non-empty string");
  for (const field of ["title", "identity", "description"]) {
    checkLocalizedText(doc.site?.[field], `site.${field}`, errors);
  }
  if (!Array.isArray(doc.site?.nav) || doc.site.nav.length === 0) {
    errors.push("site.nav must be a non-empty array");
  } else {
    doc.site.nav.forEach((item, index) => {
      checkLocalizedText(item?.label, `site.nav[${index}].label`, errors);
      checkHref(item?.href, `site.nav[${index}].href`, errors);
    });
  }
  if (doc.site?.moreProjects !== undefined) {
    if (!Array.isArray(doc.site.moreProjects)) {
      errors.push("site.moreProjects must be an array");
    } else {
      doc.site.moreProjects.forEach((item, index) => {
        checkLocalizedText(item?.label, `site.moreProjects[${index}].label`, errors);
        checkHref(item?.href, `site.moreProjects[${index}].href`, errors);
      });
    }
  }
  if (!Array.isArray(doc.site?.social) || doc.site.social.length === 0) {
    errors.push("site.social must be a non-empty array");
  } else {
    doc.site.social.forEach((item, index) => {
      if (!nonEmpty(item?.name)) errors.push(`site.social[${index}].name is required`);
      if (!nonEmpty(item?.icon)) errors.push(`site.social[${index}].icon is required`);
      if (!isHttpsUrl(item?.href)) errors.push(`site.social[${index}].href must be a valid https URL`);
    });
  }
  if (!Array.isArray(doc.sections) || doc.sections.length === 0) {
    errors.push("sections must be a non-empty array");
  }
  const seenSectionIds = new Set();
  const seenProjectIds = new Set();
  const seenAnchors = new Set();
  for (const section of doc.sections ?? []) {
    if (!nonEmpty(section?.id)) errors.push("section.id is required");
    else if (seenSectionIds.has(section.id)) errors.push(`duplicate section.id: ${section.id}`);
    else seenSectionIds.add(section.id);
    checkLocalizedText(section?.title, `section ${section?.id ?? "?"}.title`, errors);
    if (section?.description !== undefined) {
      checkLocalizedText(section.description, `section ${section?.id ?? "?"}.description`, errors);
    }
    if (!Array.isArray(section?.projects) || section.projects.length === 0) {
      errors.push(`section ${section?.id ?? "?"}: projects must be a non-empty array`);
      continue;
    }
    for (const p of section.projects) {
      const label = p?.id ?? p?.name ?? "?";
      if (!nonEmpty(p?.id)) errors.push(`project ${label}: id is required`);
      else if (seenProjectIds.has(p.id)) errors.push(`duplicate project.id: ${p.id}`);
      else seenProjectIds.add(p.id);
      if (!nonEmpty(p?.name)) errors.push(`project ${label}: name is required`);
      else if (seenAnchors.has(p.name)) errors.push(`duplicate project anchor name: ${p.name}`);
      else seenAnchors.add(p.name);
      if (typeof p?.repo !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(p.repo)) {
        errors.push(`project ${label}: invalid repo '${p?.repo}'`);
      }
      if (typeof p?.featured !== "boolean") errors.push(`project ${label}: featured must be boolean`);
      checkLocalizedText(p?.tagline, `project ${label}.tagline`, errors);
      checkLocalizedList(p?.highlights, `project ${label}.highlights`, errors);
      if (!Array.isArray(p?.stack) || !p.stack.every(nonEmpty)) {
        errors.push(`project ${label}: stack must be a string array`);
      }
      (p?.links ?? []).forEach((link, index) => {
        checkLocalizedText(link?.label, `project ${label}.links[${index}].label`, errors);
        checkHref(link?.href, `project ${label}.links[${index}].href`, errors);
      });
      if (p?.stars !== undefined && (!Number.isInteger(p.stars) || p.stars < 0)) {
        errors.push(`project ${label}: stars must be a non-negative integer`);
      }
    }
  }
  if (errors.length > 0) {
    throw new Error(`Invalid projects.json:\n- ${errors.join("\n- ")}`);
  }
}

// ---------------------------------------------------------------------------
// 1. GitHub metadata
// ---------------------------------------------------------------------------

async function fetchMeta(repo) {
  const res = await fetch(API + repo, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "projects-site-build",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  return {
    stars: Number.isFinite(json.stargazers_count) ? json.stargazers_count : undefined,
    language: json.language ?? null,
  };
}

// ---------------------------------------------------------------------------
// 2. HTML rendering
// ---------------------------------------------------------------------------

const ARROW_UP_RIGHT =
  '<svg class="icon-arrow" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3.2 8.8 8.8 3.2M4.4 3.2h4.4v4.4"/></svg>';

const escapeHtml = (value = "") =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
  );

const LANGUAGE_COLORS = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  Python: "#3572a5",
  Shell: "#89e051",
  Bash: "#89e051",
  Ruby: "#701516",
  HTML: "#e34c26",
  CSS: "#563d7c",
  Go: "#00add8",
  Rust: "#dea584",
  Java: "#b07219",
  "C++": "#f34b7d",
  Swift: "#f05138",
};

const formatStars = (stars) => (stars >= 1000 ? `${(stars / 1000).toFixed(1)}k` : String(stars));

const ICONS = {
  x: '<path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>',
  youtube:
    '<path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>',
  github:
    '<path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/>',
};

const UI = {
  en: {
    htmlLang: "en",
    ogLocale: "en_US",
    ogLocaleAlt: "zh_CN",
    outRelPath: "index.html",
    canonicalPath: "/",
    assetPrefix: "",
    brandPrimary: "Robbin",
    brandSecondary: "范凯",
    brandHref: "./",
    navAriaLabel: "Primary navigation",
    socialAriaLabel: "Social links",
    langAriaLabel: "Language",
    enHref: "./",
    zhHref: "zh-CN/",
    heroKicker: "OPEN SOURCE · PROJECTS",
    heroTitle: 'Robbin <span class="hero-en">Fan</span>',
    statProjects: "Open Source",
    statStars: "GitHub Stars",
    statRecent: "Recent AI / Agent",
    featuredBadge: "Featured",
    anchorTitle: "Permalink to this project",
    anchorAriaLabel: (name) => `Link to ${name}`,
    stackAriaLabel: "Tech stack",
    primaryLanguageTitle: "Primary language",
    moreProjectsAriaLabel: "More projects",
    moreProjectsLabel: "More:",
    footerSourcePrefix: "Project metadata from ",
  },
  zh: {
    htmlLang: "zh-CN",
    ogLocale: "zh_CN",
    ogLocaleAlt: "en_US",
    outRelPath: "zh-CN/index.html",
    canonicalPath: "/zh-CN/",
    assetPrefix: "../",
    brandPrimary: "范凯",
    brandSecondary: "Robbin",
    brandHref: "./",
    navAriaLabel: "主站导航",
    socialAriaLabel: "社交账号",
    langAriaLabel: "切换语言",
    enHref: "../",
    zhHref: "./",
    heroKicker: "PROJECTS · 开源项目",
    heroTitle: '范凯 <span class="hero-en">Robbin</span>',
    statProjects: "开源项目",
    statStars: "GitHub Stars",
    statRecent: "近期 AI / Agent",
    featuredBadge: "精选",
    anchorTitle: "本项目链接",
    anchorAriaLabel: (name) => `复制 ${name} 的链接`,
    stackAriaLabel: "技术栈",
    primaryLanguageTitle: "主要语言",
    moreProjectsAriaLabel: "更多作品",
    moreProjectsLabel: "更多作品：",
    footerSourcePrefix: "项目数据来自 ",
  },
};

const pickText = (value, lang) => value[lang];
const pickHref = (value, lang) => (typeof value === "string" ? value : value[lang]);

function renderSocial({ name, href, icon }) {
  return `<a class="social-link" href="${escapeHtml(href)}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}" target="_blank" rel="noopener">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[icon] ?? ""}</svg>
        </a>`;
}

function renderCard(project, lang, ui) {
  const repoUrl = `https://github.com/${project.repo}`;
  const isFeatured = Boolean(project.featured);

  const highlights = pickText(project.highlights, lang)
    .map((item) => `          <li>${escapeHtml(item)}</li>`)
    .join("\n");

  const stack = project.stack
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");

  const extraLinks = (project.links ?? [])
    .map(
      (link) =>
        `<a class="meta-link" href="${escapeHtml(pickHref(link.href, lang))}" target="_blank" rel="noopener">${escapeHtml(pickText(link.label, lang))}${ARROW_UP_RIGHT}</a>`,
    )
    .join("\n        ");

  const stats = [];
  if (Number.isFinite(project.stars)) {
    stats.push(`<span class="stat" title="GitHub stars">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m12 2.5 2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96z"/></svg>
          ${formatStars(project.stars)}
        </span>`);
  }
  if (project.language) {
    const color = LANGUAGE_COLORS[project.language] ?? "var(--lang-fallback)";
    stats.push(`<span class="stat" title="${escapeHtml(ui.primaryLanguageTitle)}">
          <span class="lang-dot" style="--lang-color:${color}"></span>${escapeHtml(project.language)}
        </span>`);
  }

  return `      <article class="card${isFeatured ? " card-featured" : ""}" id="${escapeHtml(project.name)}">
        <header class="card-head">
          <h3><a href="${repoUrl}" target="_blank" rel="noopener">${escapeHtml(project.name)}</a></h3>
          <a class="anchor" href="#${escapeHtml(project.name)}" aria-label="${escapeHtml(ui.anchorAriaLabel(project.name))}" title="${escapeHtml(ui.anchorTitle)}">#</a>
          ${isFeatured ? `<span class="badge">${escapeHtml(ui.featuredBadge)}</span>` : ""}
        </header>
        <p class="tagline">${escapeHtml(pickText(project.tagline, lang)).replace(/\n/g, "<br>")}</p>
        <ul class="highlights">
${highlights}
        </ul>
        <ul class="stack" aria-label="${escapeHtml(ui.stackAriaLabel)}">
          ${stack}
        </ul>
        <footer class="card-foot">
          <a class="meta-link" href="${repoUrl}" target="_blank" rel="noopener">GitHub${ARROW_UP_RIGHT}</a>
        ${extraLinks}
          <div class="stats">
          ${stats.join("\n          ")}
          </div>
        </footer>
      </article>`;
}

function renderSection(section, lang, ui) {
  const cards = section.projects.map((p) => renderCard(p, lang, ui)).join("\n");
  return `    <section class="section" id="${escapeHtml(section.id)}" aria-labelledby="${escapeHtml(section.id)}-title">
      <div class="section-head">
        <h2 id="${escapeHtml(section.id)}-title"><span class="section-count">${String(section.projects.length).padStart(2, "0")}</span>${escapeHtml(pickText(section.title, lang))}</h2>
        ${section.description ? `<p class="section-desc">${escapeHtml(pickText(section.description, lang))}</p>` : ""}
      </div>
      <div class="list">
${cards}
      </div>
    </section>`;
}

export function renderPage(doc, lang) {
  const ui = UI[lang];
  if (!ui) throw new Error(`Unsupported locale: ${lang}`);
  const { site } = doc;
  const baseUrl = `https://${site.domain}`;
  const title = pickText(site.title, lang);
  const description = pickText(site.description, lang);
  const identity = pickText(site.identity, lang);

  const nav = site.nav
    .map(
      (item) =>
        `<a href="${escapeHtml(pickHref(item.href, lang))}" target="_blank" rel="noopener">${escapeHtml(pickText(item.label, lang))}<span class="nav-arrow" aria-hidden="true">↗</span></a>`,
    )
    .join("\n        ");

  const moreProjects = (site.moreProjects ?? [])
    .map(
      (item) =>
        `<a href="${escapeHtml(pickHref(item.href, lang))}" target="_blank" rel="noopener">${escapeHtml(pickText(item.label, lang))}</a>`,
    )
    .join('\n      <span class="footer-sep" aria-hidden="true">·</span>\n      ');

  const social = site.social.map(renderSocial).join("\n        ");
  const sections = doc.sections.map((s) => renderSection(s, lang, ui)).join("\n\n");
  const allProjects = doc.sections.flatMap((s) => s.projects);
  const totalProjects = allProjects.length;
  const totalStars = allProjects.reduce((n, p) => n + (Number.isFinite(p.stars) ? p.stars : 0), 0);
  const recentCount = doc.sections.find((s) => s.id === "recent")?.projects.length ?? 0;

  const langSwitch =
    lang === "en"
      ? `<a class="lang-item is-active" href="${ui.enHref}" lang="en" aria-current="page">EN</a><a class="lang-item" href="${ui.zhHref}" lang="zh-CN" data-lang-switch>中文</a>`
      : `<a class="lang-item" href="${ui.enHref}" lang="en" data-lang-switch>EN</a><a class="lang-item is-active" href="${ui.zhHref}" lang="zh-CN" aria-current="page">中文</a>`;

  return `<!doctype html>
<html lang="${ui.htmlLang}">
<head>
  <meta charset="utf-8">
  <!-- Google tag (gtag.js) -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-L73LSS6JJ1"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-L73LSS6JJ1');
  </script>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="icon" href="${ui.assetPrefix}assets/favicon.png">
  <link rel="canonical" href="${baseUrl}${ui.canonicalPath}">
  <link rel="alternate" hreflang="en" href="${baseUrl}/">
  <link rel="alternate" hreflang="zh-CN" href="${baseUrl}/zh-CN/">
  <link rel="alternate" hreflang="x-default" href="${baseUrl}/">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="${ui.ogLocale}">
  <meta property="og:locale:alternate" content="${ui.ogLocaleAlt}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${baseUrl}${ui.canonicalPath}">
  <meta name="twitter:card" content="summary">
  <link rel="stylesheet" href="${ui.assetPrefix}assets/style.css">
</head>
<body>
  <header class="site-header">
    <div class="header-bar">
      <a class="brand" href="${ui.brandHref}"><span class="brand-mark" aria-hidden="true">范</span>${escapeHtml(ui.brandPrimary)}<span class="brand-sep">/</span><span class="brand-en">${escapeHtml(ui.brandSecondary)}</span></a>
      <nav class="site-nav" aria-label="${escapeHtml(ui.navAriaLabel)}">
        ${nav}
      </nav>
      <div class="header-tools">
        <nav class="lang-switch" aria-label="${escapeHtml(ui.langAriaLabel)}">
          ${langSwitch}
        </nav>
        <div class="social" aria-label="${escapeHtml(ui.socialAriaLabel)}">
          ${social}
        </div>
      </div>
    </div>
  </header>

  <section class="hero">
    <p class="hero-kicker">${escapeHtml(ui.heroKicker)}</p>
    <h1 class="hero-title">${ui.heroTitle}</h1>
    <p class="identity">${escapeHtml(identity)}</p>
    <dl class="hero-stats">
      <div><dt>${escapeHtml(ui.statProjects)}</dt><dd>${totalProjects}</dd></div>
      <div><dt>${escapeHtml(ui.statStars)}</dt><dd>${totalStars.toLocaleString("en-US")}</dd></div>
      <div><dt>${escapeHtml(ui.statRecent)}</dt><dd>${recentCount}</dd></div>
    </dl>
  </section>

  <main>
${sections}
  </main>

  <footer class="site-footer">
    <nav class="footer-projects" aria-label="${escapeHtml(ui.moreProjectsAriaLabel)}">
      <span class="footer-label">${escapeHtml(ui.moreProjectsLabel)}</span>
      ${moreProjects}
    </nav>
    <div class="footer-meta">
      <span>${escapeHtml(site.domain)}</span>
      <span class="footer-sep" aria-hidden="true">·</span>
      <span>${escapeHtml(ui.footerSourcePrefix)}<a href="https://github.com/robbin" target="_blank" rel="noopener">GitHub</a></span>
    </div>
  </footer>
  <script>
    document.querySelectorAll("[data-lang-switch]").forEach(function (a) {
      a.addEventListener("click", function () {
        if (location.hash) a.href = a.getAttribute("href").split("#")[0] + location.hash;
      });
    });
  </script>
</body>
</html>
`;
}

export async function build({ rootDir = ROOT, offline = false } = {}) {
  const dataFile = join(rootDir, "projects.json");
  const doc = JSON.parse(await readFile(dataFile, "utf8"));
  validateData(doc);
  for (const asset of ["assets/style.css", "assets/favicon.png"]) {
    await access(join(rootDir, asset));
  }

  if (!offline) {
    for (const section of doc.sections) {
      for (const project of section.projects) {
        try {
          const meta = await fetchMeta(project.repo);
          if (meta.stars !== undefined) project.stars = meta.stars;
          project.language = meta.language;
          console.log(`ok   ${project.repo}  ★${project.stars}  ${project.language ?? "-"}`);
        } catch (error) {
          // Keep whatever was cached in projects.json; never invent a number.
          // A missing value is simply not rendered.
          console.warn(`skip ${project.repo} (${error.message}) — keeping cached value`);
        }
      }
    }
    await writeFile(dataFile, JSON.stringify(doc, null, 2) + "\n");
  }

  const totalProjects = doc.sections.reduce((n, s) => n + s.projects.length, 0);
  for (const lang of LOCALES) {
    const outPath = join(rootDir, UI[lang].outRelPath);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, renderPage(doc, lang));
    console.log(`wrote ${UI[lang].outRelPath} (${totalProjects} projects)`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await build({ offline: process.argv.includes("--offline") });
}
