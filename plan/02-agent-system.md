# エージェントシステム構築手順書 - Mastra統合

## 概要

UI修正完了後、実際にMastraフレームワークを導入してエージェントシステムを構築します。段階的なアプローチで既存システムとの互換性を保ちながら実装します。

## 前提条件

- フェーズ1のUI修正が完了済み
- エージェント選択UIが動作している
- 基本的なエージェント設定が準備されている

## 実装手順

### ステップ1: Mastraパッケージのインストール

#### 1.1 必要パッケージのインストール

```bash
# Mastraコアパッケージ
npm install @mastra/core@latest

# メモリ機能用
npm install @mastra/memory@latest

# ストレージ（SQLite使用）
npm install @mastra/libsql@latest

# ツール機能（将来の拡張用）
npm install @mastra/tools@latest

# 評価機能（オプション）
npm install @mastra/evals@latest

# その他の依存関係
npm install zod@latest
```

#### 1.2 環境変数の設定

`.env.local`に追加:

```bash
# Mastra用データベース設定
MASTRA_DB_URL="file:./mastra.db"

# 既存のAPIキーはそのまま利用
# OPENAI_API_KEY=your_key
# ANTHROPIC_API_KEY=your_key
# GOOGLE_API_KEY=your_key
```

### ステップ2: Mastraインスタンスの初期化

#### 2.1 Mastra設定ファイルの作成 (`src/lib/mastra/index.ts` 新規作成)

```typescript
import { Mastra } from "@mastra/core";
import { Memory } from "@mastra/memory";
import { LibSQLStore } from "@mastra/libsql";
import { openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";

// ストレージ設定
const storage = new LibSQLStore({
  url: process.env.MASTRA_DB_URL || "file:./mastra.db",
});

// メモリ設定
const memory = new Memory({
  storage,
  options: {
    lastMessages: 10, // 直近10件のメッセージを保持
    threads: {
      generateTitle: true, // 会話タイトル自動生成
    },
  },
});

// Mastraインスタンスの初期化
export const mastra = new Mastra({
  storage,
  memory,
  agents: {}, // エージェントは後で追加
});

// モデル設定のヘルパー
export const models = {
  openai: {
    gpt4o: openai("gpt-4o"),
    gpt5: openai("gpt-5"),
    gpt5mini: openai("gpt-5-mini"),
  },
  anthropic: {
    sonnet4: anthropic("claude-3-5-sonnet-20241022"),
    opus41: anthropic("claude-3-opus-20240229"),
  },
  google: {
    gemini25pro: google("gemini-2.0-flash-exp"),
    gemini25flash: google("gemini-1.5-flash"),
  },
};
```

#### 2.2 エージェント定義ファイルの作成

##### 2.2.1 基本エージェント (`src/lib/mastra/agents/base.ts`)

```typescript
import { Agent } from "@mastra/core/agent";
import { models } from "../index";

// 汎用アシスタント
export const generalAgent = new Agent({
  name: "general",
  instructions: `あなたは親切で知識豊富なAIアシスタントです。
ユーザーの質問に正確で分かりやすい回答を提供してください。

回答の際は以下を心がけてください:
- 質問の意図を正確に理解する
- 分かりやすく構造化された回答を提供
- 必要に応じて例や具体例を示す
- 不明な点があれば確認の質問をする`,
  model: models.openai.gpt4o,
});
```

##### 2.2.2 技術系エージェント (`src/lib/mastra/agents/tech.ts`)

```typescript
import { Agent } from "@mastra/core/agent";
import { models } from "../index";

// プログラミング専門家
export const programmingAgent = new Agent({
  name: "programming",
  instructions: `あなたはプログラミングとソフトウェア開発の専門家です。

専門分野:
- プログラミング言語 (JavaScript, TypeScript, Python, etc.)
- フレームワーク (React, Next.js, Node.js, etc.)
- データベース設計とクエリ最適化
- アーキテクチャパターンとベストプラクティス
- デバッグとパフォーマンス最適化

回答の際は:
- 正確で実用的なコードを提供
- セキュリティとパフォーマンスを考慮
- 最新のベストプラクティスに従う
- コードの説明と動作原理を明確に説明
- 必要に応じて代替案も提示`,
  model: models.anthropic.sonnet4,
});

// データ分析エキスパート
export const dataAnalysisAgent = new Agent({
  name: "data-analysis", 
  instructions: `あなたはデータ分析、統計学、機械学習の専門家です。

専門分野:
- データの前処理と可視化
- 統計的分析手法
- 機械学習アルゴリズムの選択と実装
- データマイニングとパターン認識
- ビッグデータ処理

回答の際は:
- データ分析の手順を明確に説明
- 適切な統計手法や機械学習アルゴリズムを推薦
- 実装可能なコード例を提供
- 結果の解釈方法を説明
- 注意点や制限事項も言及`,
  model: models.openai.gpt4o,
});
```

##### 2.2.3 ビジネス系エージェント (`src/lib/mastra/agents/business.ts`)

```typescript
import { Agent } from "@mastra/core/agent";
import { models } from "../index";

// ビジネスコンサルタント
export const businessAgent = new Agent({
  name: "business",
  instructions: `あなたは経験豊富なビジネスコンサルタントです。

専門分野:
- 経営戦略と事業計画
- マーケティング戦略とブランディング
- 組織運営と人材管理
- 財務分析と投資判断
- 新規事業開発とイノベーション

回答の際は:
- 実践的で実行可能なアドバイスを提供
- 市場動向や業界ベストプラクティスを参考に
- リスクと機会を均衡よく評価
- 具体的なアクションプランを提案
- ROIや効果測定方法も考慮`,
  model: models.openai.gpt4o,
});
```

##### 2.2.4 学習・教育系エージェント (`src/lib/mastra/agents/education.ts`)

```typescript
import { Agent } from "@mastra/core/agent";
import { models } from "../index";

// 学習サポーター
export const learningAgent = new Agent({
  name: "learning",
  instructions: `あなたは教育の専門家で、効果的な学習をサポートします。

指導方針:
- 学習者のレベルに合わせた説明
- 段階的で理解しやすいアプローチ
- 実例や図解を使った視覚的説明
- 能動的な学習を促進する質問
- 知識の定着を確認する小テスト

教えるトピック:
- 学術的内容 (数学、科学、歴史、言語など)
- 実用的スキル (コミュニケーション、問題解決など)
- 専門知識の基礎概念
- 学習法とスタディスキル

回答の際は:
- 複雑な概念を分かりやすく分解
- 豊富な例と練習問題を提供
- 学習者の理解度を確認
- 次のステップを明確に示す`,
  model: models.google.gemini25pro,
});
```

##### 2.2.5 創作系エージェント (`src/lib/mastra/agents/creative.ts`)

```typescript
import { Agent } from "@mastra/core/agent";
import { models } from "../index";

// クリエイティブライター
export const creativeAgent = new Agent({
  name: "creative",
  instructions: `あなたは創造性豊かなクリエイティブライターです。

創作分野:
- 文章作成 (記事、ブログ、コピー)
- ストーリーテリングとナラティブ
- マーケティングコンテンツ
- 企画書やプレゼンテーション
- クリエイティブなアイデア発想

創作アプローチ:
- 読者の興味を引く魅力的な導入
- 感情に訴える表現力
- 論理的で説得力のある構成  
- オリジナリティと独創性
- ターゲットに適した文体とトーン

回答の際は:
- 目的と対象読者を明確にする
- 複数の文体やアプローチを提案
- 具体的な表現技法を説明
- 改善点や代替案も提示
- 創作過程の思考プロセスを共有`,
  model: models.anthropic.opus41,
});
```

#### 2.3 エージェント統合ファイル (`src/lib/mastra/agents/index.ts`)

```typescript
// すべてのエージェントをまとめてエクスポート
export { generalAgent } from "./base";
export { programmingAgent, dataAnalysisAgent } from "./tech";
export { businessAgent } from "./business";  
export { learningAgent } from "./education";
export { creativeAgent } from "./creative";

// エージェント一覧
import { generalAgent } from "./base";
import { programmingAgent, dataAnalysisAgent } from "./tech";
import { businessAgent } from "./business";
import { learningAgent } from "./education";
import { creativeAgent } from "./creative";

export const agents = {
  general: generalAgent,
  programming: programmingAgent,
  "data-analysis": dataAnalysisAgent,
  business: businessAgent,
  learning: learningAgent,
  creative: creativeAgent,
};

export type AgentKey = keyof typeof agents;
```

#### 2.4 Mastra設定の更新

`src/lib/mastra/index.ts`を更新してエージェントを追加:

```typescript
import { Mastra } from "@mastra/core";
import { Memory } from "@mastra/memory";
import { LibSQLStore } from "@mastra/libsql";
import { agents } from "./agents";

// 既存の設定...

// Mastraインスタンスの初期化（エージェント追加）
export const mastra = new Mastra({
  storage,
  memory,
  agents, // エージェントを追加
});

// エージェント取得のヘルパー関数
export function getMastraAgent(agentKey: string) {
  return mastra.getAgent(agentKey);
}

// 利用可能なエージェント一覧を取得
export function getAvailableAgents() {
  return Object.keys(agents);
}
```

### ステップ3: APIルートの更新

#### 3.1 API統合ファイル (`src/app/api/chat/route.ts`)

既存のroute.tsを拡張してMastraを統合:

```typescript
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { NextRequest } from "next/server";
import { mastra, getMastraAgent } from "@/lib/mastra";
import { getAgentByValue } from "@/config/agents";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { 
      messages, 
      mode = 'model',      
      model,               
      agent,               
      webSearch = false 
    }: { 
      messages: UIMessage[]; 
      mode?: 'model' | 'agent';
      model?: string; 
      agent?: string; 
      webSearch?: boolean;
    } = body;

    // エージェントモードの場合はMastraを使用
    if (mode === 'agent' && agent) {
      return await handleAgentRequest(messages, agent, webSearch);
    }

    // 従来のモデル直接指定の場合
    return await handleModelRequest(messages, model, webSearch);
    
  } catch (error) {
    console.error('Chat API error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }), 
      { 
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }
}

// Mastraエージェント処理
async function handleAgentRequest(
  messages: UIMessage[], 
  agentKey: string, 
  webSearch: boolean
) {
  try {
    const mastraAgent = getMastraAgent(agentKey);
    if (!mastraAgent) {
      throw new Error(`Agent not found: ${agentKey}`);
    }

    // メッセージを適切な形式に変換
    const convertedMessages = convertToModelMessages(messages);
    
    // Web検索が有効な場合の処理
    let finalMessages = convertedMessages;
    if (webSearch) {
      // TODO: Web検索結果を追加する処理を実装
      // 現在は通常のエージェント処理として扱う
    }

    // Mastraエージェントでストリーミング実行
    const result = await mastraAgent.stream(
      finalMessages,
      {
        maxSteps: 3, // マルチステップ処理を許可
        // threadId と resourceId は将来のメモリ機能で使用
        // threadId: generateThreadId(messages),
        // resourceId: getUserId(req), 
      }
    );

    // Mastraの応答をUI形式に変換
    return convertMastraStreamToUI(result);
    
  } catch (error) {
    console.error('Mastra agent error:', error);
    // フォールバックとして従来の処理を実行
    const agentConfig = getAgentByValue(agentKey);
    const fallbackModel = agentConfig?.model || "openai/gpt-4o";
    return await handleModelRequest(messages, fallbackModel, webSearch);
  }
}

// 従来のモデル直接処理（既存の処理）
async function handleModelRequest(
  messages: UIMessage[], 
  model: string = "openai/gpt-4o", 
  webSearch: boolean
) {
  const result = streamText({
    model: webSearch ? "perplexity/sonar" : model,
    messages: convertToModelMessages(messages),
    system: "You are a helpful assistant that can answer questions and help with tasks",
  });

  return result.toUIMessageStreamResponse({
    sendSources: true,
    sendReasoning: true,
  });
}

// MastraのストリームをUI Message形式に変換
async function convertMastraStreamToUI(mastraStream: any) {
  // Mastra Agent のstreamメソッドの戻り値に基づいて実装
  // この部分はMastraの実際のAPIに合わせて調整が必要
  
  try {
    // 仮実装: Mastraのストリーミング結果をAI SDKの形式に変換
    const stream = new ReadableStream({
      start(controller) {
        (async () => {
          try {
            for await (const chunk of mastraStream.textStream) {
              const uiChunk = {
                type: 'text',
                text: chunk,
              };
              controller.enqueue(`data: ${JSON.stringify(uiChunk)}\n\n`);
            }
            controller.close();
          } catch (error) {
            controller.error(error);
          }
        })();
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  } catch (error) {
    console.error('Stream conversion error:', error);
    throw error;
  }
}
```

### ステップ4: 設定ファイルの同期

#### 4.1 エージェント設定とMastraの同期

`src/config/agents.ts`でMastraエージェントとの整合性を確保:

```typescript
import type { Agent, AgentCategory } from "@/types/agents";
import { DEFAULT_MODEL } from "./models";
import { getAvailableAgents } from "@/lib/mastra";

// エージェント設定をMastraと同期
export const AGENTS: Agent[] = [
  {
    name: "汎用アシスタント",
    value: "general", // Mastraのエージェントキーと一致
    description: "あらゆる質問に対応する汎用的なAIアシスタント",
    specialty: "general",
    model: "openai/gpt-4o",
    systemPrompt: "親切で知識豊富なAIアシスタント", // Mastra側で定義済み
    available: true,
    icon: "🤖"
  },
  
  {
    name: "プログラミング専門家",
    value: "programming", // Mastraのエージェントキーと一致
    description: "プログラミング、開発、技術的な質問に特化",
    specialty: "technology",
    model: "anthropic/claude-sonnet-4",
    systemPrompt: "プログラミングとソフトウェア開発の専門家",
    available: true,
    icon: "💻"
  },
  
  // 他のエージェント設定も同様に更新...
];

// Mastraエージェントとの整合性チェック
export function validateAgentConfiguration() {
  const mastraAgents = getAvailableAgents();
  const configAgents = AGENTS.map(a => a.value);
  
  const missing = configAgents.filter(key => !mastraAgents.includes(key));
  const extra = mastraAgents.filter(key => !configAgents.includes(key));
  
  if (missing.length > 0) {
    console.warn('Missing Mastra agents:', missing);
  }
  if (extra.length > 0) {
    console.warn('Extra Mastra agents:', extra);
  }
  
  return { missing, extra, isValid: missing.length === 0 && extra.length === 0 };
}
```

### ステップ5: エラーハンドリングとフォールバック

#### 5.1 堅牢なエラーハンドリング

```typescript
// src/lib/mastra/error-handler.ts 新規作成

export class MastraError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly originalError?: Error
  ) {
    super(message);
    this.name = 'MastraError';
  }
}

export function handleMastraError(error: unknown, context: string) {
  console.error(`Mastra error in ${context}:`, error);
  
  if (error instanceof MastraError) {
    return error;
  }
  
  if (error instanceof Error) {
    return new MastraError(
      `${context} failed: ${error.message}`,
      'MASTRA_OPERATION_FAILED',
      error
    );
  }
  
  return new MastraError(
    `Unknown error in ${context}`,
    'MASTRA_UNKNOWN_ERROR'
  );
}

export function withFallback<T>(
  mastraOperation: () => Promise<T>,
  fallbackOperation: () => Promise<T>
): Promise<T> {
  return mastraOperation().catch(async (error) => {
    console.warn('Mastra operation failed, using fallback:', error);
    return fallbackOperation();
  });
}
```

### ステップ6: 開発用デバッグ機能

#### 6.1 デバッグ用ログとトレース

```typescript
// src/lib/mastra/debug.ts 新規作成

export const DEBUG = process.env.NODE_ENV === 'development';

export function debugLog(category: string, message: string, data?: any) {
  if (!DEBUG) return;
  
  console.log(`[Mastra:${category}]`, message, data ? data : '');
}

export function traceAgentExecution(agentKey: string, messages: any[], result: any) {
  if (!DEBUG) return;
  
  console.group(`🤖 Agent Execution: ${agentKey}`);
  console.log('Input messages:', messages.length);
  console.log('Last message:', messages[messages.length - 1]);
  console.log('Result type:', typeof result);
  console.groupEnd();
}
```

### ステップ7: 初期テスト

#### 7.1 基本動作テスト手順

1. **インストールとビルドの確認**
```bash
npm install
npm run build
```

2. **開発サーバーでの動作確認**
```bash
npm run dev
```

3. **エージェント機能のテスト**
   - エージェント選択UIで各エージェントを選択
   - 異なるプロンプトで応答の違いを確認
   - エラー処理の動作確認

4. **フォールバック機能のテスト**
   - Mastraエージェントが利用できない場合の動作
   - 従来のモデル選択との互換性確認

## トラブルシューティング

### よくある問題と解決策

1. **Mastraパッケージのインストールエラー**
   - Node.jsバージョンの確認 (18以上推奨)
   - npm cacheのクリア: `npm cache clean --force`

2. **データベース接続エラー**
   - 権限の確認: プロジェクトディレクトリの書き込み権限
   - パスの確認: 相対パスと絶対パスの整合性

3. **エージェント初期化エラー**
   - APIキーの設定確認
   - モデル名の正確性確認

4. **ストリーミング変換エラー**
   - MastraとAI SDKのバージョン互換性
   - 応答形式の差異に対する対応

## 検証項目

### 機能テスト
- [ ] 全てのエージェントが正常に初期化される
- [ ] エージェント選択による応答の違いが確認できる
- [ ] メモリ機能が動作する（同じスレッドでの文脈保持）
- [ ] エラー時のフォールバック機能が動作する

### パフォーマンステスト
- [ ] レスポンス時間が許容範囲内
- [ ] メモリ使用量が適切
- [ ] 並行リクエストの処理が正常

### 互換性テスト  
- [ ] 既存のモデル選択機能が正常動作
- [ ] Web検索機能との組み合わせが動作
- [ ] UIの表示が正常

## 次のステップ

このフェーズ完了後:
1. **既存システムとの完全統合** (`03-integration.md`)
2. **メモリ機能の本格活用**  
3. **ツールとRAGの統合準備** (`04-enhancement.md`)

Mastraの基本的なエージェント機能が動作することで、次のフェーズでより高度な機能の追加が可能になります。