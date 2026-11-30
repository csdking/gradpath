# 研路 GradPath 开放题库站（静态站点）

本目录为一个**零构建依赖、零后端数据库**的纯静态题库发布与下载站点，与「研路 GradPath」桌面客户端的 `gradpath-bank-v1` 标准协议及在线 `manifest.json` 订阅源完全互通。

## 目录结构

- `index.html` / `styles.css` / `app.js`：题库浏览、搜索筛选、样题解析预览、`.json` 下载与本地格式校验前端
- `manifest.json`：客户端直连索引清单（由同步脚本自动生成）
- `banks/*.json`：标准 `gradpath-bank-v1` 题库包
- `_headers`：Cloudflare Pages / Netlify 跨域头（CORS）与缓存策略

## 本地更新与预览

在项目根目录执行：

```bash
# 从客户端内置原创题库同步导出并校验全部 banks/*.json + manifest.json
pnpm bank-site:sync

# 启动带 CORS 跨域头的本地预览服务（http://localhost:4173）
pnpm bank-site:preview
```

启动后可同时在客户端（`http://localhost:1420`）的「刷题题库 -> 导入导出与在线订阅」填入 `http://localhost:4173/manifest.json` 进行全链路直连联调。

## 免费部署方案

### 方案 1：GitHub Pages（推荐）
仓库已内置工作流 `.github/workflows/deploy-bank-site.yml`。将仓库推送到 GitHub 并在仓库 **Settings -> Pages -> Source** 选择 **GitHub Actions**，每次更新 `bank-site/` 并推送到 `main` 分支即自动上线。

上线后将 `https://<你的用户名>.github.io/<仓库名>/manifest.json` 填入研路客户端即可。

### 方案 2：Cloudflare Pages
1. 在 Cloudflare Pages 关联本仓库；
2. 构建命令留空（或填 `pnpm bank-site:sync`），构建输出目录填 `bank-site`；
3. 目录内的 `_headers` 会自动配置好 `Access-Control-Allow-Origin: *`。

## 新增 / 投稿自定义题库包

1. 将符合 `gradpath-bank-v1` 格式的 `.json` 文件放入 `bank-site/banks/`；
2. 在根目录运行 `pnpm bank-site:sync`（会自动校验每道题结构并更新 `manifest.json`）；
3. 本地确认无误后提交即可。
