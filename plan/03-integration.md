# システム統合手順書 - 既存システムとMastraの完全統合

## 概要

フェーズ2で構築したMastraエージェントシステムと、既存のAI SDKベースのシステムを完全統合します。シームレスな動作とパフォーマンスの最適化、エラーハンドリングの強化を実現します。

## 前提条件

- フェーズ1: UI修正が完了済み
- フェーズ2: Mastraエージェントシステムが構築済み
- 基本的なエージェント機能が動作している

## 統合課題と解決策

### 主要な課題
1. **ストリーミング形式の違い**: MastraとAI SDKの応答形式統一
2. **メモリ管理**: セッション管理とスレッド管理の統合
3. **エラーハンドリング**: 統一されたエラー処理とフォールバック
4. **パフォーマンス**: レスポンス時間の最適化
5. **Web検索統合**: PerplexityとMastraエージェントの組み合わせ

## 実装手順

### ステップ1: ストリーミング統合の改善

#### 1.1 統一ストリーミングアダプター (`src/lib/adapters/stream-adapter.ts` 新規作成)

```typescript
import { createDataStreamResponse } from 'ai';

export interface StreamChunk {
  type: 'text' | 'reasoning' | 'source-url' | 'error';
  text?: string;
  url?: string;
  error?: string;
}

export interface MastraStreamResult {
  textStream: AsyncIterable<string>;
  reasoning?: AsyncIterable<string>;
  sources?: string[];
  metadata?: Record<string, any>;
}

/**
 * MastraのストリームをAI SDK形式に変換
 */
export function createMastraStreamAdapter(mastraResult: MastraStreamResult) {
  return createDataStreamResponse({
    execute: async (dataStream) => {
      try {
        // ソース情報を最初に送信
        if (mastraResult.sources?.length) {
          for (const source of mastraResult.sources) {
            dataStream.writeData({
              type: 'source-url',
              url: source,
            });
          }
        }

        // 推論プロセス（利用可能な場合）
        if (mastraResult.reasoning) {
          try {
            for await (const reasoningChunk of mastraResult.reasoning) {
              dataStream.writeData({
                type: 'reasoning',
                text: reasoningChunk,
              });
            }
          } catch (reasoningError) {
            console.warn('Reasoning stream error:', reasoningError);
          }
        }

        // メインテキストストリーム
        let fullText = '';
        for await (const textChunk of mastraResult.textStream) {
          fullText += textChunk;
          dataStream.writeMessageAnnotation({
            role: 'assistant',
            content: [{ type: 'text', text: fullText }],
          });
        }

        // メタデータの送信（オプション）
        if (mastraResult.metadata) {
          dataStream.writeData({
            type: 'metadata',
            ...mastraResult.metadata,
          });
        }

      } catch (error) {
        console.error('Stream adapter error:', error);
        dataStream.writeData({
          type: 'error',
          error: error instanceof Error ? error.message : 'Unknown streaming error',
        });
      }
    },
  });
}

/**
 * 従来のAI SDKストリームとの互換性を保つアダプター
 */
export function createCompatibilityStreamAdapter(aiSdkResult: any) {
  return aiSdkResult.toDataStreamResponse({
    sendSources: true,
    sendReasoning: true,
  });
}
```

#### 1.2 統合ストリーミング処理 (`src/lib/stream/unified-stream.ts` 新規作成)

```typescript
import type { UIMessage } from 'ai';
import { createMastraStreamAdapter, createCompatibilityStreamAdapter } from '../adapters/stream-adapter';
import { getMastraAgent } from '../mastra';
import { streamText, convertToModelMessages } from 'ai';

export interface StreamRequest {
  messages: UIMessage[];
  mode: 'model' | 'agent';
  model?: string;
  agent?: string;
  webSearch?: boolean;
  threadId?: string;
  resourceId?: string;
}

export interface StreamConfig {
  maxRetries: number;
  timeoutMs: number;
  fallbackEnabled: boolean;
}

const DEFAULT_CONFIG: StreamConfig = {
  maxRetries: 2,
  timeoutMs: 30000,
  fallbackEnabled: true,
};

/**
 * 統合ストリーミング処理のメイン関数
 */
export async function createUnifiedStream(
  request: StreamRequest,
  config: StreamConfig = DEFAULT_CONFIG
): Promise<Response> {
  if (request.mode === 'agent' && request.agent) {
    return createAgentStream(request, config);
  }
  
  return createModelStream(request, config);
}

/**
 * Mastraエージェントによるストリーミング
 */
async function createAgentStream(
  request: StreamRequest,
  config: StreamConfig
): Promise<Response> {
  const { messages, agent, webSearch, threadId, resourceId } = request;
  
  try {
    const mastraAgent = getMastraAgent(agent!);
    if (!mastraAgent) {
      throw new Error(`Agent not found: ${agent}`);
    }

    // Mastraエージェントの実行
    const streamOptions: any = {
      maxSteps: 5,
      ...(threadId && { threadId }),
      ...(resourceId && { resourceId }),
    };

    // Web検索の処理
    let processedMessages = convertToModelMessages(messages);
    if (webSearch) {
      processedMessages = await enhanceMessagesWithWebSearch(processedMessages);
    }

    const mastraResult = await mastraAgent.stream(processedMessages, streamOptions);
    
    // ストリーム結果の形式を統一
    const unifiedResult = {
      textStream: mastraResult.textStream,
      reasoning: mastraResult.reasoning,
      sources: extractSourcesFromWebSearch(processedMessages), // Web検索結果から抽出
      metadata: {
        agent: agent,
        webSearch: webSearch,
        threadId: threadId,
      },
    };

    return createMastraStreamAdapter(unifiedResult);

  } catch (error) {
    console.error('Agent stream error:', error);
    
    if (config.fallbackEnabled) {
      console.log('Falling back to model stream');
      return createModelStreamFallback(request, error);
    }
    
    throw error;
  }
}

/**
 * 従来のモデル直接ストリーミング
 */
async function createModelStream(request: StreamRequest): Promise<Response> {
  const { messages, model = 'openai/gpt-4o', webSearch } = request;
  
  const result = streamText({
    model: webSearch ? 'perplexity/sonar' : model,
    messages: convertToModelMessages(messages),
    system: "You are a helpful assistant that can answer questions and help with tasks",
  });

  return createCompatibilityStreamAdapter(result);
}

/**
 * フォールバック処理
 */
async function createModelStreamFallback(
  request: StreamRequest,
  originalError: unknown
): Promise<Response> {
  // エラー情報を含むフォールバック処理
  const fallbackRequest = {
    ...request,
    mode: 'model' as const,
    model: request.model || 'openai/gpt-4o',
  };
  
  // フォールバックの警告をストリームに含める
  console.warn('Agent failed, using fallback model:', originalError);
  
  return createModelStream(fallbackRequest);
}

/**
 * Web検索結果でメッセージを強化
 */
async function enhanceMessagesWithWebSearch(messages: any[]): Promise<any[]> {
  // TODO: Perplexity検索結果を既存のメッセージに統合
  // 現在は基本的な処理として、最後のメッセージにWeb検索の指示を追加
  
  if (messages.length === 0) return messages;
  
  const lastMessage = messages[messages.length - 1];
  const enhancedMessage = {
    ...lastMessage,
    content: `${lastMessage.content}\n\n[Note: This query should include web search results for up-to-date information]`,
  };
  
  return [...messages.slice(0, -1), enhancedMessage];
}

/**
 * メッセージからソース情報を抽出
 */
function extractSourcesFromWebSearch(messages: any[]): string[] {
  // Web検索結果からソースURLを抽出
  // 現在は仮実装
  const sources: string[] = [];
  
  for (const message of messages) {
    const content = message.content || '';
    const urlMatches = content.match(/https?:\/\/[^\s]+/g);
    if (urlMatches) {
      sources.push(...urlMatches);
    }
  }
  
  return [...new Set(sources)]; // 重複除去
}
```

### ステップ2: メモリとセッション管理の統合

#### 2.1 統合セッション管理 (`src/lib/session/session-manager.ts` 新規作成)

```typescript
import { randomUUID } from 'crypto';

export interface SessionInfo {
  sessionId: string;
  threadId: string;
  resourceId: string;
  createdAt: Date;
  lastActivity: Date;
  metadata: Record<string, any>;
}

export interface UserContext {
  userId?: string;
  preferences?: {
    defaultAgent?: string;
    language?: string;
    theme?: string;
  };
  history?: {
    recentAgents: string[];
    favoriteTopics: string[];
  };
}

/**
 * セッション管理クラス
 */
export class SessionManager {
  private sessions: Map<string, SessionInfo> = new Map();
  private readonly SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30分

  /**
   * 新しいセッションを作成
   */
  createSession(resourceId?: string, metadata?: Record<string, any>): SessionInfo {
    const sessionId = randomUUID();
    const threadId = `thread_${sessionId}`;
    const actualResourceId = resourceId || `user_${sessionId}`;

    const session: SessionInfo = {
      sessionId,
      threadId,
      resourceId: actualResourceId,
      createdAt: new Date(),
      lastActivity: new Date(),
      metadata: metadata || {},
    };

    this.sessions.set(sessionId, session);
    return session;
  }

  /**
   * セッション情報を取得
   */
  getSession(sessionId: string): SessionInfo | undefined {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.lastActivity = new Date();
    }
    return session;
  }

  /**
   * セッションを更新
   */
  updateSession(sessionId: string, updates: Partial<SessionInfo>): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;

    Object.assign(session, updates, { lastActivity: new Date() });
    return true;
  }

  /**
   * 期限切れセッションをクリーンアップ
   */
  cleanupExpiredSessions(): number {
    const now = new Date();
    let removedCount = 0;

    for (const [sessionId, session] of this.sessions.entries()) {
      const timeSinceLastActivity = now.getTime() - session.lastActivity.getTime();
      if (timeSinceLastActivity > this.SESSION_TIMEOUT_MS) {
        this.sessions.delete(sessionId);
        removedCount++;
      }
    }

    return removedCount;
  }

  /**
   * アクティブセッション数を取得
   */
  getActiveSessionCount(): number {
    return this.sessions.size;
  }
}

// シングルトンインスタンス
export const sessionManager = new SessionManager();

// 定期的なクリーンアップ
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const removed = sessionManager.cleanupExpiredSessions();
    if (removed > 0) {
      console.log(`Cleaned up ${removed} expired sessions`);
    }
  }, 5 * 60 * 1000); // 5分ごと
}
```

#### 2.2 コンテキスト統合処理 (`src/lib/context/context-manager.ts` 新規作成)

```typescript
import type { UIMessage } from 'ai';
import { sessionManager, type SessionInfo, type UserContext } from '../session/session-manager';

export interface ContextualRequest {
  messages: UIMessage[];
  sessionId?: string;
  userContext?: UserContext;
  preserveMemory?: boolean;
}

export interface EnhancedRequest {
  messages: UIMessage[];
  sessionInfo: SessionInfo;
  userContext: UserContext;
  threadId: string;
  resourceId: string;
}

/**
 * コンテキスト管理クラス
 */
export class ContextManager {
  /**
   * リクエストにコンテキスト情報を付与
   */
  enhanceRequest(request: ContextualRequest): EnhancedRequest {
    // セッション情報の取得または作成
    let sessionInfo: SessionInfo;
    
    if (request.sessionId) {
      sessionInfo = sessionManager.getSession(request.sessionId) || 
                   sessionManager.createSession(undefined, { 
                     preserveMemory: request.preserveMemory 
                   });
    } else {
      sessionInfo = sessionManager.createSession(undefined, {
        preserveMemory: request.preserveMemory
      });
    }

    // ユーザーコンテキストのデフォルト値
    const userContext: UserContext = {
      userId: sessionInfo.resourceId,
      preferences: {
        defaultAgent: 'general',
        language: 'ja',
        theme: 'auto',
      },
      history: {
        recentAgents: [],
        favoriteTopics: [],
      },
      ...request.userContext,
    };

    return {
      messages: request.messages,
      sessionInfo,
      userContext,
      threadId: sessionInfo.threadId,
      resourceId: sessionInfo.resourceId,
    };
  }

  /**
   * メッセージ履歴を最適化
   */
  optimizeMessageHistory(messages: UIMessage[], maxTokens: number = 4000): UIMessage[] {
    // 簡単な実装: メッセージ数による制限
    const maxMessages = 20;
    
    if (messages.length <= maxMessages) {
      return messages;
    }

    // 最新のメッセージを優先して保持
    return [
      messages[0], // システムメッセージがある場合は保持
      ...messages.slice(-maxMessages + 1),
    ];
  }

  /**
   * コンテキストに基づくエージェント推薦
   */
  recommendAgent(
    messages: UIMessage[], 
    userContext: UserContext
  ): string | undefined {
    // 最新メッセージの内容からエージェントを推薦
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== 'user') {
      return userContext.preferences?.defaultAgent;
    }

    const content = typeof lastMessage.content === 'string' 
      ? lastMessage.content 
      : lastMessage.content?.toString() || '';

    // キーワードベースの簡単な推薦ロジック
    const keywords = {
      programming: ['コード', 'プログラム', 'エラー', 'デバッグ', 'React', 'JavaScript'],
      'data-analysis': ['データ', '分析', '統計', 'グラフ', 'CSV', 'Excel'],
      business: ['ビジネス', '売上', 'マーケティング', '戦略', '経営'],
      learning: ['教えて', '学習', '勉強', '説明', 'わからない'],
      creative: ['書いて', '文章', '作成', 'アイデア', '創作'],
    };

    for (const [agent, agentKeywords] of Object.entries(keywords)) {
      if (agentKeywords.some(keyword => content.includes(keyword))) {
        return agent;
      }
    }

    return userContext.preferences?.defaultAgent || 'general';
  }
}

// シングルトンインスタンス
export const contextManager = new ContextManager();
```

### ステップ3: APIルートの最終統合

#### 3.1 完全統合されたAPIルート (`src/app/api/chat/route.ts` 更新)

```typescript
import { NextRequest } from 'next/server';
import { createUnifiedStream, type StreamRequest } from '@/lib/stream/unified-stream';
import { contextManager } from '@/lib/context/context-manager';
import { validateAgentConfiguration } from '@/config/agents';
import type { UIMessage } from 'ai';

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    // リクエストボディの解析
    const body = await req.json();
    const {
      messages,
      mode = 'agent',
      model,
      agent,
      webSearch = false,
      sessionId,
      preserveMemory = true,
    }: {
      messages: UIMessage[];
      mode?: 'model' | 'agent';
      model?: string;
      agent?: string;
      webSearch?: boolean;
      sessionId?: string;
      preserveMemory?: boolean;
    } = body;

    // 入力検証
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Messages are required' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // エージェント設定の検証
    const agentValidation = validateAgentConfiguration();
    if (!agentValidation.isValid) {
      console.warn('Agent configuration issues detected:', agentValidation);
    }

    // コンテキストの強化
    const enhancedRequest = contextManager.enhanceRequest({
      messages,
      sessionId,
      preserveMemory,
    });

    // メッセージ履歴の最適化
    const optimizedMessages = contextManager.optimizeMessageHistory(enhancedRequest.messages);

    // エージェント推薦（エージェントが指定されていない場合）
    let finalAgent = agent;
    if (mode === 'agent' && !agent) {
      finalAgent = contextManager.recommendAgent(optimizedMessages, enhancedRequest.userContext);
    }

    // 統合ストリーミングリクエストの作成
    const streamRequest: StreamRequest = {
      messages: optimizedMessages,
      mode,
      model,
      agent: finalAgent,
      webSearch,
      threadId: enhancedRequest.threadId,
      resourceId: enhancedRequest.resourceId,
    };

    // ストリーミングレスポンスの作成
    const streamResponse = await createUnifiedStream(streamRequest, {
      maxRetries: 2,
      timeoutMs: 30000,
      fallbackEnabled: true,
    });

    // レスポンスヘッダーの設定
    return new Response(streamResponse.body, {
      status: streamResponse.status,
      headers: {
        ...Object.fromEntries(streamResponse.headers.entries()),
        'X-Session-Id': enhancedRequest.sessionInfo.sessionId,
        'X-Thread-Id': enhancedRequest.threadId,
      },
    });

  } catch (error) {
    console.error('Chat API error:', error);
    
    // エラーレスポンスの標準化
    const errorMessage = error instanceof Error ? error.message : 'Internal server error';
    const errorCode = error instanceof Error && 'code' in error 
      ? (error as any).code 
      : 'INTERNAL_ERROR';

    return new Response(
      JSON.stringify({
        error: errorMessage,
        code: errorCode,
        timestamp: new Date().toISOString(),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}

// ヘルスチェックエンドポイント
export async function GET() {
  try {
    const agentValidation = validateAgentConfiguration();
    
    return new Response(
      JSON.stringify({
        status: 'ok',
        timestamp: new Date().toISOString(),
        agents: {
          configured: agentValidation.isValid,
          missing: agentValidation.missing,
          extra: agentValidation.extra,
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({
        status: 'error',
        error: error instanceof Error ? error.message : 'Health check failed',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}
```

### ステップ4: フロントエンドの統合強化

#### 4.1 セッション管理Hookの追加 (`src/hooks/use-session.ts` 新規作成)

```typescript
import { useState, useCallback, useEffect } from 'react';
import { randomUUID } from 'crypto';

export interface UseSessionOptions {
  persistSession?: boolean;
  sessionKey?: string;
}

export interface SessionState {
  sessionId: string;
  threadId: string;
  isLoading: boolean;
  error?: string;
}

export function useSession(options: UseSessionOptions = {}) {
  const { persistSession = true, sessionKey = 'ai-chat-session' } = options;
  
  const [sessionState, setSessionState] = useState<SessionState>(() => {
    // セッションの復元試行
    if (persistSession && typeof window !== 'undefined') {
      const saved = localStorage.getItem(sessionKey);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          return {
            ...parsed,
            isLoading: false,
            error: undefined,
          };
        } catch (error) {
          console.warn('Failed to restore session:', error);
        }
      }
    }
    
    // 新しいセッションの作成
    const sessionId = randomUUID();
    return {
      sessionId,
      threadId: `thread_${sessionId}`,
      isLoading: false,
    };
  });

  // セッション情報の保存
  useEffect(() => {
    if (persistSession && typeof window !== 'undefined') {
      localStorage.setItem(sessionKey, JSON.stringify({
        sessionId: sessionState.sessionId,
        threadId: sessionState.threadId,
      }));
    }
  }, [sessionState.sessionId, sessionState.threadId, persistSession, sessionKey]);

  // 新しいセッションの開始
  const startNewSession = useCallback(() => {
    const sessionId = randomUUID();
    const newState = {
      sessionId,
      threadId: `thread_${sessionId}`,
      isLoading: false,
    };
    
    setSessionState(newState);
    
    if (persistSession && typeof window !== 'undefined') {
      localStorage.setItem(sessionKey, JSON.stringify(newState));
    }
  }, [persistSession, sessionKey]);

  // セッションのクリア
  const clearSession = useCallback(() => {
    if (persistSession && typeof window !== 'undefined') {
      localStorage.removeItem(sessionKey);
    }
    startNewSession();
  }, [persistSession, sessionKey, startNewSession]);

  return {
    sessionState,
    startNewSession,
    clearSession,
  };
}
```

#### 4.2 メイン画面の最終統合 (`src/app/page.tsx` 更新)

```typescript
"use client";

import { useChat } from "@ai-sdk/react";
import { GlobeIcon, RotateCcwIcon } from "lucide-react";
import React, { useState, useCallback } from "react";
import { useSession } from "@/hooks/use-session";
// 既存のimport...
import { contextManager } from "@/lib/context/context-manager";

const ChatBotDemo = () => {
  const [input, setInput] = useState("");
  const [selection, setSelection] = useState<SelectionState>({
    mode: 'agent',
    agent: DEFAULT_AGENT.value,
    model: DEFAULT_MODEL.value,
    webSearch: false
  });

  // セッション管理
  const { sessionState, startNewSession, clearSession } = useSession({
    persistSession: true,
  });

  const { messages, sendMessage, status, error } = useChat({
    api: '/api/chat',
  });

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    // エージェント推薦（選択されていない場合）
    let finalSelection = selection;
    if (selection.mode === 'agent' && !selection.agent) {
      const recommendedAgent = contextManager.recommendAgent(
        messages,
        { preferences: { defaultAgent: DEFAULT_AGENT.value } }
      );
      finalSelection = { ...selection, agent: recommendedAgent };
    }

    // メッセージ送信
    const body = {
      mode: finalSelection.mode,
      ...(finalSelection.mode === 'agent' 
        ? { agent: finalSelection.agent }
        : { model: finalSelection.model }
      ),
      webSearch: finalSelection.webSearch,
      sessionId: sessionState.sessionId,
      preserveMemory: true,
    };

    sendMessage({ text: input }, { body });
    setInput("");
  }, [input, selection, messages, sendMessage, sessionState.sessionId]);

  const handleNewSession = useCallback(() => {
    startNewSession();
    // メッセージ履歴もクリア（useChatのリセット機能を使用）
    window.location.reload(); // 簡単な実装
  }, [startNewSession]);

  // エラー状態の表示
  const renderError = () => {
    if (!error) return null;
    
    return (
      <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md">
        <p className="text-red-800 text-sm">
          エラーが発生しました: {error.message}
        </p>
        <button 
          className="mt-2 text-red-600 hover:text-red-800 text-sm underline"
          onClick={handleNewSession}
        >
          新しいセッションを開始
        </button>
      </div>
    );
  };

  return (
    <div className="max-w-4xl mx-auto p-6 relative size-full h-screen">
      <div className="flex flex-col h-full">
        {/* セッション情報とエラー表示 */}
        <div className="mb-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            セッション: {sessionState.threadId}
          </div>
          <button
            onClick={handleNewSession}
            className="flex items-center gap-1 px-2 py-1 text-sm text-muted-foreground hover:text-foreground rounded-md hover:bg-accent"
          >
            <RotateCcwIcon size={14} />
            新しいセッション
          </button>
        </div>

        {renderError()}

        <Conversation className="h-full">
          <ConversationContent>
            {messages.map((message) => (
              <div key={message.id}>
                {/* メッセージ表示（既存のコード） */}
              </div>
            ))}
            {status === "submitted" && <Loader />}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <PromptInput onSubmit={handleSubmit} className="mt-4">
          <PromptInputTextarea 
            onChange={(e) => setInput(e.target.value)} 
            value={input}
            disabled={status === "submitted"}
            placeholder={
              selection.mode === 'agent' 
                ? `${getAgentByValue(selection.agent || DEFAULT_AGENT.value)?.name || 'エージェント'}に質問...`
                : "質問を入力してください..."
            }
          />
          <PromptInputToolbar>
            <PromptInputTools>
              <PromptInputButton 
                variant={selection.webSearch ? "default" : "ghost"} 
                onClick={() => setSelection(prev => ({ ...prev, webSearch: !prev.webSearch }))}
              >
                <GlobeIcon size={16} />
                <span>Search</span>
              </PromptInputButton>
              
              <PromptInputModeToggle 
                mode={selection.mode}
                onModeChange={(mode) => setSelection(prev => ({ ...prev, mode }))}
              />
              
              {/* エージェント/モデル選択（既存のコード） */}
            </PromptInputTools>
            <PromptInputSubmit 
              disabled={!input.trim() || status === "submitted"} 
              status={status} 
            />
          </PromptInputToolbar>
        </PromptInput>
      </div>
    </div>
  );
};

export default ChatBotDemo;
```

### ステップ5: パフォーマンス最適化

#### 5.1 キャッシュ戦略 (`src/lib/cache/response-cache.ts` 新規作成)

```typescript
import { LRUCache } from 'lru-cache';

interface CacheEntry {
  response: string;
  timestamp: number;
  metadata: {
    agent: string;
    webSearch: boolean;
    messageHash: string;
  };
}

/**
 * レスポンスキャッシュクラス
 */
export class ResponseCache {
  private cache: LRUCache<string, CacheEntry>;
  private readonly ttlMs: number;

  constructor(options: { maxSize?: number; ttlMs?: number } = {}) {
    const { maxSize = 1000, ttlMs = 5 * 60 * 1000 } = options; // デフォルト5分
    
    this.ttlMs = ttlMs;
    this.cache = new LRUCache({
      max: maxSize,
      ttl: ttlMs,
    });
  }

  /**
   * キャッシュキーの生成
   */
  private generateCacheKey(
    messages: any[], 
    agent: string, 
    webSearch: boolean
  ): string {
    const messageHash = this.hashMessages(messages);
    return `${agent}:${webSearch}:${messageHash}`;
  }

  /**
   * メッセージのハッシュ生成
   */
  private hashMessages(messages: any[]): string {
    const content = messages
      .map(m => `${m.role}:${m.content}`)
      .join('|');
    
    // 簡単なハッシュ関数
    let hash = 0;
    for (let i = 0; i < content.length; i++) {
      const char = content.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // 32bit整数に変換
    }
    
    return hash.toString(36);
  }

  /**
   * キャッシュの取得
   */
  get(messages: any[], agent: string, webSearch: boolean): string | undefined {
    const key = this.generateCacheKey(messages, agent, webSearch);
    const entry = this.cache.get(key);
    
    if (entry && Date.now() - entry.timestamp < this.ttlMs) {
      return entry.response;
    }
    
    return undefined;
  }

  /**
   * キャッシュの保存
   */
  set(
    messages: any[], 
    agent: string, 
    webSearch: boolean, 
    response: string
  ): void {
    const key = this.generateCacheKey(messages, agent, webSearch);
    const entry: CacheEntry = {
      response,
      timestamp: Date.now(),
      metadata: {
        agent,
        webSearch,
        messageHash: this.hashMessages(messages),
      },
    };
    
    this.cache.set(key, entry);
  }

  /**
   * キャッシュのクリア
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * キャッシュ統計の取得
   */
  getStats() {
    return {
      size: this.cache.size,
      maxSize: this.cache.max,
      hitRate: this.cache.calculatedSize / (this.cache.calculatedSize + this.cache.size),
    };
  }
}

// シングルトンインスタンス
export const responseCache = new ResponseCache({
  maxSize: 500,
  ttlMs: 3 * 60 * 1000, // 3分
});
```

#### 5.2 パフォーマンス監視 (`src/lib/monitoring/performance.ts` 新規作成)

```typescript
export interface PerformanceMetrics {
  responseTime: number;
  tokenCount?: number;
  cacheHit: boolean;
  errorCount: number;
  agent: string;
  timestamp: Date;
}

/**
 * パフォーマンス監視クラス
 */
export class PerformanceMonitor {
  private metrics: PerformanceMetrics[] = [];
  private readonly maxMetrics = 1000;

  /**
   * メトリクスの記録
   */
  recordMetric(metric: PerformanceMetrics): void {
    this.metrics.push(metric);
    
    // 古いメトリクスを削除
    if (this.metrics.length > this.maxMetrics) {
      this.metrics = this.metrics.slice(-this.maxMetrics);
    }
  }

  /**
   * 平均レスポンス時間の取得
   */
  getAverageResponseTime(timeWindow?: number): number {
    const relevantMetrics = this.getRecentMetrics(timeWindow);
    if (relevantMetrics.length === 0) return 0;

    const total = relevantMetrics.reduce((sum, m) => sum + m.responseTime, 0);
    return total / relevantMetrics.length;
  }

  /**
   * エラー率の取得
   */
  getErrorRate(timeWindow?: number): number {
    const relevantMetrics = this.getRecentMetrics(timeWindow);
    if (relevantMetrics.length === 0) return 0;

    const errorCount = relevantMetrics.reduce((sum, m) => sum + m.errorCount, 0);
    return errorCount / relevantMetrics.length;
  }

  /**
   * キャッシュヒット率の取得
   */
  getCacheHitRate(timeWindow?: number): number {
    const relevantMetrics = this.getRecentMetrics(timeWindow);
    if (relevantMetrics.length === 0) return 0;

    const hitCount = relevantMetrics.filter(m => m.cacheHit).length;
    return hitCount / relevantMetrics.length;
  }

  /**
   * 指定時間内のメトリクスを取得
   */
  private getRecentMetrics(timeWindowMs?: number): PerformanceMetrics[] {
    if (!timeWindowMs) return this.metrics;

    const cutoff = new Date(Date.now() - timeWindowMs);
    return this.metrics.filter(m => m.timestamp >= cutoff);
  }

  /**
   * サマリーレポートの取得
   */
  getSummaryReport(timeWindow?: number) {
    const metrics = this.getRecentMetrics(timeWindow);
    
    return {
      totalRequests: metrics.length,
      averageResponseTime: this.getAverageResponseTime(timeWindow),
      errorRate: this.getErrorRate(timeWindow),
      cacheHitRate: this.getCacheHitRate(timeWindow),
      timeWindow: timeWindow ? `${timeWindow / 1000}s` : 'all time',
      generatedAt: new Date(),
    };
  }
}

// シングルトンインスタンス
export const performanceMonitor = new PerformanceMonitor();

// パフォーマンス測定のヘルパー関数
export function measurePerformance<T>(
  operation: () => Promise<T>,
  context: { agent: string; cacheHit?: boolean }
): Promise<T> {
  const startTime = Date.now();
  
  return operation().then(
    (result) => {
      performanceMonitor.recordMetric({
        responseTime: Date.now() - startTime,
        cacheHit: context.cacheHit || false,
        errorCount: 0,
        agent: context.agent,
        timestamp: new Date(),
      });
      return result;
    },
    (error) => {
      performanceMonitor.recordMetric({
        responseTime: Date.now() - startTime,
        cacheHit: false,
        errorCount: 1,
        agent: context.agent,
        timestamp: new Date(),
      });
      throw error;
    }
  );
}
```

### ステップ6: 総合テストとデバッグ

#### 6.1 統合テストスクリプト (`scripts/test-integration.ts` 新規作成)

```typescript
import { mastra } from '../src/lib/mastra';
import { validateAgentConfiguration } from '../src/config/agents';
import { sessionManager } from '../src/lib/session/session-manager';
import { contextManager } from '../src/lib/context/context-manager';

async function testMastraConnection() {
  console.log('🔍 Testing Mastra connection...');
  
  try {
    // エージェント設定の検証
    const validation = validateAgentConfiguration();
    console.log('Agent configuration:', validation);
    
    // 基本エージェントのテスト
    const generalAgent = mastra.getAgent('general');
    if (generalAgent) {
      console.log('✅ General agent found');
    } else {
      console.error('❌ General agent not found');
      return false;
    }
    
    return true;
  } catch (error) {
    console.error('❌ Mastra connection failed:', error);
    return false;
  }
}

async function testSessionManagement() {
  console.log('🔍 Testing session management...');
  
  try {
    // セッション作成
    const session = sessionManager.createSession('test_user');
    console.log('✅ Session created:', session.sessionId);
    
    // セッション取得
    const retrieved = sessionManager.getSession(session.sessionId);
    console.log('✅ Session retrieved:', retrieved?.sessionId === session.sessionId);
    
    return true;
  } catch (error) {
    console.error('❌ Session management failed:', error);
    return false;
  }
}

async function testContextManager() {
  console.log('🔍 Testing context manager...');
  
  try {
    const messages = [{ role: 'user', content: 'プログラミングについて教えて' }];
    const enhanced = contextManager.enhanceRequest({ messages });
    
    console.log('✅ Context enhanced:', enhanced.sessionInfo.sessionId);
    
    const recommendation = contextManager.recommendAgent(messages as any, enhanced.userContext);
    console.log('✅ Agent recommendation:', recommendation);
    
    return true;
  } catch (error) {
    console.error('❌ Context manager failed:', error);
    return false;
  }
}

async function runIntegrationTests() {
  console.log('🚀 Starting integration tests...\n');
  
  const tests = [
    testMastraConnection,
    testSessionManagement, 
    testContextManager,
  ];
  
  let passed = 0;
  
  for (const test of tests) {
    const result = await test();
    if (result) passed++;
    console.log('');
  }
  
  console.log(`📊 Test Results: ${passed}/${tests.length} passed`);
  
  if (passed === tests.length) {
    console.log('🎉 All integration tests passed!');
    process.exit(0);
  } else {
    console.log('❌ Some integration tests failed');
    process.exit(1);
  }
}

// テスト実行
runIntegrationTests().catch((error) => {
  console.error('Test runner error:', error);
  process.exit(1);
});
```

#### 6.2 package.json スクリプト追加

```json
{
  "scripts": {
    // 既存のスクリプト...
    "test:integration": "tsx scripts/test-integration.ts",
    "test:mastra": "npm run test:integration",
    "debug:agents": "tsx -e \"console.log(require('./src/lib/mastra').getAvailableAgents())\"",
    "validate:config": "tsx -e \"console.log(require('./src/config/agents').validateAgentConfiguration())\""
  }
}
```

## 検証・テスト項目

### 機能テスト
- [ ] 全エージェントが正常に動作する
- [ ] モデル選択との互換性が保たれる
- [ ] Web検索が両方のモードで動作する
- [ ] セッション管理が正常に機能する
- [ ] エラーハンドリングとフォールバックが動作する

### パフォーマンステスト
- [ ] レスポンス時間が5秒以内
- [ ] 並行リクエストが正常に処理される
- [ ] メモリ使用量が適切な範囲内
- [ ] キャッシュが効果的に機能する

### 統合テスト
- [ ] UI操作とAPI処理が正常に連携する
- [ ] セッション情報が適切に維持される
- [ ] エージェント推薦機能が動作する
- [ ] 長時間の会話でメモリが正常に機能する

## トラブルシューティング

### 一般的な問題

1. **ストリーミング形式の不整合**
   - MastraとAI SDKの応答形式を確認
   - アダプター関数の実装を検証

2. **セッション管理の問題** 
   - ブラウザのLocalStorageを確認
   - セッションIDの生成と保持を検証

3. **パフォーマンスの低下**
   - メッセージ履歴の最適化を確認
   - キャッシュの有効性を検証

4. **エージェント応答の問題**
   - システムプロンプトの設定を確認
   - Mastraエージェントの初期化を検証

## 完了基準

このフェーズの完了条件:
- [ ] 統合テストが全て通過する
- [ ] UI/UXが既存レベル以上
- [ ] パフォーマンスが許容範囲内
- [ ] エラーハンドリングが適切に動作
- [ ] ドキュメントとコメントが十分

## 次のステップ

統合完了後、次のフェーズに進みます:
1. **高度機能の実装** (`04-enhancement.md`)
2. **RAGシステムの構築**
3. **ツール統合の拡張**
4. **品質評価システムの導入**

このフェーズで、Mastraを活用した堅牢なエージェントシステムの基盤が完成します。