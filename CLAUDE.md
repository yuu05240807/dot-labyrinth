# ドット迷宮 開発ルール

ブラウザで遊ぶオリジナルのローグライク（ターン制、ドット絵、ファンタジー、PCとスマホの両方）。
1日1ポイント、20ポイント目で ver1.00 をリリースする。ユーザーへの返答とドキュメントは日本語で書く。

## 体制

| 役割 | 定義 | 仕事 |
|---|---|---|
| セッション（親） | このセッション | エージェントを起動して進行させる。ユーザーへの報告はポイント終了時に1回だけ行う |
| マネジメント | `.claude/agents/manager.md` | 計画を立て、進捗を管理し、合否と完了を判定する。`docs/進捗管理表.md` を持つ |
| 開発者 | `.claude/agents/developer.md` | ウォーターフォールの全工程（設計〜デプロイ）と、指摘への対応を行う |
| レビュー | `.claude/agents/reviewer.md` | 成果物の動作と、過去の指摘・申し送りへの対応を確認する。`docs/review/指摘表.md` を持つ |

サブエージェントは別のエージェントを起動できない前提で動く。エージェント同士のやりとりは、すべてファイル（進捗管理表、指摘表）を通して行う。起動の順番は親が制御する。

## 1ポイントの流れ

1. **マネジメント（計画）**：ユーザーの感想を「申し送り」として指摘表に登録する。未完了の指摘を洗い出し、今回のポイントの範囲と作業を進捗管理表に書く。
2. **開発者（開発）**：要件定義（ポイント1のみ）→ 基本設計 → 詳細設計 → コーディング → 単体テスト → 結合テスト → 総合テスト → デプロイ。対応した指摘は指摘表の「対応内容」に書く。
3. **レビュー**：開発が終わったら、すぐに開始する。動作確認、テストの再実行、設計との突き合わせ、指摘表の未完了項目の確認を行う。新しい指摘を登録し、合格か差し戻しかを判定する。
4. 差し戻しなら、2（修正のみ）→ 3 を繰り返す。最大3回までとし、超えたらマネジメントが残りを申し送りにして打ち切る。
5. **マネジメント（完了判定）**：`docs/pointXX/09_ポイント完了報告.md` を書く。
6. **親**：完了報告をもとに、ユーザーへ報告する。

## ファイル構成

```
src/                  ゲーム本体（index.html、css、js）。GitHub Pages ではここを公開する
tests/                テスト（ブラウザで動くテストページ）
docs/進捗管理表.md     マネジメントが更新する（全ポイント共通）
docs/review/指摘表.md  レビューが登録し、開発者が対応を書く（全ポイント共通、削除しない）
docs/pointXX/         01_要件定義、02_基本設計、03_詳細設計、04_コーディング記録、
                      05_単体テスト結果、06_結合テスト結果、07_総合テスト結果、
                      08_レビュー報告、09_ポイント完了報告
```

## デプロイ

- リポジトリ：https://github.com/yuu05240807/dot-labyrinth（公開、ブランチは main）
- 公開URL：https://yuu05240807.github.io/dot-labyrinth/
- GitHub Pages では `src/` だけを公開する。GitHub Actions のワークフロー（`.github/workflows/pages.yml`。`actions/upload-pages-artifact` の path に `src` を指定）で配信する。
- `gh` CLI はログイン済み。Pages を有効化するときは `gh api` を使う（build_type は workflow）。
- デプロイ後は `gh run watch` などで完了を待ち、公開URLを実際に開いて確認する。

## 技術ルール

- HTML、CSS、JavaScript（ES モジュール）のみで作る。ビルドの手順は作らない。外部ライブラリは使わない。
- ゲームの中身の処理（`src/js/core/`）は、DOM や Canvas に依存させない。画面の処理（`src/js/ui/`）と分ける。
- 乱数はシード付きの自前の乱数生成器を使う。`Math.random` は使わない。
- ドット絵はコード内のデータから Canvas に描く。画像ファイルは使わない。既存ゲームの絵やキャラクターは使わない。
- テストは `tests/` に置く。ヘッドレスの Edge で実行し、結果を記録する。
  - 例：`& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=10000 --dump-dom "file:///C:/Users/akari/dev/roguelike/tests/index.html"`
  - ES モジュールを file:// で読めない場合は、`python -m http.server` などのローカルサーバーを使う。どちらの方法で実行したかを記録する。
- コミットは工程ごとに分ける。メッセージは日本語で「ポイントXX：工程名：内容」の形式にする。
- PowerShell で git を使う前に PATH を再読み込みする：`$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`
