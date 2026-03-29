/**
 * 公网部署 + 服务端代理 DeepSeek 时：
 * 1. 将 deepseekProxy 设为你的站点上的代理地址（与 index.html 同源最省事），例如 "/api/deepseek/chat"
 * 2. 若在 Vercel 配置了 CATARCANA_PUBLIC_TOKEN，把同一字符串填到 deepseekProxyToken
 *
 * 留空则使用「我的」里保存的 API Key 直连 api.deepseek.com（适合仅自己本机使用）。
 */
export const CATARCANA = {
  deepseekProxy: "",
  deepseekProxyToken: "",
  /**
   * true：塔罗/星盘等仅用本地模板，且每次刷新会话、每次解读会换文案（不调用 DeepSeek）。
   * false：配置了 Key 或代理时，塔罗等可调用 DeepSeek。
   */
  forceLocalReadings: true
};
