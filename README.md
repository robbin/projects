# projects.fankai.me

English | [简体中文](README.zh-CN.md)

Open-source project showcase for Robbin Fan (Fan Kai). A pure static bilingual site—English by default (`/`), with one-click switching to Simplified Chinese (`/zh-CN/`)—responsive, and supporting automatic light/dark mode (`prefers-color-scheme`).

`projects.json` is the single source of truth. `build.mjs` validates the bilingual schema and local assets, refreshes star counts and primary languages via the public GitHub API, and renders static `index.html` and `zh-CN/index.html`. The pages use no frontend framework and make no client-side API requests (only the embedded Google Analytics tag and a tiny hash-preserving language-switch helper).

## Directory Structure

```text
.
├── projects.json      # Bilingual site copy and project metadata (single source of truth)
├── build.mjs          # Build script: fetch GitHub metadata and render EN / zh-CN pages
├── index.html         # Generated English landing page (do not hand-edit)
├── zh-CN/index.html   # Generated Simplified Chinese page (do not hand-edit)
├── assets/style.css   # Editorial stylesheet (light & dark themes)
├── assets/favicon.png # Site favicon
├── scripts/           # Publish directory SHA-256 digest & verification CLI
├── tests/             # Offline unit tests
├── LICENSE            # MIT license for code
├── README.md          # English documentation (default)
└── README.zh-CN.md    # Simplified Chinese documentation
```

## Build

```bash
node build.mjs            # Fetch star counts / primary languages, then render both pages
node build.mjs --offline  # Skip network calls and render directly from projects.json
```

- Uses Node.js built-in modules only (Node 18+, verified on Node 22). No `package.json`, no `npm install`.
- Queries `api.github.com` anonymously (60 requests/hour per IP, plenty for 8 repositories).
- If a repository request fails, the build keeps the cached `stars` / `language` in `projects.json` instead of writing `0` or fabricating data; missing fields are simply omitted. Use `--offline` for reproducible builds without network access.
- Each online build writes refreshed metadata back to `projects.json`; commit `projects.json`, `index.html`, and `zh-CN/index.html` together.

## Local Preview & Tests

```bash
node --test tests/*.test.mjs
python3 -m http.server 8000
# English (default): http://localhost:8000/
# Simplified Chinese: http://localhost:8000/zh-CN/
```

## Adding a Project

Add an entry under `sections[].projects` in `projects.json`:

```json
{
  "id": "example",
  "name": "example",
  "repo": "robbin/example",
  "featured": false,
  "tagline": {
    "en": "One-sentence summary of what the project solves.",
    "zh": "一句话说明解决什么问题。"
  },
  "highlights": {
    "en": ["Highlight 1", "Highlight 2", "Highlight 3"],
    "zh": ["亮点 1", "亮点 2", "亮点 3"]
  },
  "stack": ["Node.js", "SQLite"],
  "links": [
    {
      "label": { "en": "Website", "zh": "在线站点" },
      "href": "https://example.com/"
    }
  ],
  "stars": 0,
  "language": null
}
```

| Field | Description |
| --- | --- |
| `id` | Unique identifier, typically matching the repository name |
| `name` | Card title and page anchor (`#<name>`); keep stable to avoid breaking external links |
| `repo` | `owner/name`, used to fetch GitHub stars/language and build the repository URL |
| `featured` | Boolean; `true` shows the Featured badge and accent border |
| `tagline` | `{ en, zh }` one-sentence summary |
| `highlights` | `{ en, zh }` arrays of 2–4 plain-text highlights |
| `stack` | Array of technology stack labels |
| `links` | Optional extra links; `label` is `{ en, zh }`, `href` can be a shared `https://` URL or `{ en, zh }` URLs |
| `stars` / `language` | Updated automatically on online builds; `null` language is hidden |

To add a new section, append an entry with `id`, `title` (`{ en, zh }`), `description` (`{ en, zh }`), and `projects` to `sections`.

Site title, bio, header navigation, footer links, and social icons live under `site` in `projects.json`. Social icons currently support `x`, `youtube`, and `github` (inline SVGs in `ICONS` inside `build.mjs`).

After editing, run `node build.mjs` and commit `projects.json`, `index.html`, and `zh-CN/index.html`.

## Screenshots

```bash
python3 -m http.server 8123 &
python3 - <<'PY'
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    for path, prefix in [("/", "en"), ("/zh-CN/", "zh")]:
        for name, width, height, scale in [("desktop", 1280, 900, 1), ("mobile", 390, 844, 2)]:
            ctx = b.new_context(viewport={"width": width, "height": height}, device_scale_factor=scale)
            page = ctx.new_page()
            page.goto(f"http://127.0.0.1:8123{path}", wait_until="networkidle")
            page.screenshot(path=f"shots/{prefix}-{name}.png", full_page=True)
            ctx.close()
    b.close()
PY
```

## Cloudflare Pages Deployment

| Item | Value |
| --- | --- |
| Pages project | `fankai-projects` |
| Default domain | `fankai-projects.pages.dev` |
| Custom domain | `projects.fankai.me` |
| Production branch | `main` |
| Delivery | GitHub Actions (`cloudflare/wrangler-action`) to the Direct Upload project |

### Automatic Deployment (Default)

Run `node build.mjs` locally to refresh GitHub metadata, verify there are no unexpected fallbacks, then commit `projects.json`, `index.html`, and `zh-CN/index.html` and push to `main`. `.github/workflows/deploy.yml` runs automatically:

1. `verify` executes offline unit tests and `node build.mjs --offline`, checks that committed `index.html` and `zh-CN/index.html` match `projects.json`, assembles `index.html`, `zh-CN/`, and `assets/` into `dist/`, records the deterministic directory SHA-256, and uploads `dist` as an artifact (PRs and non-`main` branches stop after verification).
2. `deploy` runs serially on `main` pushes or manual `workflow_dispatch` (`deploy-production` concurrency group without cancelling in-flight deploys), sparse-checks out `scripts/dist-digest.mjs` from the workflow commit, downloads `dist`, and verifies its SHA-256 before deploying.
3. Once verified, it deploys the exact artifact to the `main` branch of `fankai-projects` using repository secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).

You can also inspect the digest locally with `node scripts/dist-digest.mjs dist`, or trigger a redeploy via `workflow_dispatch` in GitHub Actions.

### Manual Fallback Deployment

To deploy manually from a local machine without GitHub Actions, copy only `index.html`, `zh-CN/`, and `assets/` into a clean directory outside the repository, then run:

```bash
wrangler pages deploy /absolute/path/to/public \
  --project-name fankai-projects \
  --branch main \
  --commit-hash "$(git rev-parse HEAD)" \
  --commit-dirty=false
```

Run from a clean working tree with existing local Cloudflare credentials—never commit credentials to the repository. After deploying, verify the deployment SHA and live responses on `projects.fankai.me` and `projects.fankai.me/zh-CN/`.

## Deployment Boundaries

The build script never runs `git push`, deploys, or modifies DNS. The workflow only publishes static files and does not alter custom domains, account permissions, or Cloudflare Pages project settings.

## License

Code in this repository (build script, styles, verification scripts, and tests) is licensed under the [MIT License](LICENSE). Personal bio, project copy, and site content in `projects.json`, `index.html`, and `zh-CN/index.html` are all rights reserved.
