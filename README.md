# 映物 · 商品图 Agent

上传一张商品图，通过 Dify Chatflow 生成商品场景图。自研对话式界面，支持浏览器压缩、真实工作流进度、图片墙、放大和下载。

## 功能

- 7 种画幅：1:1、3:4、4:3、2:3、3:2、16:9、9:16。
- 两种都要 / 纯商品展示场景 / 人机交互场景。
- 每次 1–4 张，默认 2 张。
- 浏览器内压缩到 3 MB 以内，支持 HEIC 转换。
- 服务端代理 Dify，API Key 通过 AES-256-GCM 加密保存在本机，浏览器不接触密钥。
- 实时步骤、历史任务、刷新恢复及逐张下载。

## 启动

需要 Node.js 22.13 或更新版本。

```sh
cd product-image-agent
npm install
npm run setup:key
npm run dev
```

按提示输入自己的 Dify Chatflow 应用密钥，然后访问 http://127.0.0.1:5173 。密钥、任务记录、生成图、依赖和构建产物不提交到仓库。

完成依赖和密钥配置后，macOS 也可以双击根目录的 `启动商品图Agent.command`。

## 项目结构

- `product-image-agent/`：页面、服务端及完整说明。
- `full-boots-2.png`：本地验收使用的商品原图。
- `启动商品图Agent.command`：macOS 本地启动脚本。

更多信息见 [项目说明与验收记录](product-image-agent/README.md)。本项目目前仅提供本地运行方案。
