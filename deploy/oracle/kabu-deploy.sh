#!/bin/bash
# GitHub の main を取り込む（kabu-deploy.timer から 10 分ごと）。
# - 取り込むのは専用の利用者 kabu-src。root で動かすのはサービスの再起動だけで、リポジトリの中のものは root で実行しない
# - データだけの更新なら再起動しない。プログラムが変わったら再起動し、動かなければ前の版に戻す
set -euo pipefail
APP=/opt/kabu/app
STATE=/var/lib/kabu-deploy
g() { runuser -u kabu-src -- git -C "$APP" "$@"; }
healthy() {
  for _ in $(seq 1 20); do
    [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' 'http://127.0.0.1:3690/api/margin?code=x')" = 400 ] && return 0
    sleep 1
  done
  return 1
}
mkdir -p "$STATE"
g fetch -q --depth 1 origin main
old=$(g rev-parse HEAD)
new=$(g rev-parse FETCH_HEAD)
[ "$old" = "$new" ] && exit 0
[ "$(cat "$STATE/bad" 2>/dev/null || true)" = "$new" ] && exit 0
changed=1
g diff --quiet "$old" "$new" -- server.js api lib package.json && changed=0
g reset -q --hard "$new"
if [ "$changed" = 1 ]; then
  systemctl restart kabu
  if ! healthy; then
    g reset -q --hard "$old"
    systemctl restart kabu
    echo "$new" > "$STATE/bad"
    echo "kabu-deploy: ${new:0:7} では動かなかったので ${old:0:7} に戻しました"
    exit 1
  fi
fi
echo "kabu-deploy: ${old:0:7} → ${new:0:7}"
