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
3. AppID 已配置为 `wx453a9c1d71ffecff` (见 `project.config.json`), 导入时选「使用项目配置的 AppID」, 需用该小游戏的开发者/管理员微信登录。
4. 点「编译」即可预览; 修改源码后重新 `npm run build:minigame`, 再点编译。

## AppID

`minigame/project.config.json` 已配置真实 AppID `wx453a9c1d71ffecff` (游戏名《小黄龙接奶瓶》, 简称「小黄龙」)。AppID 不是密钥, 可入库; **不要把 AppSecret 写入仓库**。

## 真机预览与上传

1. `npm run build:minigame` 生成 `minigame/game.js`。
2. 开发者工具导入 `minigame/` 并编译。
3. 预览: 点工具栏「预览」, 用开发者微信扫码, 在手机上试玩 (「真机调试」同理)。
4. 上传: 点「上传」, 填版本号与备注。
5. 到[微信公众平台](https://mp.weixin.qq.com)「版本管理」, 将开发版本「提交审核」, 通过后发布。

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
| 分享 | `wx.showShareMenu` + `wx.onShareAppMessage` + 菜单/结算页「分享」按钮调用 `wx.shareAppMessage`, 标题《小黄龙接奶瓶》 |

改 `src/config/tuning.ts` 后重新构建, 两端数值一致。`tests/minigame.test.ts` 会构建产物并校验其中的 TUNING 与源文件一致, 并在 mock `wx` 下跑完整局。

## 已知限制 / 未验证项

- 未在真机、未过审核 (AppID 已配置, 待所有者真机预览与提交审核)。当前只在 Node mock `wx` 与 typecheck 下验证, **尚未在开发者工具里实际运行过**。
- 没有键盘输入 (小游戏仅触摸)。
- 字体使用系统字体, 不同机型字形略有差异。
- `wx.createWebAudioContext` 的 `exponentialRampToValueAtTime` 在个别旧基础库行为未验证; 音频失败会被吞掉, 不影响玩法。
- 单帧最长推进 100ms (卡顿保护), 网页版由 Phaser 主循环自行平滑。
- 分享图尚未配置 (使用默认截图); 名称已定为《小黄龙接奶瓶》。
