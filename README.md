# 声メモ（音声入力メモ）

思い立ったときにワンタップで話して、そのままメモとして保存する Web アプリ（PWA）です。
ファイルは `voice-memo/` にあります。

## 使い方

1. 大きなマイクボタンをタップして話す
2. もう一度タップするか、**話し終えて 8 秒無音**なら自動で保存
3. 保存したメモはコピー・共有・編集・削除・検索ができ、「書き出し」で全件を .txt にできます

- メモは端末のブラウザ内（localStorage）に保存されます。サーバーには送りません
- 録音中は画面がスリープしないようにしています（対応端末のみ）
- 途中でアプリを閉じても、それまでに話した内容は保存されます
- `?autostart=1` を付けた URL で開くと、開いた瞬間に録音を始めます

## スマホで使うには（HTTPS が必要）

マイクを使うので HTTPS で公開する必要があります。いちばん簡単なのは GitHub Pages です。

1. GitHub のリポジトリで Settings → Pages → Branch を選んで保存
2. `https://<ユーザー名>.github.io/<リポジトリ名>/voice-memo/` を開く
3. iPhone は Safari の共有 →「ホーム画面に追加」、Android は Chrome のメニュー →「ホーム画面に追加」

対応ブラウザ: iPhone は Safari、Android は Chrome（音声認識 API を使います）。

## ローカルで試す

```sh
cd voice-memo && python3 -m http.server 8000
# http://localhost:8000 を開く
```
