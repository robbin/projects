# projects.fankai.me

[English](README.md) | 简体中文

范凯（Robbin）的开源项目展示页。纯静态中英文双语站点——默认英文（`/`），支持一键切换简体中文（`/zh-CN/`），支持深浅色（`prefers-color-scheme`），响应式布局。

`projects.json` 是唯一数据源；`build.mjs` 先校验双语 schema 与本地静态资源，再用匿名 GitHub API 刷新 star 数和主语言，并把数据渲染成静态 `index.html`（英文默认）与 `zh-CN/index.html`（简体中文）。页面本身无前端框架、无客户端 API 请求（仅内嵌 Google Analytics 统计脚本与几行保持锚点 hash 的语言切换辅助脚本）。

## 目录结构

```text
.
├── projects.json      # 双语站点文案 + 项目数据（唯一需要改的数据文件）
├── build.mjs          # 构建脚本：拉 GitHub 元数据 + 渲染中英文静态页
├── index.html         # 生成的英文默认页（勿手改）
├── zh-CN/index.html   # 生成的简体中文页（勿手改）
├── assets/style.css   # 样式（含浅色 / 深色主题）
├── assets/favicon.png # 站点图标
├── scripts/           # 产物 SHA-256 摘要校验脚本
├── tests/             # 离线单元测试
├── LICENSE            # 代码 MIT 许可证
├── README.md          # 英文文档（默认）
└── README.zh-CN.md    # 简体中文文档
```

## 构建

```bash
node build.mjs            # 拉取 star / 主语言，然后生成中英文静态页
node build.mjs --offline  # 跳过网络，直接用 projects.json 渲染
```

- 只使用 Node 内置模块（Node 18+，当前在 Node 22 验证），没有 `package.json`，无需 `npm install`。
- 匿名访问 `api.github.com`，限额 60 次/小时/IP，本项目 8 个仓库足够。
- 某个仓库请求失败时保留 `projects.json` 里已有的 star / language，不写 0、不编造；字段缺失时卡片自动不显示该项，构建继续。加 `--offline` 可以在无法联网时稳定出页。
- 每次成功构建会把最新数据写回 `projects.json`；该文件应与 `index.html`、`zh-CN/index.html` 一起提交。

## 本地预览与测试

```bash
node --test tests/*.test.mjs
python3 -m http.server 8000
# 英文（默认）：http://localhost:8000/
# 简体中文：http://localhost:8000/zh-CN/
```

## 加项目

编辑 `projects.json`，在对应 `sections[].projects` 里加一项：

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

| 字段 | 说明 |
| --- | --- |
| `id` | 唯一标识，建议与仓库名一致 |
| `name` | 卡片标题及页面锚点（`#<name>`），保持稳定以避免破坏外部锚点链接 |
| `repo` | `owner/name`，构建时据此取 star 和主语言，并生成 GitHub 链接 |
| `featured` | 布尔值，`true` 显示精选标识与强调边框 |
| `tagline` | `{ en, zh }` 一句话说明 |
| `highlights` | `{ en, zh }` 2–4 条纯文本亮点数组 |
| `stack` | 技术栈标签数组 |
| `links` | 可选额外链接；`label` 为 `{ en, zh }`，`href` 可为共用 `https://` URL 或 `{ en, zh }` 分语言链接 |
| `stars` / `language` | 构建时自动覆盖；`language` 为 `null` 时隐藏语言 |

新增整个分区则在 `sections` 里加一项：`id`、`title`（`{ en, zh }`）、`description`（`{ en, zh }`）、`projects`。

站点标题、身份介绍、顶部导航、页脚链接和社交图标在 `projects.json` 的 `site` 字段里。社交图标目前支持 `x`、`youtube`、`github`（内联 SVG 在 `build.mjs` 的 `ICONS` 中）。

改完重新跑 `node build.mjs`，提交 `projects.json`、`index.html` 和 `zh-CN/index.html`。

## 截图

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

## Cloudflare Pages 发布

| 项目 | 值 |
| --- | --- |
| Pages 项目 | `fankai-projects` |
| 默认域名 | `fankai-projects.pages.dev` |
| 自定义域名 | `projects.fankai.me` |
| 生产分支 | `main` |
| 发布方式 | GitHub Actions（`cloudflare/wrangler-action`）自动部署到现有 Direct Upload 项目 |

### 自动发布（默认）

更新时先在本地运行 `node build.mjs` 刷新 GitHub 元数据，检查构建日志无失败回退后提交 `projects.json`、`index.html` 与 `zh-CN/index.html` 并推送到 `main`。GitHub Actions 工作流 `.github/workflows/deploy.yml` 会自动触发：

1. `verify` 阶段运行离线单测与 `node build.mjs --offline`，确保 `index.html` 与 `zh-CN/index.html` 均与已提交的 `projects.json` 一致；将 `index.html`、`zh-CN/` 与 `assets/` 组装到临时目录 `dist/`，记录目录 SHA-256 并上传为 `dist` artifact（PR 及非 `main` 分支仅执行验证）。
2. `deploy` 阶段仅在 `main` 分支的 `push` 或手动 `workflow_dispatch` 时串行执行（`deploy-production` 并发组不取消在途发布），从当前提交稀疏检出校验脚本，下载 `dist` artifact 并复算 SHA-256，不一致或缺失则阻断。
3. 核对通过后，使用仓库 Actions Secrets（`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`）调用 Wrangler 将同一份已验证 artifact 部署到 `fankai-projects` 的 `main` 分支。

本地也可用 `node scripts/dist-digest.mjs dist` 查看发布目录摘要。也支持在 GitHub Actions 页面通过 `workflow_dispatch` 手动触发重新发布。

### 手动兜底发布

如需绕过 GitHub Actions 从本机手动发布，只复制 `index.html`、`zh-CN/` 与 `assets/` 到仓库外的专用发布目录后执行：

```bash
wrangler pages deploy /absolute/path/to/public \
  --project-name fankai-projects \
  --branch main \
  --commit-hash "$(git rev-parse HEAD)" \
  --commit-dirty=false
```

命令需从已提交且工作区干净的目录运行，并使用本机已有的 Cloudflare 授权，不要把凭据写入仓库。发布后可检查对应 deployment 的生产环境、提交 SHA 与状态，再核对 `projects.fankai.me` 与 `projects.fankai.me/zh-CN/` 的页面与静态资源。

## 部署边界

构建脚本不执行 `git push`、部署或 DNS 变更；自动发布工作流只部署静态页面，不改变域名绑定、账户权限或 Cloudflare Pages 项目配置。

## 许可证

本仓库代码（构建脚本、样式、校验脚本与测试）基于 [MIT License](LICENSE) 开源；`projects.json`、`index.html` 与 `zh-CN/index.html` 中的个人简介、项目介绍文案及个人站内容保留所有权利。
