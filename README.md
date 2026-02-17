# 🚀 AI 智能 RSS 聚合器

> 基于 Cloudflare Workers + D1 + AI Gateway 的智能 RSS 聚合器，让 AI 帮你从海量信息中发现真正感兴趣的内容。

## 📖 项目背景

在信息爆炸的时代，我们订阅了大量的 RSS 源，但每天面对成百上千篇文章，很难快速找到真正感兴趣的内容。传统的 RSS 阅读器只能按时间顺序展示，缺乏智能推荐能力。

这个项目的初衷是：
- 🎯 **解决信息过载**：从大量文章中筛选出真正感兴趣的内容
- 🤖 **AI 驱动推荐**：使用自然语言描述兴趣，让 AI 自动匹配文章
- ☁️ **完全 Serverless**：基于 Cloudflare 生态，零服务器运维成本
- 🔒 **数据私有**：所有数据存储在你自己的 Cloudflare 账户中

### 核心理念

传统 RSS 阅读器：**你去找文章** → 浏览所有更新 → 手动筛选  
AI 智能聚合器：**文章来找你** → AI 自动分析 → 推荐匹配内容

## ✨ 功能特性

### 📥 基础功能
- **OPML 导入**：批量导入 RSS 订阅源
- **自动抓取**：定时抓取 RSS 更新（Cron 触发，每 6 小时）
- **全文提取**：自动抓取文章正文，支持 JS 渲染网站（如 Obsidian Publish）
- **文章管理**：按来源筛选、查看详情、跳转原文
- **实时日志**：查看抓取进度和错误信息

### 🤖 AI 智能推荐（核心功能）
- **自然语言偏好**：用自然语言描述你的兴趣（如"我对机器学习、深度学习感兴趣"）
- **智能内容分析**：AI 自动分析文章标题和内容，匹配你的偏好
- **相关度评分**：每篇推荐文章都有相关度评分和推荐理由
- **批量分析**：支持循环批量分析，一次处理上千篇文章
- **增量推荐**：只分析未推荐的新文章，避免重复

### � 安全与配置
- **Token 认证**：安全的 API 访问控制
- **环境隔离**：本地开发和生产环境完全隔离
- **灵活配置**：自定义抓取频率、分析批次等参数

## 🛠️ 技术栈

- **运行时**：Cloudflare Workers（Edge Computing）
- **数据库**：Cloudflare D1（Serverless SQLite）
- **AI 服务**：Cloudflare AI Gateway + StepFun Step-3.5-Flash
- **前端**：HTML + TailwindCSS + Vanilla JavaScript
- **后端**：TypeScript
- **RSS 解析**：fast-xml-parser
- **正文提取**：Readability + 自定义算法

## 💻 本地开发指南

### 前置要求

- Node.js 18+ 
- npm 或 yarn
- Cloudflare 账户（免费版即可）

### 步骤 1：克隆项目

```bash
git clone <your-repo-url>
cd cool-queen-f635
```

### 步骤 2：安装依赖

```bash
npm install
```

### 步骤 3：配置环境变量

创建 `.dev.vars` 文件（用于本地开发）：

```bash
# 认证 Token（自定义，用于登录）
AUTH_TOKEN=my-secret-token-123

# AI Gateway Token（从 Cloudflare AI Gateway 获取）
AI_GATEWAY_TOKEN=your-ai-gateway-token-here
```

**获取 AI Gateway Token：**
1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)
2. 进入 AI → AI Gateway
3. 创建或选择一个 Gateway
4. 复制 API Token

### 步骤 4：生成 TypeScript 类型

```bash
npm run cf-typegen
```

这会根据 `wrangler.jsonc` 生成 TypeScript 类型定义。

### 步骤 5：初始化本地数据库

```bash
# 应用所有数据库迁移
npx wrangler d1 migrations apply rss_database --local
```

这会创建以下表：
- `feeds` - RSS 订阅源
- `articles` - 文章内容
- `fetch_logs` - 抓取日志
- `settings` - 系统配置
- `user_preferences` - 用户偏好
- `recommended_articles` - AI 推荐结果
- `ai_analysis_cache` - AI 分析缓存

### 步骤 6：启动开发服务器

```bash
npm run dev
```

服务器启动后，访问 `http://localhost:8787`

### 步骤 7：登录并导入订阅

1. 使用你在 `.dev.vars` 中配置的 `AUTH_TOKEN` 登录
2. 点击 "📥 导入 OPML" 上传你的 RSS 订阅文件
3. 点击 "🔄 立即抓取" 开始抓取文章

### 步骤 8：配置 AI 推荐

1. 点击 "🤖 AI 偏好" 打开偏好设置面板
2. 输入你的兴趣描述，例如：
   ```
   我对机器学习、深度学习、AI 应用感兴趣；
   关注 Web 开发、React、TypeScript 相关技术
   ```
3. 点击 "添加偏好"
4. 点击 "🚀 分析一批" 或 "🔥 分析全部" 开始 AI 分析
5. 查看 "⭐ AI 推荐文章" 区域的推荐结果

### 开发技巧

**查看本地数据库：**
```bash
npx wrangler d1 execute rss_database --local --command "SELECT * FROM articles LIMIT 10"
```

**查看实时日志：**
开发服务器会在终端输出所有请求日志。

**重置本地数据库：**
```bash
rm -rf .wrangler/state/v3/d1
npx wrangler d1 migrations apply rss_database --local
```

## 🚀 部署到生产环境

### 前置要求

- Cloudflare 账户
- 已创建 D1 数据库（项目中已配置）
- 已获取 AI Gateway Token

### 步骤 1：配置生产环境 Secrets

```bash
# 配置认证 Token
npx wrangler secret put AUTH_TOKEN
# 输入你的生产环境 Token（建议与本地不同）

# 配置 AI Gateway Token
npx wrangler secret put AI_GATEWAY_TOKEN
# 输入你的 AI Gateway Token
```

**注意：** Secrets 是加密存储的，不会出现在代码或日志中。

### 步骤 2：执行生产数据库迁移

```bash
npx wrangler d1 migrations apply rss_database --remote
```

这会在云端 D1 数据库中创建所有必要的表。

### 步骤 3：部署代码

```bash
npm run deploy
# 或
npx wrangler deploy
```

部署成功后，你会看到类似输出：
```
✨ Deployed cool-queen-f635 triggers
  https://cool-queen-f635.xxx.workers.dev
  schedule: 0 */6 * * *
```

### 步骤 4：验证部署

1. 访问你的 Workers URL
2. 使用生产环境的 AUTH_TOKEN 登录
3. 导入 OPML 并测试抓取
4. 测试 AI 推荐功能

### 定时任务

项目配置了 Cron 触发器，每 6 小时自动抓取一次 RSS：
```json
"triggers": {
  "crons": ["0 */6 * * *"]
}
```

你可以在 Cloudflare Dashboard 中查看和管理 Cron 任务。

### 查看生产日志

```bash
npx wrangler tail
```

实时查看生产环境的请求日志和错误信息。

## 📚 使用说明

### 基础使用流程

1. **登录系统**
   - 使用配置的 AUTH_TOKEN 登录

2. **导入 RSS 订阅**
   - 点击 "📥 导入 OPML"
   - 上传你的 OPML 文件（可从其他 RSS 阅读器导出）
   - 系统会自动导入所有订阅源

3. **抓取文章**
   - 点击 "🔄 立即抓取" 手动触发抓取
   - 或等待定时任务自动抓取（每 6 小时）
   - 查看日志了解抓取进度

4. **全文抓取**
   - 点击 "📖 全文抓取" 获取文章正文
   - 支持大部分网站，包括 JS 渲染的页面

5. **设置 AI 偏好**
   - 点击 "🤖 AI 偏好"
   - 用自然语言描述你的兴趣
   - 可以添加多个偏好

6. **AI 分析推荐**
   - **分析一批**：分析最新 20 篇文章（快速测试）
   - **分析全部**：循环分析所有未推荐的文章（适合初次使用）
   - 配置每批数量和最多批数
   - 查看日志了解实时进度

7. **查看推荐结果**
   - "⭐ AI 推荐文章" 区域显示匹配的文章
   - 每篇文章显示相关度评分和推荐理由
   - 点击文章标题查看完整内容

### AI 推荐最佳实践

**偏好描述技巧：**
```
✅ 好的偏好：
- 我对大语言模型（LLM）的训练和应用感兴趣
- 关注 Web 开发中的性能优化和最佳实践
- 喜欢深度技术文章，尤其是系统架构和设计模式

❌ 不好的偏好：
- 技术
- 编程
- 有趣的文章
```

**分析策略：**
- 初次使用：点击 "🔥 分析全部"，让 AI 分析所有文章
- 日常使用：每天点击 "🚀 分析一批"，分析新文章
- 调整偏好后：重新分析全部，获得新的推荐

## 🔌 API 端点

### 认证
- `POST /api/auth/verify` - 验证 Token

### 订阅源管理
- `GET /api/feeds` - 获取所有订阅源
- `POST /api/feeds/import` - 导入 OPML 文件
- `POST /api/feeds/fetch` - 触发 RSS 抓取任务
- `POST /api/feeds/fetch/{id}` - 抓取单个订阅源

### 文章管理
- `GET /api/articles` - 获取文章列表（支持 `feed_id` 筛选）
- `GET /api/articles/{id}` - 获取单篇文章详情
- `POST /api/fulltext/fetch` - 触发全文抓取

### AI 推荐
- `GET /api/preferences` - 获取用户偏好列表
- `POST /api/preferences` - 添加用户偏好
- `DELETE /api/preferences/{id}` - 删除用户偏好
- `POST /api/ai/analyze` - 触发 AI 分析
  - 参数：`analyze_all`（是否分析全部）
  - 参数：`batch_size`（每批数量）
  - 参数：`max_batches`（最多批数）
- `GET /api/recommendations` - 获取推荐文章列表
  - 参数：`status`（pending/read/archived）
  - 参数：`limit`（数量限制）
- `PUT /api/recommendations/{id}/status` - 更新推荐状态

### 系统管理
- `GET /api/logs` - 获取抓取日志
- `GET /api/stats` - 获取统计数据
- `GET /api/settings` - 获取系统配置
- `PUT /api/settings` - 更新系统配置
- `POST /api/clear-all` - 清空所有数据（危险操作）

## 🔒 安全注意事项

- ✅ `.dev.vars` 文件包含敏感信息，已被 gitignore 排除
- ✅ OPML 文件可能包含个人订阅信息，已被 gitignore 排除
- ✅ 数据库文件（.sqlite）已被 gitignore 排除
- ✅ 生产环境的 Token 通过 `wrangler secret` 管理，不会暴露在代码中
- ⚠️ 建议定期更换 AUTH_TOKEN
- ⚠️ 不要在公开场合分享你的 Workers URL 和 Token

## 💰 成本估算

基于 Cloudflare 免费套餐：
- **Workers**：100,000 请求/天（免费）
- **D1 数据库**：5GB 存储 + 500 万行读取/天（免费）
- **AI Gateway**：使用免费 AI 模型（stepfun/step-3.5-flash:free）

**预估：** 个人使用完全在免费额度内，无需付费！

## 🙏 致谢

- [Cloudflare Workers](https://workers.cloudflare.com/) - 强大的 Serverless 平台
- [Cloudflare D1](https://developers.cloudflare.com/d1/) - Serverless SQLite 数据库
- [Cloudflare AI Gateway](https://developers.cloudflare.com/ai-gateway/) - AI 服务网关
- [StepFun](https://www.stepfun.com/) - 提供免费的 AI 模型
- [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser) - RSS 解析库

## 📄 License

MIT License - 详见 [LICENSE](LICENSE) 文件

---

**⭐ 如果这个项目对你有帮助，欢迎 Star！**

**💬 有任何问题或建议，欢迎提 Issue 讨论！**

## ⚠️ MVP 阶段说明

**当前状态：** 这是一个 MVP（最小可行产品）版本，功能基本可用，但还有很多改进空间。

### 已知限制

**功能层面：**
- ❌ 没有用户系统，只支持单用户使用
- ❌ AI 推荐算法较简单，准确度有待提升
- ❌ 没有文章已读/未读标记
- ❌ 没有收藏功能
- ❌ 没有文章搜索功能
- ❌ 前端 UI 比较简陋，用户体验一般

**性能层面：**
- ⚠️ 批量分析大量文章时可能较慢（每批间隔 1 秒）
- ⚠️ 全文抓取对某些网站支持不完善
- ⚠️ 没有缓存机制，重复请求可能影响性能

**稳定性：**
- ⚠️ 错误处理不够完善
- ⚠️ 缺少重试机制
- ⚠️ 日志信息不够详细

### 计划改进方向

**短期计划（1-2 周）：**
- [ ] 优化 AI Prompt，提升推荐准确度
- [ ] 添加文章已读/未读状态
- [ ] 改进前端 UI，提升用户体验
- [ ] 添加文章搜索功能
- [ ] 完善错误处理和日志

**中期计划（1-2 月）：**
- [ ] 支持多用户（基于 Cloudflare Access）
- [ ] 添加文章收藏和标签功能
- [ ] 实现智能摘要（AI 生成）
- [ ] 添加邮件推送功能
- [ ] 性能优化和缓存机制

**长期愿景：**
- [ ] 移动端适配
- [ ] 浏览器插件
- [ ] 社交分享功能
- [ ] 个性化推荐算法优化
- [ ] 多语言支持

## 🤝 贡献指南

这个项目还处于早期阶段，**非常欢迎各种形式的贡献和建议！**

### 如何贡献

**报告问题：**
- 发现 Bug？请提 Issue 描述问题
- 有功能建议？请提 Issue 说明需求
- 使用体验不好？请告诉我哪里需要改进

**代码贡献：**
1. Fork 本项目
2. 创建功能分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 提交 Pull Request

**文档贡献：**
- 改进 README
- 添加使用教程
- 翻译文档

### 特别需要帮助的方向

- 🎨 **UI/UX 设计**：前端界面需要美化
- 🤖 **AI Prompt 优化**：提升推荐准确度
- 🐛 **测试和 Bug 修复**：发现并修复问题
- 📝 **文档完善**：使用教程、最佳实践
- 🌐 **多语言支持**：国际化

### 交流讨论

- 提 Issue 讨论功能和问题
- 分享你的使用体验和建议
- 欢迎任何形式的反馈！

**虚心求教：** 这是我第一次做 AI + RSS 相关的项目，很多地方可能做得不够好。如果你有更好的想法或实现方式，请不吝赐教！🙏

## 📊 数据库结构

### 核心表

- `feeds` - RSS 订阅源
- `articles` - 文章内容（包含全文）
- `fetch_logs` - 抓取日志
- `settings` - 系统配置

### AI 推荐表

- `user_preferences` - 用户兴趣偏好
- `recommended_articles` - AI 推荐结果
- `ai_analysis_cache` - AI 分析缓存（计划中）
