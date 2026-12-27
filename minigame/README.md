# 微信小游戏版 (技术验证)

原生 Canvas 2D 外壳 + 与网页版同源的逻辑层。**不是小程序**, 不含 Phaser, 不含外部素材。网页版不受影响。

## 构建

```bash
npm ci
npm run build:minigame   # typecheck + 打包 -> minigame/game.js (单文件, 约 19 KB / gzip 8 KB)
```

`minigame/game.js` 是构建产物 (已 gitignore), 导入开发者工具前必须先构建。

## 导入微信开发者工具

1. 安装[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。
2. 「导入项目」, 目录选本仓库的 `minigame/` (不是仓库根目录), 类型选「小游戏」。
3. AppID 先用默认的 `touristappid` (游客模式, 可预览, 不能真机调试/上传)。
4. 点「编译」即可预览; 修改源码后重新 `npm run build:minigame`, 再点编译。

## 替换 AppID

编辑 `minigame/project.config.json` 的 `"appid"` 字段, 把 `touristappid` 换成所有者在
微信公众平台注册的小游戏 AppID。需要所有者操作; 此处不要提交真实密钥 (AppID 本身不是密钥, 但归属所有者)。

## 真机预览

换成真实 AppID 后, 开发者工具点「预览」扫码, 或「真机调试」。(尚未验证, 见下方。)

## 架构

| 层 | 来源 |
|---|---|
| 数值/规则/生成/碰撞/连击狂热 | **同源复用** `src/config/tuning.ts`、`src/game/*` (打包时由 `vite.minigame.config.ts` 直接引入, 不复制) |
| 存档规则 (最佳分格式/容错) | **同源复用** `src/storage/best.ts` 的 `createBestStore`, 注入 `wx.getStorageSync/setStorageSync` 适配器 |
| 音效配方 | **同源复用** `src/audio/recipes.ts` (网页版 `src/scenes/sfx.ts` 也改为使用它), 小游戏用 `wx.createWebAudioContext` 合成 |
| 渲染 (背景档位/狂热/睡眠/角色/掉落物/HUD/菜单) | **原生 Canvas 2D 重写** (`minigame/src/draw.ts`、`main.ts`), 视觉移植自 `src/scenes/draw.ts` |
| 输入 | `wx.onTouchStart/Move/End/Cancel`, 只跟首个触点, 拖动 1:1 (按等比缩放换算回逻辑坐标) |
| 生命周期 | `wx.onHide/onShow` -> 复用 `FrameGate` 暂停并跳过恢复首帧 |
| 屏幕适配 | 逻辑坐标固定 360x640, 等比缩放居中 (letterbox), 画布按 `pixelRatio` (上限 3) 放大 |
| 分享 | `wx.showShareMenu` + `wx.onShareAppMessage` + 菜单/结算页「分享」按钮调用 `wx.shareAppMessage`, 标题占位《小黄龙接奶瓶》 |

改 `src/config/tuning.ts` 后重新构建, 两端数值一致。`tests/minigame.test.ts` 会构建产物并校验其中的 TUNING 与源文件一致, 并在 mock `wx` 下跑完整局。

## 已知限制 / 未验证项

- 未在真机、未过审核 (需所有者 AppID 后验证)。当前只在 Node mock `wx` 与 typecheck 下验证, **尚未在开发者工具里实际运行过**。
- 没有键盘输入 (小游戏仅触摸)。
- 字体使用系统字体, 不同机型字形略有差异。
- `wx.createWebAudioContext` 的 `exponentialRampToValueAtTime` 在个别旧基础库行为未验证; 音频失败会被吞掉, 不影响玩法。
- 单帧最长推进 100ms (卡顿保护), 网页版由 Phaser 主循环自行平滑。
- 分享为占位; 正式名称/分享图待所有者确认。
