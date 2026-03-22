# WatchClaw 🐾

个人智能监控助手 - 监控网站/GitHub/API 变化，AI 分析并微信通知

## 产品简介

WatchClaw 是一个轻量级、可配置的个人监控工具，帮助你：

- 🔍 **监控网站变化** - 检测网页内容更新，支持 CSS 选择器精准提取
- 📦 **监控 GitHub 仓库** - 追踪 Releases、Issues、PRs、Commits 动态
- 🔔 **多渠道通知** - 支持企业微信、邮件、Webhook 等多种通知方式
- 📊 **智能变化检测** - 自动识别实质性变化，忽略格式差异
- ⏰ **灵活的定时任务** - 可自定义检查频率，支持 Cron 表达式

## 快速开始

### 1. 安装依赖

```bash
cd watchclaw
npm install
```

### 2. 配置项目

复制示例配置文件：

```bash
cp config.example.json config.json
```

编辑 `config.json`，填入你的配置信息：

```json
{
  "github": {
    "token": "YOUR_GITHUB_TOKEN"
  },
  "notifier": {
    "wechat": {
      "corpId": "YOUR_CORP_ID",
      "agentId": "YOUR_AGENT_ID",
      "secret": "YOUR_SECRET"
    }
  },
  "targets": {
    "websites": [
      {
        "id": "my-website",
        "name": "我的网站",
        "url": "https://example.com",
        "selector": ".content",
        "checkInterval": 300000,
        "enabled": true
      }
    ],
    "github": [
      {
        "id": "my-repo",
        "name": "我的仓库",
        "owner": "your-username",
        "repo": "your-repo",
        "watchType": "releases",
        "checkInterval": 60000,
        "enabled": true
      }
    ]
  }
}
```

### 3. 运行

开发模式（使用 ts-node）：

```bash
npm run dev
```

生产模式（先编译后运行）：

```bash
npm run build
npm start
```

### 4. 测试通知

```bash
npm run dev -- --test
```

## 配置说明

### 监控配置

| 字段 | 类型 | 说明 |
|------|------|------|
| `interval` | number | 默认检查间隔（毫秒） |
| `timeout` | number | HTTP 请求超时时间（毫秒） |
| `userAgent` | string | 自定义 User-Agent |

### GitHub 配置

| 字段 | 类型 | 说明 |
|------|------|------|
| `token` | string | GitHub Personal Access Token |
| `interval` | number | 默认检查间隔（毫秒） |
| `apiBaseUrl` | string | GitHub API 基础 URL |

### 通知配置

#### 企业微信

1. 创建企业微信应用
2. 获取 `corpId`、`agentId`、`secret`
3. 配置应用接收通知

#### 邮件通知

需要安装 `nodemailer`：

```bash
npm install nodemailer
```

然后在 `notifier.ts` 中启用邮件发送逻辑。

#### Webhook

配置自定义 Webhook URL，支持任意 HTTP 服务。

### 监控目标

#### 网站监控

```json
{
  "id": "unique-id",
  "name": "显示名称",
  "url": "https://example.com",
  "selector": ".content",  // 可选，CSS 选择器
  "checkInterval": 300000, // 5 分钟
  "enabled": true,
  "headers": {}  // 可选，自定义请求头
}
```

#### GitHub 监控

```json
{
  "id": "unique-id",
  "name": "显示名称",
  "owner": "octocat",
  "repo": "Hello-World",
  "watchType": "releases",  // releases | issues | pulls | commits
  "checkInterval": 60000,
  "enabled": true,
  "filters": {
    "labels": ["bug", "feature"],
    "state": "open"
  }
}
```

## 项目结构

```
watchclaw/
├── src/
│   ├── index.ts        # 主入口
│   ├── monitor.ts      # 网页监控模块
│   ├── github.ts       # GitHub 监控模块
│   ├── diff.ts         # 变化检测模块
│   └── notifier.ts     # 通知模块
├── config.example.json # 配置示例
├── package.json
├── tsconfig.json
└── README.md
```

## 模块说明

### 1. Monitor（网页监控）

- 支持 HTTP/HTTPS 网站
- 可配置 CSS 选择器提取特定内容
- 智能对比，忽略空白字符变化
- 自动重试机制

### 2. GitHub Monitor

- 监控 Releases、Issues、PRs、Commits
- 支持 Token 认证（提高 API 限額）
- 可配置过滤器（labels、state 等）
- 自动检测新增项目

### 3. Diff Checker

- 基于 `diff` 库的精确对比
- 智能模式：忽略格式差异
- 历史记录管理
- 变化摘要生成

### 4. Notifier

- 企业微信通知（TextCard 消息）
- 邮件通知（需配置 nodemailer）
- Webhook 通知（通用 HTTP 回调）
- 连接测试功能

## 开发

### 编译

```bash
npm run build
```

### 清理

```bash
npm run clean
```

### 重新编译

```bash
npm run rebuild
```

## 环境变量

| 变量名 | 说明 | 默认值 |
|--------|------|--------|
| `WATCHCLAW_CONFIG` | 配置文件路径 | `./config.json` |

## 日志

日志文件位于 `logs/watchclaw.log`，支持：

- 自动轮转（最大 10MB，保留 5 个文件）
- 多级别日志（error、warn、info、debug）
- JSON 格式，便于解析

## 注意事项

1. **GitHub API 限額**：
   - 未认证：60 次/小时
   - 已认证：5000 次/小时
   - 建议配置 Personal Access Token

2. **监控频率**：
   - 避免过高的检查频率
   - 建议网站监控 >= 5 分钟
   - GitHub 监控 >= 1 分钟

3. **通知频率**：
   - 企业微信有发送频率限制
   - 建议添加通知去重逻辑

## 扩展开发

### 添加新的监控类型

1. 在 `src/` 目录下创建新的监控模块
2. 实现 `check()` 方法返回监控结果
3. 在 `index.ts` 中集成到主流程

### 添加新的通知渠道

1. 在 `notifier.ts` 中添加新的配置接口
2. 实现对应的发送方法
3. 在 `send()` 方法中集成

## 许可证

MIT License

## 贡献

欢迎提交 Issue 和 Pull Request！

## 更新日志

### v1.0.0

- ✅ 初始版本发布
- ✅ 网站监控功能
- ✅ GitHub 监控功能
- ✅ 企业微信通知
- ✅ 智能变化检测
- ✅ 完整的 TypeScript 支持

---

**WatchClaw** - 让你的监控更智能 🐾
