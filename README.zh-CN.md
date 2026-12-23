# projects.fankai.me

[English](README.md) | 简体中文

范凯（Robbin）的开源项目静态展示页：默认英文访问 [projects.fankai.me](https://projects.fankai.me/)，支持一键切换[简体中文](https://projects.fankai.me/zh-CN/)。

零第三方依赖、无前端框架、自动跟随系统深浅色。`projects.json` 是唯一数据源，`build.mjs` 校验 schema、通过公开 GitHub API 刷新 star 数和主语言，并生成静态 `index.html` 与 `zh-CN/index.html`。

## 使用方式

需要 Node.js 18+（当前在 Node 22 验证）。

```bash
node build.mjs                 # 拉取 GitHub star / 主语言并生成中英文页面
node build.mjs --offline       # 离线直接用 projects.json 渲染
node --test tests/*.test.mjs   # 运行离线单元测试
python3 -m http.server 8000    # 本地预览 http://localhost:8000/ 与 /zh-CN/
```

- 匿名请求 GitHub API（60 次/小时/IP），单个仓库拉取失败时保留 `projects.json` 缓存值，不写 `0`。
- 增改项目时编辑 `projects.json` 中的 `{ en, zh }` 字段，运行 `node build.mjs` 后将 `projects.json`、`index.html` 与 `zh-CN/index.html` 一并提交。

## 发布

推送到 `main` 会自动触发 `.github/workflows/deploy.yml`：运行离线单测、校验已提交 HTML 与 `projects.json` 一致、核对 `dist/` 目录 SHA-256 摘要（`scripts/dist-digest.mjs`），然后部署到 Cloudflare Pages（`fankai-projects`）。

本地手动兜底（仅复制 `index.html`、`zh-CN/`、`assets/` 到干净目录）：

```bash
wrangler pages deploy /path/to/public --project-name fankai-projects --branch main --commit-hash "$(git rev-parse HEAD)" --commit-dirty=false
```

## 许可证

本仓库代码（`build.mjs`、样式、脚本与测试）基于 [MIT License](LICENSE) 开源；`projects.json`、`index.html` 与 `zh-CN/index.html` 中的个人简介与项目文案保留所有权利。
