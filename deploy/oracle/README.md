# API を Oracle Cloud で動かす

信用残・株価・検索・アカウントの API（`server.js`）を、Oracle Cloud の仮想マシン（Ubuntu）で動かします。画面は GitHub Pages のままです。

- 公開 URL: `https://kabu.129-221-221-244.sslip.io/api/...`（名前の中の数字は仮想マシンの IP。**IP が変わったら** `Caddyfile`・`js/config.js`・`index.html`（CSP と preconnect）を直す）
- 入れ方: 仮想マシンにこのフォルダを置き、`sudo bash install.sh`（何度実行してもよい）
- 反映: `main` に push すると 10 分以内に取り込む（`kabu-deploy.timer`）。動かなければ前の版に戻す
- **このフォルダのファイルだけは自動で反映されない**。変えたら仮想マシンで `install.sh` をもう一度実行する
- 取り込んだ版: `https://kabu.129-221-221-244.sslip.io/version.json` が GitHub の `version.json` と同じなら最新
- 部品: Node.js と Caddy は週 1 回、公式の配布から更新する（`kabu-runtime.timer`）
- 様子を見る: `systemctl status kabu caddy`、`journalctl -u kabu -u kabu-deploy -n 50`
- アカウント機能は、保存先（`KV_REST_API_*`）を設定していないので無効（画面にも出ない）

以前の公開先の `kabu-shinyo-checker.pages.dev`（古い写し）は 2026-12-17 に削除しました。画面の公開先は GitHub Pages だけです。
