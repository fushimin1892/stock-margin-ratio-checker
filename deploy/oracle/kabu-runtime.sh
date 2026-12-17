#!/bin/bash
# Node.js 24 と Caddy を公式の配布から入れる・新しくする（kabu-runtime.timer から週 1 回）。
# 公式のハッシュで確かめてから置き換え、動かなければ前の版に戻す。
set -euo pipefail
case "$(uname -m)" in aarch64|arm64) A=arm64 ;; x86_64) A=x64 ;; *) echo '対応していない CPU です'; exit 1 ;; esac
CA=$A; [ "$A" = x64 ] && CA=amd64
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
get() { curl -fsSL --retry 3 --max-time 600 -o "$2" "$1"; }
installed() { systemctl is-enabled --quiet "$1" 2>/dev/null; }
api_ok() {
  for _ in $(seq 1 20); do
    [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' 'http://127.0.0.1:3690/api/margin?code=x')" = 400 ] && return 0
    sleep 1
  done
  return 1
}

# Node.js
base=https://nodejs.org/dist/latest-v24.x
get "$base/SHASUMS256.txt" "$tmp/node.sums"
f=$(grep -oE "node-v[0-9.]+-linux-$A\.tar\.xz" "$tmp/node.sums" | head -n1)
latest=$(sed -E 's/^node-(v[0-9.]+)-.*/\1/' <<<"$f")
if [ "$(/opt/node/bin/node -v 2>/dev/null || true)" != "$latest" ]; then
  get "$base/$f" "$tmp/$f"
  (cd "$tmp" && grep " $f\$" node.sums | sha256sum -c - >/dev/null)
  rm -rf /opt/node.new; mkdir /opt/node.new
  tar -xJf "$tmp/$f" -C /opt/node.new --strip-components=1 --no-same-owner
  [ "$(/opt/node.new/bin/node -v)" = "$latest" ]
  rm -rf /opt/node.prev
  if [ -d /opt/node ]; then mv /opt/node /opt/node.prev; fi
  mv /opt/node.new /opt/node
  ln -sfn /opt/node/bin/node /usr/local/bin/node
  if installed kabu; then
    systemctl restart kabu
    if ! api_ok; then
      rm -rf /opt/node; mv /opt/node.prev /opt/node; systemctl restart kabu
      echo "Node.js $latest では動かなかったので戻しました"; exit 1
    fi
  fi
  rm -rf /opt/node.prev
  echo "Node.js $latest"
fi

# Caddy
latest=$(curl -fsSL --max-time 60 https://api.github.com/repos/caddyserver/caddy/releases/latest | sed -n 's/.*"tag_name": *"v\([0-9.]*\)".*/\1/p' | head -n1)
[ -n "$latest" ]
if [ "$(/usr/local/bin/caddy version 2>/dev/null | sed -n 's/^v\([0-9.]*\).*/\1/p')" != "$latest" ]; then
  base=https://github.com/caddyserver/caddy/releases/download/v$latest
  f=caddy_${latest}_linux_$CA.tar.gz
  get "$base/$f" "$tmp/$f"
  get "$base/caddy_${latest}_checksums.txt" "$tmp/caddy.sums"
  (cd "$tmp" && grep "  $f\$" caddy.sums | sha512sum -c - >/dev/null)
  tar -xzf "$tmp/$f" -C "$tmp" caddy
  if installed caddy; then
    "$tmp/caddy" validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1
    cp /usr/local/bin/caddy /usr/local/bin/caddy.prev
  fi
  install -m 755 "$tmp/caddy" /usr/local/bin/caddy
  if installed caddy; then
    systemctl restart caddy; sleep 5
    if ! systemctl is-active --quiet caddy; then
      mv /usr/local/bin/caddy.prev /usr/local/bin/caddy; systemctl restart caddy
      echo "Caddy $latest では動かなかったので戻しました"; exit 1
    fi
    rm -f /usr/local/bin/caddy.prev
  fi
  echo "Caddy $latest"
fi
