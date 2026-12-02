#!/bin/zsh
cd "$(dirname "$0")/product-image-agent" || exit 1
printf '\n映物 · 商品图 Agent\n启动后请打开 http://127.0.0.1:5173\n按 Control+C 停止服务。\n\n'
agent_node="$(command -v node)"
if [[ -z "$agent_node" && -x "$HOME/.local/node-v26.14.0-darwin-arm64/bin/node" ]]; then
  agent_node="$HOME/.local/node-v26.14.0-darwin-arm64/bin/node"
fi
if [[ -z "$agent_node" ]]; then
  printf '请先安装 Node.js 22.13 或更新版本。\n'
  read -k 1
  exit 1
fi
"$agent_node" scripts/dev.mjs
