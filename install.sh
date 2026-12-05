#!/bin/sh
# 交接单 · 一键安装（macOS / Linux）
#
#   curl -fsSL https://raw.githubusercontent.com/jaydenxig/ai-handoff/main/install.sh | sh
#
# 可选参数（加在 sh 后面：| sh -s -- --no-mcp）：
#   --no-mcp        不接入 AI 桌面软件 / 编程工具
#   --no-autostart  不设开机自启
#   --no-open       装完不自动打开档案柜
#   --en            界面用英文
#
# 会做的事：
#   1. 没有 Node.js 18+ 就下载一份便携版放进 ~/.ai-handoff/node（不改系统）
#   2. 程序放进 ~/.ai-handoff/app，命令 handoff 放进 ~/.local/bin
#   3. 运行 handoff setup：开机自启、接入已装的 AI 软件（改之前先备份）、打开档案柜
# 档案放在 ~/AI-Handoff，卸载（handoff uninstall）时默认保留。

set -eu

REPO="${HANDOFF_REPO:-jaydenxig/ai-handoff}"
BRANCH="${HANDOFF_BRANCH:-main}"
APP_HOME="${HANDOFF_APP_HOME:-$HOME/.ai-handoff}"
NODE_LINE="${HANDOFF_NODE_LINE:-24}"

say() { printf '%s\n' "$*"; }
die() { printf '✗ %s\n' "$*" >&2; exit 1; }

fetch() { # fetch URL OUT
  if command -v curl >/dev/null 2>&1; then curl -fsSL --retry 2 --connect-timeout 15 -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then wget -q -T 15 -O "$2" "$1"
  else die "需要 curl 或 wget"; fi
}

sha256() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1
  else sha256sum "$1" | cut -d' ' -f1; fi
}

TMP="$(mktemp -d 2>/dev/null || mktemp -d -t ai-handoff)"
trap 'rm -rf "$TMP"' EXIT INT TERM

say ""
say "交接单 · 安装中……"

# ---------- 1. Node.js ----------
NODE=""
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [ "${major:-0}" -ge 18 ] 2>/dev/null; then NODE="$(command -v node)"; fi
fi
if [ -z "$NODE" ] && [ -x "$APP_HOME/node/bin/node" ]; then NODE="$APP_HOME/node/bin/node"; fi
if [ -z "$NODE" ]; then
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) die "暂不支持这个系统：$(uname -s)（Windows 请用 install.ps1）" ;;
  esac
  case "$(uname -m)" in
    arm64 | aarch64) arch=arm64 ;;
    x86_64 | amd64) arch=x64 ;;
    *) die "暂不支持这个 CPU：$(uname -m)" ;;
  esac
  say "· 没找到 Node.js 18+，下载一份便携版（只放在 ${APP_HOME}/node，不改系统）"
  got=""
  for base in "https://nodejs.org/dist" "https://npmmirror.com/mirrors/node"; do
    if fetch "$base/latest-v$NODE_LINE.x/SHASUMS256.txt" "$TMP/sums" 2>/dev/null; then
      file="$(grep " node-v[0-9.]*-$os-$arch.tar.gz\$" "$TMP/sums" | awk '{print $2}' | head -1)"
      want="$(grep " node-v[0-9.]*-$os-$arch.tar.gz\$" "$TMP/sums" | awk '{print $1}' | head -1)"
      if [ -n "$file" ] && fetch "$base/latest-v$NODE_LINE.x/$file" "$TMP/node.tgz" 2>/dev/null; then
        if [ "$(sha256 "$TMP/node.tgz")" = "$want" ]; then got=1; break; fi
        say "  校验没通过，换个下载源再试"
      fi
    fi
  done
  [ -n "$got" ] || die "Node.js 下载失败。可以先装 Node.js（https://nodejs.org 或 https://npmmirror.com/mirrors/node）再运行一次"
  mkdir -p "$TMP/node" && tar -xzf "$TMP/node.tgz" -C "$TMP/node" --strip-components 1
  rm -rf "$APP_HOME/node" && mkdir -p "$APP_HOME" && mv "$TMP/node" "$APP_HOME/node"
  NODE="$APP_HOME/node/bin/node"
fi
say "· Node.js：${NODE}（$("${NODE}" -v)）"

# ---------- 2. 程序本身 ----------
SRC=""
case "$0" in
  */install.sh | install.sh)
    d="$(cd "$(dirname "$0")" 2>/dev/null && pwd || true)"
    if [ -n "$d" ] && [ -f "$d/core/cli.mjs" ] && [ -f "$d/extension/manifest.json" ]; then SRC="$d"; fi ;;
esac
if [ -z "$SRC" ]; then
  say "· 下载程序：github.com/$REPO"
  fetch "https://codeload.github.com/$REPO/tar.gz/refs/heads/$BRANCH" "$TMP/app.tgz" ||
    fetch "https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz" "$TMP/app.tgz" ||
    die "下载失败（GitHub 连不上？）。可以在网页上下载 zip，解压后在文件夹里运行 sh install.sh"
  mkdir -p "$TMP/src" && tar -xzf "$TMP/app.tgz" -C "$TMP/src" --strip-components 1
  SRC="$TMP/src"
fi
[ -f "$SRC/core/cli.mjs" ] || die "安装包不完整：缺 core/cli.mjs"

mkdir -p "$APP_HOME/bin"
rm -rf "$APP_HOME/app.new"
mkdir -p "$APP_HOME/app.new"
for item in core extension install.sh install.ps1 package.json README.md README.en.md LICENSE INSTALL_FOR_AI.md PRIVACY.md docs; do
  if [ -e "$SRC/$item" ]; then cp -R "$SRC/$item" "$APP_HOME/app.new/"; fi
done
rm -rf "$APP_HOME/app.new/core/test"
if [ "$SRC" = "$APP_HOME/app" ]; then
  rm -rf "$APP_HOME/app.new"
else
  rm -rf "$APP_HOME/app.old"
  if [ -d "$APP_HOME/app" ]; then mv "$APP_HOME/app" "$APP_HOME/app.old"; fi
  mv "$APP_HOME/app.new" "$APP_HOME/app"
  rm -rf "$APP_HOME/app.old"
fi

cat >"$APP_HOME/bin/handoff" <<EOF
#!/bin/sh
exec "$NODE" "$APP_HOME/app/core/cli.mjs" "\$@"
EOF
chmod +x "$APP_HOME/bin/handoff"

mkdir -p "$HOME/.local/bin"
ln -sf "$APP_HOME/bin/handoff" "$HOME/.local/bin/handoff"
say "· 程序：$APP_HOME/app"

# ---------- 3. 收尾 ----------
"$APP_HOME/bin/handoff" setup "$@"

case ":$PATH:" in
  *":$HOME/.local/bin:"*) ;;
  *) say "提示：命令 handoff 在 ~/.local/bin 里，这个文件夹不在你的 PATH 中。"
     say "      可以直接用完整路径：$APP_HOME/bin/handoff" ;;
esac
