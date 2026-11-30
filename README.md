# モンスタータッグ Web版

アーティファクト版と同一内容を目指した単体Web版。構成：

- `index.html` — 本体（画面・バトル・ガチャ・合成・その他）
- `data.js` — 全141体のモンスターデータ＋Sランク合成レシピ11種
- `online.js` — Firebase接続（ログイン／クラウド保存／オンライン対戦・協力ボス／交換の送受信）
- `assets/` — モンスター画像141枚

## 公開手順（LIVIAと同じ流れ）

1. Firebaseプロジェクトを新規作成（例：monster-tag）
2. Authentication → Googleログインを有効化
3. Firestore Database を作成（ルールは本人のみ読み書き＋rooms/trades/playersは参加者向け設定を別途案内）
4. プロジェクト設定 → ウェブアプリ追加 → firebaseConfig をコピー
5. `online.js` の先頭 `const FIREBASE_CONFIG = null;` を、コピーした設定オブジェクトに置き換える
6. GitHubに新規リポジトリを作り、このフォルダの中身を全部アップロード
7. VercelでそのリポジトリをImportしてデプロイ

Firebase未設定でも、ローカルプレイ（ステージバトル／パス＆プレイ／ガチャ／合成など）は全部動く。
