# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

Next.js 15とAI SDKを使用したAIチャットボットアプリケーション。複数のAIプロバイダー（OpenAI、Anthropic、Google、Deepseek）に対応し、WebSearchやReasoning機能を持つ。

## 開発コマンド

```bash
# 開発サーバー起動（Turbopack使用）
npm run dev

# 本番ビルド
npm run build

# ビルド後のアプリ起動
npm start

# コード品質チェック（リント + フォーマット）
npm run check

# リント実行
npm run lint

# リント自動修正
npm run lint:fix

# フォーマット確認
npm run format

# フォーマット適用
npm run format:write
```

## アーキテクチャ

### フロントエンド構成
- **ページ**: `/src/app/page.tsx` - メインのチャットインターフェース
- **APIルート**: `/src/app/api/chat/route.ts` - AI SDK streamTextを使用したチャット処理
- **AI要素コンポーネント**: `/src/components/ai-elements/` - チャット専用のUI要素
  - `conversation.tsx` - チャット画面のレイアウト
  - `message.tsx` - メッセージ表示
  - `prompt-input.tsx` - 入力フォーム
  - `reasoning.tsx` - AI推論プロセス表示
  - `response.tsx` - AI回答表示
  - `source.tsx` - 情報源表示
- **UI コンポーネント**: `/src/components/ui/` - 汎用UIコンポーネント（shadcn/ui）

### 設定・型定義
- **モデル設定**: `/src/config/models.ts` - 利用可能なAIモデルの一元管理
- **型定義**: `/src/types/models.ts` - AIModel, AIModelCategoryの型定義
- **定数**: `/src/config/constants.ts` - アプリケーション定数

### 主要機能
1. **マルチモデル対応**: OpenAI, Anthropic, Google, Deepseekのモデルを切り替え可能
2. **Web検索**: Perplexityを使用したWeb検索機能
3. **Reasoning表示**: AI推論プロセスの可視化
4. **情報源表示**: 回答の根拠となる情報源の表示
5. **ストリーミング**: リアルタイムでの回答生成

## コード規約

- **リンター**: Biome使用、2スペースインデント、120文字幅
- **インポート**: 型インポートは`import type`を使用
- **quotes**: ダブルクオート、セミコロン必須
- **ファイル命名**: kebab-case（コンポーネントファイル名）

## 新機能追加時の注意点

1. **モデル追加**: `/src/config/models.ts`のAI_MODELSに追加
2. **AI要素コンポーネント**: shadcn/uiのパターンに従い、forwardRefとVariantPropsを使用
3. **型安全性**: 厳密な型定義を維持
4. **レスポンシブ**: TailwindCSSでモバイル対応必須