# projects.fankai.me

English | [简体中文](README.zh-CN.md)

Static bilingual open-source showcase for Robbin Fan (Fan Kai): English by default at [projects.fankai.me](https://projects.fankai.me/) with one-click switching to [Simplified Chinese](https://projects.fankai.me/zh-CN/).

Zero dependencies, no frontend framework, automatic light/dark mode. `projects.json` is the single source of truth; `build.mjs` validates the schema, refreshes GitHub stars and primary languages, and renders `index.html` and `zh-CN/index.html`.

## Usage

Requires Node.js 18+ (verified on Node 22).

```bash
node build.mjs                 # Refresh GitHub stars/languages and render both pages
node build.mjs --offline       # Render from projects.json without network access
node --test tests/*.test.mjs   # Run offline unit tests
python3 -m http.server 8000    # Preview at http://localhost:8000/ and /zh-CN/
```

- Uses anonymous GitHub API requests (60/hour per IP). If a repo lookup fails, cached values in `projects.json` are preserved instead of writing `0`.
- To add or edit projects, update the `{ en, zh }` fields in `projects.json`, run `node build.mjs`, and commit `projects.json`, `index.html`, and `zh-CN/index.html` together.

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`, which runs offline tests, checks that committed HTML matches `projects.json`, verifies the assembled `dist/` SHA-256 digest (`scripts/dist-digest.mjs`), and deploys to Cloudflare Pages (`fankai-projects`).

Manual fallback (from a clean directory containing only `index.html`, `zh-CN/`, and `assets/`):

```bash
wrangler pages deploy /path/to/public --project-name fankai-projects --branch main --commit-hash "$(git rev-parse HEAD)" --commit-dirty=false
```

## License

Code in this repository (`build.mjs`, styles, scripts, and tests) is licensed under the [MIT License](LICENSE). Personal bio and project copy in `projects.json`, `index.html`, and `zh-CN/index.html` are all rights reserved.
