# 观星喵（CatArcana）· 自构建网页版

纯静态前端：塔罗、星盘、八字、合盘、猫咪陪伴等；数据默认存在**本机浏览器**。先专注把 **本地 `serve.ps1` 跑通**，再考虑 Netlify 等线上部署。

## 本机运行（自构建）

1. 打开 PowerShell，进入本目录（含 `index.html` 的 `web` 文件夹）：
   ```powershell
   cd G:\catarcana-app\web
   ```
2. 执行：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\serve.ps1
   ```
3. 浏览器打开：**http://localhost:18080/**（默认端口；可用 `-Port 其他端口` 修改）

若 18080 被占用，换例如 `.\serve.ps1 -Port 18081`。欢迎页在 **localhost** 下会显示 **「自构建」** 角标；**设置**页右侧有自构建步骤说明。

## 虚拟猫猫立绘

- 使用 **`assets/cats/0.png` … `19.png`**（共 20 张），与 `app.js` 中 `CAT_VARIANT_COUNT` 一致。
- **未放入 PNG 时**：界面会依次回退 **`cat-mascot.png`** → 内置 **`cat-mascot.svg`**（简笔画兜底，不裂图）。
- **批量导入你的 20 张图**：在 `web/tools` 下运行 `import-cat-assets.ps1 -SourceDir "图片文件夹"`，详见 **`assets/cats/README.txt`**。

## 底栏与模块

- 底栏：**首页 · 档案 · 社区 · 我的**（猫咪陪伴从首页入口进入）。
- **DeepSeek**：在「我的」填写 API Key；不配则塔罗等使用本地模板。

## 目录

| 路径 | 说明 |
|------|------|
| `index.html` | 入口 |
| `app.js` | 页面与逻辑（ES Module） |
| `config.js` | 可选：服务端 DeepSeek 代理地址（公网部署用） |
| `styles.css` | 主题样式 |
| `serve.ps1` | 本机静态服务 |
| `tools/import-cat-assets.ps1` | 导入 20 张猫猫 PNG |
| `assets/cat-mascot.svg` | 缺图时的矢量兜底 |

## DeepSeek（可选）

在「我的」保存 Key 后，塔罗会优先请求 DeepSeek，失败则回退本地模板。Key 仅保存在浏览器本地存储。

---

以下为 **可选** 的 Firebase 云端能力说明（若你当前分支未启用，可忽略）。

<details>
<summary>Firebase（手机号 + 社区）— 可选</summary>

部分版本可接入 Firebase Authentication（Phone）与 Firestore。需在应用内粘贴 Web 配置并启用 Phone 登录；规则见 `firebase/firestore.rules`。开发期可使用控制台「测试手机号」避免短信计费。

</details>
