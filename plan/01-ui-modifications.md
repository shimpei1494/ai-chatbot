# UI修正手順書 - エージェント選択機能の実装

## 概要

現在のモデル選択UIをエージェント選択機能に拡張する詳細手順書です。既存のPromptInputコンポーネントを活用し、最小限の変更でエージェント選択を実現します。

## 現在のUI構成分析

### 関連ファイル
```
src/
├── app/page.tsx                          # メイン画面（モデル選択状態管理）
├── components/ai-elements/prompt-input.tsx # 入力UI（モデル選択コンポーネント含む）
├── config/models.ts                      # モデル設定
└── types/models.ts                       # 型定義
```

### 現在の選択UI構造
```typescript
// page.tsx (行29, 113-129)
const [model, setModel] = useState<string>(DEFAULT_MODEL.value);

<PromptInputModelSelect onValueChange={(value) => setModel(value)} value={model}>
  <PromptInputModelSelectTrigger>
    <PromptInputModelSelectValue />
  </PromptInputModelSelectTrigger>
  <PromptInputModelSelectContent>
    {AVAILABLE_MODELS.map((aiModel) => (
      <PromptInputModelSelectItem key={aiModel.value} value={aiModel.value}>
        {aiModel.name}
      </PromptInputModelSelectItem>
    ))}
  </PromptInputModelSelectContent>
</PromptInputModelSelect>
```

## 実装手順

### ステップ1: エージェント型定義の拡張

#### 1.1 エージェント型定義を追加 (`src/types/agents.ts` 新規作成)

```typescript
/**
 * エージェントの設定に関する型定義
 */

export interface Agent {
  /** エージェントの表示名 */
  name: string;
  /** エージェントの識別子 */
  value: string;
  /** エージェントの説明 */
  description: string;
  /** 専門分野 */
  specialty: string;
  /** 使用するモデル */
  model: string;
  /** システムプロンプト */
  systemPrompt: string;
  /** 利用可能かどうか */
  available?: boolean;
  /** アイコン（オプション） */
  icon?: string;
}

export interface AgentCategory {
  /** カテゴリ名 */
  category: string;
  /** カテゴリに属するエージェント一覧 */
  agents: Agent[];
}

/** エージェント選択の状態 */
export interface AgentSelection {
  /** 選択されたエージェント */
  agent: string;
  /** Web検索の有効/無効 */
  webSearch: boolean;
  /** 使用するモデル（オプション） */
  model?: string;
}
```

#### 1.2 既存models.tsの型定義を拡張

```typescript
// src/types/models.ts に追加
export interface SelectionState {
  /** 選択モード: 'model' | 'agent' */
  mode: 'model' | 'agent';
  /** モデル選択時の値 */
  model?: string;
  /** エージェント選択時の値 */  
  agent?: string;
  /** Web検索の状態 */
  webSearch: boolean;
}
```

### ステップ2: エージェント設定ファイルの作成

#### 2.1 基本エージェント設定 (`src/config/agents.ts` 新規作成)

```typescript
import type { Agent, AgentCategory } from "@/types/agents";
import { DEFAULT_MODEL } from "./models";

/**
 * 利用可能なエージェント一覧
 */
export const AGENTS: Agent[] = [
  // 汎用エージェント
  {
    name: "汎用アシスタント",
    value: "general",
    description: "あらゆる質問に対応する汎用的なAIアシスタント",
    specialty: "general",
    model: DEFAULT_MODEL.value,
    systemPrompt: "あなたは親切で知識豊富なAIアシスタントです。ユーザーの質問に正確で分かりやすい回答を提供してください。",
    available: true,
    icon: "🤖"
  },
  
  // 技術系エージェント
  {
    name: "プログラミング専門家",
    value: "programming",
    description: "プログラミング、開発、技術的な質問に特化",
    specialty: "technology",
    model: "anthropic/claude-sonnet-4",
    systemPrompt: "あなたはプログラミングとソフトウェア開発の専門家です。コードの説明、デバッグ、設計パターン、ベストプラクティスについて詳しく回答してください。コード例は適切にフォーマットして提供してください。",
    available: true,
    icon: "💻"
  },
  
  {
    name: "データ分析エキスパート",
    value: "data-analysis",
    description: "データ分析、統計、機械学習に特化",
    specialty: "technology", 
    model: "openai/gpt-4o",
    systemPrompt: "あなたはデータ分析、統計学、機械学習の専門家です。データの解釈、統計的手法、ML アルゴリズムについて専門的で実践的なアドバイスを提供してください。",
    available: true,
    icon: "📊"
  },
  
  // ビジネス系エージェント
  {
    name: "ビジネスコンサルタント",
    value: "business",
    description: "経営戦略、マーケティング、ビジネス分析に特化",
    specialty: "business",
    model: "openai/gpt-4o",
    systemPrompt: "あなたは経験豊富なビジネスコンサルタントです。経営戦略、マーケティング、事業分析について実践的で戦略的なアドバイスを提供してください。",
    available: true,
    icon: "💼"
  },
  
  // 学習系エージェント
  {
    name: "学習サポーター",
    value: "learning",
    description: "教育、学習支援、解説に特化",
    specialty: "education",
    model: "google/gemini-2.5-pro",
    systemPrompt: "あなたは教育の専門家です。複雑な概念を分かりやすく説明し、段階的な学習をサポートしてください。例や図解を使って理解を促進してください。",
    available: true,
    icon: "📚"
  },
  
  // 創作系エージェント
  {
    name: "クリエイティブライター",
    value: "creative",
    description: "文章作成、創作、コンテンツ制作に特化", 
    specialty: "creative",
    model: "anthropic/claude-opus-4.1",
    systemPrompt: "あなたは創造性豊かなライターです。魅力的で読みやすい文章を作成し、創作やコンテンツ制作をサポートしてください。",
    available: true,
    icon: "✍️"
  }
];

/**
 * カテゴリ別にエージェントを分類
 */
export const AGENTS_BY_CATEGORY: AgentCategory[] = [
  {
    category: "汎用",
    agents: AGENTS.filter(agent => agent.specialty === "general")
  },
  {
    category: "技術・開発", 
    agents: AGENTS.filter(agent => agent.specialty === "technology")
  },
  {
    category: "ビジネス",
    agents: AGENTS.filter(agent => agent.specialty === "business")
  },
  {
    category: "学習・教育",
    agents: AGENTS.filter(agent => agent.specialty === "education") 
  },
  {
    category: "創作・文章",
    agents: AGENTS.filter(agent => agent.specialty === "creative")
  }
];

/**
 * 利用可能なエージェントのみをフィルタリング
 */
export const AVAILABLE_AGENTS = AGENTS.filter(agent => agent.available !== false);

/**
 * デフォルトで選択されるエージェント
 */
export const DEFAULT_AGENT = AGENTS[0];

/**
 * エージェント値から詳細情報を取得するヘルパー関数
 */
export function getAgentByValue(value: string): Agent | undefined {
  return AGENTS.find(agent => agent.value === value);
}

/**
 * 専門分野からエージェント一覧を取得するヘルパー関数
 */
export function getAgentsBySpecialty(specialty: string): Agent[] {
  return AGENTS.filter(agent => agent.specialty === specialty);
}
```

### ステップ3: UIコンポーネントの拡張

#### 3.1 PromptInputコンポーネントのエージェント対応

既存の`PromptInputModelSelect`系コンポーネントを再利用し、エージェント用の新しいコンポーネントを追加します。

`src/components/ai-elements/prompt-input.tsx`に以下を追加:

```typescript
// 既存のimportに追加
import type { Agent } from "@/types/agents";

// エージェント選択用のコンポーネント（ModelSelectと同じ構造）
export type PromptInputAgentSelectProps = ComponentProps<typeof Select>;
export const PromptInputAgentSelect = (props: PromptInputAgentSelectProps) => <Select {...props} />;

export type PromptInputAgentSelectTriggerProps = ComponentProps<typeof SelectTrigger>;
export const PromptInputAgentSelectTrigger = ({ className, ...props }: PromptInputAgentSelectTriggerProps) => (
  <SelectTrigger
    className={cn(
      "border-none bg-transparent font-medium text-muted-foreground shadow-none transition-colors",
      'hover:bg-accent hover:text-foreground [&[aria-expanded="true"]]:bg-accent [&[aria-expanded="true"]]:text-foreground',
      className,
    )}
    {...props}
  />
);

export type PromptInputAgentSelectContentProps = ComponentProps<typeof SelectContent>;
export const PromptInputAgentSelectContent = ({ className, ...props }: PromptInputAgentSelectContentProps) => (
  <SelectContent className={cn(className)} {...props} />
);

export type PromptInputAgentSelectItemProps = ComponentProps<typeof SelectItem> & {
  agent?: Agent;
};
export const PromptInputAgentSelectItem = ({ className, agent, children, ...props }: PromptInputAgentSelectItemProps) => (
  <SelectItem className={cn(className)} {...props}>
    <div className="flex items-center gap-2">
      {agent?.icon && <span className="text-sm">{agent.icon}</span>}
      <div className="flex flex-col">
        <span className="font-medium">{children}</span>
        {agent?.description && (
          <span className="text-xs text-muted-foreground truncate max-w-[200px]">
            {agent.description}
          </span>
        )}
      </div>
    </div>
  </SelectItem>
);

export type PromptInputAgentSelectValueProps = ComponentProps<typeof SelectValue>;
export const PromptInputAgentSelectValue = ({ className, ...props }: PromptInputAgentSelectValueProps) => (
  <SelectValue className={cn(className)} {...props} />
);

// モード切り替えボタンのコンポーネント
export type PromptInputModeToggleProps = ComponentProps<typeof Button> & {
  mode: 'model' | 'agent';
  onModeChange: (mode: 'model' | 'agent') => void;
};

export const PromptInputModeToggle = ({ 
  mode, 
  onModeChange, 
  className,
  ...props 
}: PromptInputModeToggleProps) => (
  <Button
    className={cn(
      "shrink-0 gap-1.5 rounded-lg px-3",
      "text-muted-foreground hover:bg-accent hover:text-foreground",
      className,
    )}
    size="default"
    type="button"
    variant="ghost"
    onClick={() => onModeChange(mode === 'model' ? 'agent' : 'model')}
    {...props}
  >
    {mode === 'model' ? '🤖 エージェント' : '⚡ モデル'}
  </Button>
);
```

### ステップ4: メイン画面の修正

#### 4.1 page.tsxの状態管理を拡張

```typescript
// src/app/page.tsx

"use client";

import { useChat } from "@ai-sdk/react";
import { GlobeIcon } from "lucide-react";
import React, { useState } from "react";
// 既存のimport...
import {
  // 既存のimport...
  PromptInputAgentSelect,
  PromptInputAgentSelectContent,
  PromptInputAgentSelectItem,
  PromptInputAgentSelectTrigger,
  PromptInputAgentSelectValue,
  PromptInputModeToggle,
} from "@/components/ai-elements/prompt-input";

// 新しいimport
import { AVAILABLE_MODELS, DEFAULT_MODEL } from "@/config/models";
import { AVAILABLE_AGENTS, DEFAULT_AGENT, getAgentByValue } from "@/config/agents";
import type { SelectionState } from "@/types/models";

const ChatBotDemo = () => {
  const [input, setInput] = useState("");
  
  // 統合された選択状態
  const [selection, setSelection] = useState<SelectionState>({
    mode: 'agent', // デフォルトはエージェント選択
    agent: DEFAULT_AGENT.value,
    model: DEFAULT_MODEL.value,
    webSearch: false
  });

  const { messages, sendMessage, status } = useChat();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input.trim()) {
      // エージェントモードの場合はエージェント情報も送信
      const body = selection.mode === 'agent' 
        ? {
            mode: 'agent',
            agent: selection.agent,
            webSearch: selection.webSearch
          }
        : {
            mode: 'model',
            model: selection.model,
            webSearch: selection.webSearch
          };

      sendMessage(
        { text: input },
        { body }
      );
      setInput("");
    }
  };

  const handleModeChange = (mode: 'model' | 'agent') => {
    setSelection(prev => ({ ...prev, mode }));
  };

  const handleAgentChange = (agentValue: string) => {
    setSelection(prev => ({ ...prev, agent: agentValue }));
  };

  const handleModelChange = (modelValue: string) => {
    setSelection(prev => ({ ...prev, model: modelValue }));
  };

  const handleWebSearchToggle = () => {
    setSelection(prev => ({ ...prev, webSearch: !prev.webSearch }));
  };

  return (
    <div className="max-w-4xl mx-auto p-6 relative size-full h-screen">
      <div className="flex flex-col h-full">
        <Conversation className="h-full">
          {/* 既存のConversationContent... */}
        </Conversation>

        <PromptInput onSubmit={handleSubmit} className="mt-4">
          <PromptInputTextarea 
            onChange={(e) => setInput(e.target.value)} 
            value={input} 
          />
          <PromptInputToolbar>
            <PromptInputTools>
              <PromptInputButton 
                variant={selection.webSearch ? "default" : "ghost"} 
                onClick={handleWebSearchToggle}
              >
                <GlobeIcon size={16} />
                <span>Search</span>
              </PromptInputButton>
              
              <PromptInputModeToggle 
                mode={selection.mode}
                onModeChange={handleModeChange}
              />
              
              {selection.mode === 'agent' ? (
                <PromptInputAgentSelect
                  onValueChange={handleAgentChange}
                  value={selection.agent}
                >
                  <PromptInputAgentSelectTrigger>
                    <PromptInputAgentSelectValue />
                  </PromptInputAgentSelectTrigger>
                  <PromptInputAgentSelectContent>
                    {AVAILABLE_AGENTS.map((agent) => (
                      <PromptInputAgentSelectItem 
                        key={agent.value} 
                        value={agent.value}
                        agent={agent}
                      >
                        {agent.name}
                      </PromptInputAgentSelectItem>
                    ))}
                  </PromptInputAgentSelectContent>
                </PromptInputAgentSelect>
              ) : (
                <PromptInputModelSelect
                  onValueChange={handleModelChange}
                  value={selection.model}
                >
                  <PromptInputModelSelectTrigger>
                    <PromptInputModelSelectValue />
                  </PromptInputModelSelectTrigger>
                  <PromptInputModelSelectContent>
                    {AVAILABLE_MODELS.map((aiModel) => (
                      <PromptInputModelSelectItem key={aiModel.value} value={aiModel.value}>
                        {aiModel.name}
                      </PromptInputModelSelectItem>
                    ))}
                  </PromptInputModelSelectContent>
                </PromptInputModelSelect>
              )}
            </PromptInputTools>
            <PromptInputSubmit disabled={!input} status={status} />
          </PromptInputToolbar>
        </PromptInput>
      </div>
    </div>
  );
};

export default ChatBotDemo;
```

### ステップ5: API側の準備 (将来のMastra統合に向けて)

現在のAPI (`src/app/api/chat/route.ts`) に、エージェント情報を受け取る準備を追加:

```typescript
export async function POST(req: Request) {
  const body = await req.json();
  
  // 従来のリクエスト形式との互換性を保つ
  const { 
    messages, 
    mode = 'model',      // 新規: モード選択
    model,               // 従来の直接モデル指定
    agent,               // 新規: エージェント指定
    webSearch = false 
  } = body;

  // エージェントモードの場合の処理（暫定的にモデル選択にフォールバック）
  let selectedModel = model;
  if (mode === 'agent' && agent) {
    // TODO: Mastra統合時にここでエージェント処理を行う
    // 現在は指定されたエージェントのモデルを使用
    const agentConfig = getAgentByValue(agent);
    selectedModel = agentConfig?.model || model || DEFAULT_MODEL.value;
    
    // 将来的にはここでMastraのエージェントを呼び出す
    // const mastraAgent = mastra.getAgent(agent);
    // const result = await mastraAgent.stream(messages, { webSearch });
  }

  const result = streamText({
    model: webSearch ? "perplexity/sonar" : selectedModel,
    messages: convertToModelMessages(messages),
    system: mode === 'agent' && agent 
      ? getAgentByValue(agent)?.systemPrompt || "You are a helpful assistant that can answer questions and help with tasks"
      : "You are a helpful assistant that can answer questions and help with tasks",
  });

  return result.toUIMessageStreamResponse({
    sendSources: true,
    sendReasoning: true,
  });
}
```

## 検証・テスト手順

### 1. 基本動作確認
- [ ] エージェント選択UIが正しく表示される
- [ ] モード切り替えボタンが動作する  
- [ ] エージェント/モデルの切り替えが正しく動作する
- [ ] Web検索トグルが機能する

### 2. UI/UX確認  
- [ ] エージェント説明が適切に表示される
- [ ] アイコンが正しく表示される
- [ ] レスポンシブデザインが維持される
- [ ] アクセシビリティが確保される

### 3. 機能確認
- [ ] 各エージェントで異なる応答が得られる（システムプロンプトの違い）
- [ ] Web検索との組み合わせが動作する
- [ ] エラーハンドリングが適切に動作する

## トラブルシューティング

### よくある問題と解決策

1. **TypeScript エラー**
   - 新しい型定義がimportされているか確認
   - 既存の型との競合がないか確認

2. **UIの表示崩れ**
   - TailwindCSSクラスの適用を確認
   - Radix UIコンポーネントの互換性確認

3. **状態管理の問題**
   - `SelectionState`の初期値設定を確認
   - 状態更新関数の実装を確認

## 次のステップ

UI修正完了後、次のフェーズに進みます:
1. **Mastraパッケージのインストール** (`02-agent-system.md`)
2. **実際のエージェント機能の実装**
3. **既存システムとの統合** (`03-integration.md`)

このフェーズでの変更は、既存の動作に影響を与えず、段階的に新機能を追加する方針を維持しています。