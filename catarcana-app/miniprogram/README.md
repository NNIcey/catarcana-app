# 观星喵 · 微信小程序（web-view 快速套壳）

用小程序 `web-view` 打开你已 **HTTPS 部署** 的观星喵 H5，朋友在微信里即可使用。大模型建议走仓库里的 **Vercel 代理**（`api/deepseek/chat.js`），避免每人填 Key。

---

## 一、部署 H5 + 代理（Vercel 示例）

1. 把本仓库推到 GitHub（或直接用 Vercel CLI `vercel`）。
2. 在 [Vercel](https://vercel.com) 新建项目，导入该仓库。**Root Directory 保持仓库根**（不要选 `web` 子目录，否则根目录的 `api/` 代理不会部署）。`vercel.json` 里已设 `outputDirectory: "web"`，静态站点从 `web/` 发布到网站根路径。
3. 在项目 **Settings → Environment Variables** 添加：
   - `DEEPSEEK_API_KEY`：你的 DeepSeek API Key（`sk-...`）。
   - （可选）`CATARCANA_PUBLIC_TOKEN`：任意随机字符串；若设置了，须与前端 `web/config.js` 里 `deepseekProxyToken` 一致，否则代理拒绝请求。
4. 部署完成后得到地址，例如 `https://catarcana.vercel.app`。

### 前端启用代理（给朋友用、免填 Key）

编辑 **`web/config.js`**（部署前改好再 push）：

```js
export const CATARCANA = {
  deepseekProxy: "/api/deepseek/chat",
  deepseekProxyToken: "" // 若 Vercel 设置了 CATARCANA_PUBLIC_TOKEN，这里填同样字符串
};
```

重新部署后，塔罗与星盘「DeepSeek 解读」会走同源代理，**不再要求**用户在「我的」里填 Key（仍可保留本地模板回退逻辑）。

---

## 二、微信公众平台配置

1. 注册 [微信公众平台](https://mp.weixin.qq.com/) → 小程序，完成信息登记（个人/企业类目以平台为准）。
2. 拿到 **AppID**，写入 `miniprogram/project.config.json` 的 `appid` 字段（开发工具试用可暂用 `touristappid`，正式发布前务必改成你的 AppID）。
3. **开发 → 开发管理 → 开发设置 → 业务域名**：添加你的 H5 域名，例如 `catarcana.vercel.app`（不要带 `https://`）。
4. 按页面提示下载校验文件 `MP_verify_xxxxx.txt`，**放到本仓库 `web/` 根目录**（与 `index.html` 同级）并重新部署，使 `https://你的域名/MP_verify_xxxxx.txt` 可访问。
5. 在 **miniprogram/app.js** 里把 `globalData.h5BaseUrl` 改成你的完整根地址，例如 `https://catarcana.vercel.app`。

---

## 三、本地预览与上传

1. 安装 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。
2. 导入目录 **`miniprogram/`**（选「小程序」）。
3. **详情 → 本地设置**：开发阶段可勾选「不校验合法域名…」（仅本机调试）；**真机/上线前**必须配置好业务域名。
4. 上传代码 → 提交审核 → 发布。

---

## 四、注意

- `web-view` 内加载的是完整 H5，首次打开依赖网络；体积与体验取决于你的 H5。
- 代理接口无用户级鉴权时，链接传播可能导致 **API 费用**；务必设置 `CATARCANA_PUBLIC_TOKEN` 或后续自建登录与限流。
- 小程序类目、审核文案以微信最新规则为准；涉及占卜类请选对类目并合规描述。
