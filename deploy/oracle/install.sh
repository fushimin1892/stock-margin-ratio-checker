#!/bin/bash
# 信用残ウォッチの API を Oracle Cloud の仮想マシン（Ubuntu）に入れる。何度実行してもよい。
#   sudo bash deploy/oracle/install.sh
# 仮想マシンの外側（Oracle のセキュリティ・リストか NSG）でも 80 番と 443 番を開けておくこと。
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo 'sudo を付けて実行してください'; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=https://github.com/fushimin1892/stock-margin-ratio-checker.git
command -v git >/dev/null || apt-get install -y git

id kabu >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin kabu
id kabu-src >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin kabu-src
id caddy >/dev/null 2>&1 || useradd --system --home-dir /var/lib/caddy --shell /usr/sbin/nologin caddy
install -d -m 755 /usr/local/lib/kabu /etc/caddy /opt/kabu
install -d -m 700 -o caddy -g caddy /var/lib/caddy
install -m 755 "$HERE/kabu-deploy.sh" "$HERE/kabu-runtime.sh" /usr/local/lib/kabu/
/usr/local/lib/kabu/kabu-runtime.sh

if [ ! -d /opt/kabu/app/.git ]; then
  install -d -m 755 -o kabu-src -g kabu-src /opt/kabu/app
  runuser -u kabu-src -- git clone -q --depth 1 --branch main "$REPO" /opt/kabu/app
fi
install -m 644 "$HERE/Caddyfile" /etc/caddy/Caddyfile
/usr/local/bin/caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || { echo 'Caddyfile が正しくありません'; exit 1; }
install -m 644 "$HERE"/*.service "$HERE"/*.timer /etc/systemd/system/

# 仮想マシンの中の防火壁。REJECT の行より前に 80 と 443 を入れて保存する
for p in 80 443; do
  iptables -C INPUT -p tcp -m state --state NEW -m tcp --dport "$p" -j ACCEPT 2>/dev/null && continue
  n=$(iptables -L INPUT --line-numbers -n | awk '$2=="REJECT"{print $1; exit}')
  iptables -I INPUT ${n:-1} -p tcp -m state --state NEW -m tcp --dport "$p" -j ACCEPT
done
netfilter-persistent save >/dev/null

systemctl daemon-reload
systemctl enable -q kabu caddy kabu-deploy.timer kabu-runtime.timer
systemctl restart kabu caddy
systemctl start kabu-deploy.timer kabu-runtime.timer
sleep 3
systemctl is-active kabu caddy
