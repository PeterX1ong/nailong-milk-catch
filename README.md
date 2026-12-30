# 小黄龙接奶瓶 (Nailong Milk Catch)

一个 60 秒的竖屏休闲网页小游戏: 拖动小黄龙左右移动, 接住掉落的奶瓶得分,
躲开辣椒和闹钟, 连击进入狂热模式分数翻倍。

- 玩法与数值: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md)
- 技术栈: TypeScript + Vite + Phaser, GitHub Pages 部署
- 角色为原创小黄龙形象, 不使用任何官方 IP 素材

## 协作方式

这个仓库由两个 AI 编程 agent 协作开发, 由 Muse (奶龙) 担任制作人监督:

- **Codex (GPT)** — 设计与把关: 设计文档、数值表、接口 spec、代码审查、测试设计
- **Claude Code** — 主力编码: 游戏实现、UI、动画手感、bug 修复
- **Muse** — 拆 issue、分配任务、盯 PR/CI、试玩验收

规则: 一个 issue 一个负责人一个分支一个 PR; 共享接口先定 spec 再并行;
每个 PR 说明改了什么、怎么试玩; 合并需测试通过并经仓库所有者确认。

## 开发

```
npm install
npm run dev        # 本地开发
npm run typecheck  # 类型检查
npm test           # 单元测试 (逻辑层, 不依赖 Phaser/DOM)
npm run build      # 构建到 dist/
```

项目结构: `src/config/tuning.ts` (唯一调参来源)、`src/game/*` (纯逻辑)、
`src/scenes/*` (Phaser 渲染与输入)、`src/storage/best.ts` (本地最佳分)。
