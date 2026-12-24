# 仓库与 Agent 接入顺序

按这个顺序做，不要在空仓库阶段硬装两个集成。

## 1. 仓库所有者先做（约 1 分钟）

1. 在 GitHub 新建公开仓库 `nailong-milk-catch`，不要勾 Add README。
2. 在 Muse 的 GitHub App 安装页把这个仓库选给 Muse。
3. 回到 Muse 聊天确认。Muse 验证访问后推入初始文件并建 issue。

## 2. Codex（初始文件推入后）

在 ChatGPT 网页或桌面端新建 Codex 任务：

1. 选择 **Work in > Cloud**，打开 **Select environment**，选择 **Create environment**。
   也可以从 **Settings > Codex Cloud > Environments > Create environment** 进入。
2. 选择 `PeterX1ong/nailong-milk-catch`；提示时连接 GitHub，并只授权这个仓库。
3. 选择 **Get started**，检查 Codex 生成的环境设置，确认后 **Publish**。
4. 之后由 Muse 给出任务文本，仓库所有者在 Codex Cloud 里启动任务；
   Codex 负责设计定稿、数值、接口 spec 和 PR 审查。

官方说明：https://learn.chatgpt.com/docs/environments/cloud-environments

## 3. Claude Code（初始文件推入后）

Claude Code 的 GitHub Action 需要仓库已有内容，并会生成 workflow PR，
所以不要在空仓库阶段运行。

1. 在自己的电脑 clone 仓库，确保 GitHub CLI 已登录：`gh auth login`。
2. 在仓库目录运行 `claude`，然后运行 `/install-github-app`。
3. 在浏览器安装 Claude GitHub App，只授权这个仓库，回到 Claude Code 按 Enter。
4. 选择 **Set up GitHub Actions workflows**；凭据优先选 Claude 订阅 token，
   它会保存为仓库 secret `CLAUDE_CODE_OAUTH_TOKEN`（API key 则为 `ANTHROPIC_API_KEY`）。
   不要把 token 或 API key 发到聊天里。
5. 检查并合并它生成的 workflow PR。之后在 issue/PR 评论 `@claude` 即可派活。

官方说明：https://code.claude.com/docs/en/github-actions

## 4. 日常派活

- Muse 拆 issue、写验收标准并决定负责人。
- Codex 先交设计/数值/spec PR；Claude Code 再按 spec 写代码 PR。
- Codex 审查 Claude 的 PR；Muse 看 CI、diff 并试玩验收。
- 合并与发布等仓库所有者确认。
