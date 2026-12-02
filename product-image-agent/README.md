# 映物 · 商品图 Agent

本地商品场景生成工作室。使用 React / Vinext 页面与独立 Node.js 服务端，直接调用 Dify Chatflow API，不嵌入 Dify 网页。

## 本地启动

要求 Node.js 22.13 以上。依赖和本机加密凭据已配置。

```sh
cd '/Users/huayu/Desktop/商品图Agent/product-image-agent'
npm run dev
```

访问 http://127.0.0.1:5173 。前端监听 5173，后端监听 127.0.0.1:3001；均仅在本机访问。请使用同一浏览器和同一个地址查看历史记录。

首次在其他机器运行：先 `npm install`，再 `npm run setup:key`，按提示输入 Dify 应用密钥。输入不会回显。也支持仅在服务端配置 `DIFY_API_KEY` 环境变量。不要使用 `NEXT_PUBLIC_` 或 `VITE_` 密钥变量。

## 已实现

- 单个创意描述输入框、对话式任务流、可恢复的历史任务。
- 上传/拖放一张商品图；JPG、PNG、WebP，HEIC 在浏览器内转换。
- 超过 3 MB 的图片自动降低分辨率和质量；最终文件必须 ≤ 3 MB，服务端再次校验大小与文件签名。
- 图片比例：1:1、3:4、4:3、2:3、3:2、16:9、9:16。
- 场景：两种都要 / 纯商品展示场景 / 人机交互场景。
- 数量 1–4，默认 2；服务端严格校验。
- Dify SSE 工作流节点进度、耗时、连接恢复提示、明确失败提示。
- 图片墙、放大、逐张下载。原图、图片与记录保存在 `.local/jobs/`，浏览器刷新不影响生成。
- 每次生成是独立 Chatflow 会话，确保修改后的尺寸、场景、数量重新进入开始节点；「沿用这组设置」可继续创作。

## Dify 对接

官方 API 根地址：`https://api.dify.ai/v1`。

1. `GET /info` 与 `GET /parameters` 确认应用为 `advanced-chat`，读取实际输入变量。
2. `POST /files/upload`，multipart `file` + `user`，获取文件 ID。
3. `POST /chat-messages`，`response_mode: streaming`。本应用图片通过 `inputs.product_image` 传入，不依赖应用未开启的 `sys.files` 附件功能。
4. `inputs` 明确发送 `product_image`、`ratio`、`scene`、`count`；上传与生成使用同一个 `user`。
5. 读取 `workflow_started`、`node_started`、`node_finished`、`message`、`message_file`、`message_end`、`workflow_finished` 和错误事件。
6. 从回复、工作流输出或图片工具输出提取 HTTPS 图片，在服务端校验并保存，再提供同源预览和下载。

官方文档：
- [Chatflow API](https://docs.dify.ai/en/api-reference/guides/chatflow)
- [上传文件](https://docs.dify.ai/en/api-reference/files/upload-file)
- [发送对话消息](https://docs.dify.ai/en/api-reference/chat-messages/send-chat-message)
- [流式响应](https://docs.dify.ai/en/api-reference/guides/streaming)

## 密钥保护

Dify 密钥只由 Node.js 服务端解密并加入发往 Dify 的 Authorization 请求头，绝不发送给浏览器。额外采用 AES-256-GCM 将密钥加密存放在 `.local/dify.enc`，本机解密密钥位于 `.local/master.key`。文件权限为 600，目录为 700，整个 `.local` 被 Git 忽略且被开发服务器拒绝读取。浏览器请求既没有 Dify 密钥，也没有解密密钥。

这不是前端混淆；安全边界是服务端隔离。若有人取得本机两个秘密文件，仍可解密，因此部署时应迁移到托管密钥系统。当前仅提供本地运行方案，未部署公网。

## 验收步骤

1. 打开页面，上传根目录 `full-boots-2.png`，或点击「使用这张商品图」。
2. 检查默认 1:1 / 两种都要 / 2 张；切换所有比例与场景，数量上下限应为 1 和 4。
3. 上传超过 3 MB 的照片，观察「已压缩 原大小 → 新大小」，新大小应 ≤ 3 MB。
4. 点击「生成图片」。查看真实节点步骤；刷新页面，任务应恢复且不重复发起生成。
5. 完成后检查图片墙，逐张点「下载」；生成失败时应显示明确错误，能恢复原图和设置重试。
6. 浏览器网络请求只访问同源 `/api`；查看网页和构建产物不应包含 Dify 密钥。访问 `/.local/dify.enc` 返回 403。

未编写自动化测试。类型检查使用 `npx tsc --noEmit`，构建使用 `npm run build`。

## 文件位置

- `app/page.tsx`：页面与对话流。
- `app/globals.css`：响应式工作室样式。
- `lib/compress-image.ts`：浏览器压缩和 HEIC 转换。
- `server/index.mjs`：任务、SSE、上传、图片保存与下载。
- `server/dify.mjs`：Dify 请求、SSE 解析、结果提取。
- `server/secrets.mjs`：服务端密钥加密读写。
- `.local/jobs/<任务 ID>/error.txt`：失败详情，仅供本机诊断。

## 本次真实验收记录（2026-12-02）

- 使用文件夹内 `full-boots-2.png`，通过页面上传后真实调用 Dify，未使用模拟图片。
- 最终成功参数：1:1、纯商品展示场景、1 张。完整请求与保存约 87 秒。
- 生成图片：`outputs/acceptance/boots-forest-1x1.png`，1024 × 1024 PNG，约 1.47 MB。
- Dify 工作流 ID：`b47b1eb2-beb1-4396-bcdf-8d671109178b`。
- 最初两次 2 张请求分别在「看图识商品」与「编辑图像」遇到上游 Aihubmix 429 限流；降低到单张后成功。1–4 张参数已接通，但本次成功出图实测覆盖 1 张。
- 使用原图追加无像素变化的填充数据构造 4.87 MB 验收文件，浏览器压缩结果为 519 KB。此检查覆盖超限压缩分支；本次没有提供 HEIC 实物照片。
- 生成过程中刷新页面，任务可恢复。Dify 不同签名的重复链接按文件标识和 SHA-256 双重去重。
- `npx tsc --noEmit` 与 `npm run build` 通过；浏览器控制台无错误。
- 前端源码及打包产物未包含 Dify 密钥；密文和本机解密密钥权限均为 600；浏览器尝试读取均返回 403。
- 已从页面点击「下载图片 1」，文件保存到 `~/Downloads/product-1.png`，与服务端生成文件 SHA-256 一致。
- 已验证图片放大、参数切换、数量 1/4 边界及默认 2 张。也可双击项目根目录的 `启动商品图Agent.command` 启动本地服务。
