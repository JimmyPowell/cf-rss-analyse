# RSS 聚合器

基于 Cloudflare Workers + D1 数据库的 RSS 聚合器，支持 OPML 导入、定时抓取、文章管理和查看。

## 功能特性

- 📥 **OPML 导入**：批量导入 RSS 订阅源
- 🔄 **自动抓取**：定时抓取 RSS 更新（可配置频率）
- 🔐 **Token 认证**：安全的 API 访问控制
- 📊 **统计面板**：实时查看订阅数、文章数、抓取状态
- 🔍 **文章筛选**：按来源筛选文章
- 📖 **文章阅读**：支持正文查看或跳转原文
- 📝 **实时日志**：查看抓取进度和错误信息
- ⚙️ **灵活配置**：自定义抓取频率和文章数量

## 技术栈

- **运行时**：Cloudflare Workers
- **数据库**：Cloudflare D1 (SQLite)
- **前端**：HTML + TailwindCSS + Vanilla JS
- **后端**：TypeScript
- **RSS 解析**：fast-xml-parser

## 本地开发

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

创建 `.dev.vars` 文件：

```bash
AUTH_TOKEN=your-secret-token-here
```

### 3. 运行数据库迁移

```bash
# 本地迁移
npx wrangler d1 migrations apply rss_database --local

# 生产环境迁移（首次部署前）
npx wrangler d1 migrations apply rss_database --remote
```

### 4. 启动开发服务器

```bash
npm run dev
```

访问 `http://localhost:8787`，使用你的 Token 登录。

## 部署到生产环境

### 1. 设置生产环境 Token

```bash
npx wrangler secret put AUTH_TOKEN
# 输入你的生产环境 Token
```

### 2. 部署

```bash
npm run deploy
```

## 使用说明

1. **登录**：使用配置的 AUTH_TOKEN 登录
2. **导入订阅**：上传 OPML 文件导入 RSS 订阅源
3. **抓取文章**：点击"立即抓取"开始抓取所有订阅源
4. **查看文章**：在文章列表中点击标题查看详情
5. **筛选文章**：使用下拉框按来源筛选文章
6. **配置设置**：调整抓取频率和每次抓取的文章数量

## API 端点

- `POST /api/auth/verify` - 验证 Token
- `GET /api/feeds` - 获取所有订阅源
- `POST /api/feeds/import` - 导入 OPML 文件
- `POST /api/feeds/fetch` - 触发抓取任务
- `GET /api/articles` - 获取文章列表（支持 `feed_id` 筛选）
- `GET /api/articles/{id}` - 获取单篇文章详情
- `GET /api/logs` - 获取抓取日志
- `GET /api/stats` - 获取统计数据
- `GET /api/settings` - 获取配置
- `PUT /api/settings` - 更新配置
- `POST /api/clear-all` - 清空所有数据（危险操作）

## 数据库结构

- `feeds` - RSS 订阅源
- `articles` - 文章内容
- `fetch_logs` - 抓取日志
- `settings` - 系统配置

## 注意事项

- `.dev.vars` 文件包含敏感信息，已被 gitignore 排除
- OPML 文件可能包含个人订阅信息，已被 gitignore 排除
- 数据库文件（.sqlite）已被 gitignore 排除
- 生产环境的 Token 通过 `wrangler secret` 管理，不会暴露在代码中

## License

MIT
