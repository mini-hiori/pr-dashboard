# PR Dashboard

自分がAuthorのOpen PRを一覧・管理するローカルWebアプリです。

GitHub公式の `/pulls` ページと比較した主な差別化点：
- ルールベースの**重要度スコア**で自動ソート（新しいPRほど高スコア、バグ修正・放置PRは調整）
- PR一覧画面から直接 **Draft切替・Close** が可能（個別ページを開く必要なし）
- **レビュー承認状況**をバッジで一覧表示

## 機能

- **重要度スコア自動計算**: 経過日数・ラベル・タイトルキーワード・変更規模などからスコア（1〜10）を算出し、PR取得時に自動ソート
- **リポジトリ別表示**: リポジトリごとに見出しで区切り、折りたたみ可能
- **レビュー状況バッジ**: Approved / 変更要求 / レビュー待ち を一目で確認
- **Draft切替**: GitHub GraphQL APIでOpen ↔ Draft をワンクリック切替
- **PRクローズ**: 確認ダイアログ付きでそのままClose可能
- **Draft表示切替**: Draft PRの表示・非表示をトグル
- **自動更新**: デフォルトON（1分間隔）、既存表示を崩さずバックグラウンドで更新

## 技術スタック

| レイヤー | 技術 |
|---|---|
| Backend | Python / FastAPI |
| Frontend | Vanilla HTML / CSS / JavaScript |
| GitHub認証 | gh CLI（PAT不要、`gh auth login` の認証情報を使用） |
| GitHub API | GraphQL API（PR取得 / レビュー状況 / Draft切替 / Close） |

外部サービスへの通信はGitHub APIのみです。LLM・クラウドサービスの依存はありません。

## セットアップ

**必要なもの**

- [uv](https://docs.astral.sh/uv/)（Python 環境・依存パッケージの管理に使用）
- [gh CLI](https://cli.github.com/)（`gh auth login` 済みであること）

> Python 本体や `pip` を事前に用意する必要はありません。Python 3.11+（`.python-version` で指定）が無ければ uv が自動で取得します。

```bash
git clone https://github.com/mini-hiori/pr-dashboard.git
cd pr-dashboard
uv sync
```

`uv sync` がプロジェクト専用の仮想環境（`.venv/`）を作成し、`pyproject.toml` / `uv.lock` の依存をその中だけにインストールします。システムや他プロジェクトの Python 環境には影響しません。

**起動**

```bash
uv run uvicorn main:app --reload
```

ブラウザで `http://localhost:8000` を開く。

> `uv run` は実行のたびに `.venv` の状態を `pyproject.toml` / `uv.lock` と同期してから起動するため、`uv sync` を省略してこのコマンドだけでも起動できます。

## 使い方

| 操作 | 方法 |
|---|---|
| PR一覧更新 | 「更新」ボタン、または自動更新（1分間隔・デフォルトON） |
| リポジトリ折りたたみ | リポジトリ名クリック、または「すべて折りたたむ」ボタン |
| Draft切替 | 各PRの「Draft化」/「公開に変更」ボタン |
| PRクローズ | 各PRの「Close」ボタン（確認ダイアログあり） |
| Draft表示切替 | 「Draft非表示」/「Draft表示」ボタン |

## 重要度スコアについて

LLMを使わずルールベースで算出します。PR取得のたびに自動計算・ソートされます。

| 要因 | 加減点 |
|---|---|
| 当日作成 | +2 |
| 1〜2日以内 | +1 |
| 8〜14日経過 | -1 |
| 15日以上経過 | -2 |
| Draft状態 | -3 |
| 重要ラベル（bug / security / critical 等） | +2.5 |
| 低優先ラベル（docs / chore / wip 等） | -1.5 |
| タイトルに緊急キーワード（fix / crash / revert 等） | +1 |
| 10ファイル以上 or 500行以上の変更 | +0.5 |
| 5件以上のコメント | +0.5 |

スコアにカーソルを当てると算出根拠がツールチップで表示されます。

## ライセンス

MIT
