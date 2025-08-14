# 高度機能追加手順書 - RAG・ツール・ワークフロー統合

## 概要

フェーズ1-3の完了により、基本的なMastraエージェントシステムが動作している状態です。このフェーズでは、RAG（検索拡張生成）、ツール統合、ワークフローシステム、品質評価機能を追加し、本格的なAIアシスタントプラットフォームに発展させます。

## 前提条件

- フェーズ1-3が完了済み
- エージェント選択機能が動作している
- Mastraエージェントシステムが統合されている
- セッション管理とメモリ機能が動作している

## 機能拡張計画

### サブフェーズ4.1: RAGシステム構築（1週間）
- 文書処理と知識ベース構築
- セマンティック検索の実装
- 既存Web検索との統合

### サブフェーズ4.2: ツール統合（4-5日）
- 基本ツール（計算、ファイル処理）
- 外部API統合（GitHub、Slack等）
- カスタムツール開発機能

### サブフェーズ4.3: ワークフローシステム（1週間）
- 複雑タスクの自動化
- マルチステップ処理
- 条件分岐と並列実行

### サブフェーズ4.4: 品質保証と監視（3-4日）
- 自動評価システム
- パフォーマンス監視
- ユーザーフィードバック機能

## サブフェーズ4.1: RAGシステム構築

### ステップ1: RAGパッケージのインストールと設定

#### 1.1 必要パッケージのインストール

```bash
# RAG機能用
npm install @mastra/rag@latest

# ベクトルデータベース（複数オプション）
npm install @mastra/pinecone@latest     # Pinecone（推奨）
npm install @mastra/pg@latest           # PostgreSQL + pgvector
npm install @mastra/qdrant@latest       # Qdrant

# 埋め込みモデル用
npm install @mastra/fastembed@latest    # FastEmbed
npm install @ai-sdk/openai@latest       # OpenAI embeddings（既存）

# 文書処理用
npm install pdf-parse                   # PDF処理
npm install mammoth                     # Word文書処理  
npm install xlsx                        # Excel処理
npm install cheerio                     # HTML処理
npm install turndown                    # HTML to Markdown
```

#### 1.2 RAG設定ファイル (`src/lib/rag/config.ts` 新規作成)

```typescript
import { PgVector } from "@mastra/pg";
import { openai } from "@ai-sdk/openai";
import { Pinecone } from "@mastra/pinecone";

// 環境変数による設定切り替え
const RAG_PROVIDER = process.env.RAG_PROVIDER || 'pg';
const RAG_EMBEDDING_MODEL = process.env.RAG_EMBEDDING_MODEL || 'text-embedding-3-small';

// ベクトルストアの設定
export const createVectorStore = () => {
  switch (RAG_PROVIDER) {
    case 'pinecone':
      return new Pinecone({
        apiKey: process.env.PINECONE_API_KEY!,
        environment: process.env.PINECONE_ENVIRONMENT!,
        indexName: process.env.PINECONE_INDEX_NAME || 'ai-chatbot-knowledge',
      });
    
    case 'pg':
      return new PgVector({
        connectionString: process.env.POSTGRES_CONNECTION_STRING!,
        tableName: 'document_embeddings',
        vectorDimensions: 1536, // OpenAI embedding size
      });
    
    default:
      throw new Error(`Unsupported RAG provider: ${RAG_PROVIDER}`);
  }
};

// 埋め込みモデルの設定
export const createEmbeddingModel = () => {
  return openai.embedding(RAG_EMBEDDING_MODEL);
};

// RAG設定
export const RAG_CONFIG = {
  chunkSize: 1000,           // チャンクサイズ
  chunkOverlap: 100,         // チャンクオーバーラップ
  topK: 5,                   // 取得する関連文書数
  similarityThreshold: 0.7,  // 類似度閾値
  maxDocumentSize: 10 * 1024 * 1024, // 最大文書サイズ（10MB）
  supportedFormats: ['pdf', 'docx', 'txt', 'md', 'html'],
};
```

#### 1.3 文書処理システム (`src/lib/rag/document-processor.ts` 新規作成)

```typescript
import { MDocument } from "@mastra/rag";
import pdfParse from "pdf-parse";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { load } from "cheerio";
import TurndownService from "turndown";
import { RAG_CONFIG } from "./config";

export interface ProcessedDocument {
  id: string;
  content: string;
  metadata: {
    title: string;
    filename: string;
    format: string;
    size: number;
    uploadedAt: Date;
    chunkCount: number;
  };
  chunks: DocumentChunk[];
}

export interface DocumentChunk {
  id: string;
  text: string;
  metadata: {
    documentId: string;
    chunkIndex: number;
    startOffset: number;
    endOffset: number;
  };
}

/**
 * 文書処理クラス
 */
export class DocumentProcessor {
  private turndownService: TurndownService;

  constructor() {
    this.turndownService = new TurndownService();
  }

  /**
   * ファイルから文書を処理
   */
  async processFile(file: File): Promise<ProcessedDocument> {
    // ファイルサイズチェック
    if (file.size > RAG_CONFIG.maxDocumentSize) {
      throw new Error(`File too large: ${file.size} bytes (max: ${RAG_CONFIG.maxDocumentSize})`);
    }

    // ファイル形式チェック
    const extension = this.getFileExtension(file.name);
    if (!RAG_CONFIG.supportedFormats.includes(extension)) {
      throw new Error(`Unsupported format: ${extension}`);
    }

    // ファイル内容の抽出
    const content = await this.extractContent(file, extension);
    
    return this.processContent(content, {
      filename: file.name,
      format: extension,
      size: file.size,
    });
  }

  /**
   * URLから文書を処理
   */
  async processUrl(url: string): Promise<ProcessedDocument> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const html = await response.text();
      const content = this.htmlToMarkdown(html);
      
      return this.processContent(content, {
        filename: new URL(url).pathname.split('/').pop() || 'web-document',
        format: 'html',
        size: html.length,
        sourceUrl: url,
      });
    } catch (error) {
      throw new Error(`Failed to process URL: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * テキストコンテンツから文書を処理
   */
  async processContent(
    content: string, 
    metadata: { filename: string; format: string; size: number; sourceUrl?: string }
  ): Promise<ProcessedDocument> {
    const documentId = this.generateDocumentId();
    
    // Mastraの文書処理機能を使用
    const mDocument = MDocument.fromText(content);
    
    // チャンクに分割
    const chunks = await mDocument.chunk({
      strategy: "recursive",
      size: RAG_CONFIG.chunkSize,
      overlap: RAG_CONFIG.chunkOverlap,
    });

    // 処理結果を構造化
    const processedChunks: DocumentChunk[] = chunks.map((chunk, index) => ({
      id: `${documentId}_chunk_${index}`,
      text: chunk.text,
      metadata: {
        documentId,
        chunkIndex: index,
        startOffset: chunk.startOffset || 0,
        endOffset: chunk.endOffset || chunk.text.length,
      },
    }));

    return {
      id: documentId,
      content,
      metadata: {
        title: this.extractTitle(content) || metadata.filename,
        filename: metadata.filename,
        format: metadata.format,
        size: metadata.size,
        uploadedAt: new Date(),
        chunkCount: processedChunks.length,
        ...(metadata.sourceUrl && { sourceUrl: metadata.sourceUrl }),
      },
      chunks: processedChunks,
    };
  }

  /**
   * ファイル内容の抽出
   */
  private async extractContent(file: File, extension: string): Promise<string> {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    switch (extension) {
      case 'pdf':
        const pdfData = await pdfParse(buffer);
        return pdfData.text;

      case 'docx':
        const docData = await mammoth.extractRawText({ buffer });
        return docData.value;

      case 'xlsx':
      case 'xls':
        const workbook = XLSX.read(buffer);
        let excelText = '';
        workbook.SheetNames.forEach(sheetName => {
          const worksheet = workbook.Sheets[sheetName];
          excelText += XLSX.utils.sheet_to_txt(worksheet) + '\n\n';
        });
        return excelText;

      case 'html':
        return this.htmlToMarkdown(buffer.toString('utf-8'));

      case 'txt':
      case 'md':
        return buffer.toString('utf-8');

      default:
        throw new Error(`Content extraction not implemented for: ${extension}`);
    }
  }

  /**
   * HTMLをMarkdownに変換
   */
  private htmlToMarkdown(html: string): string {
    const $ = load(html);
    
    // 不要な要素を除去
    $('script, style, nav, footer, aside').remove();
    
    // メインコンテンツを抽出
    const mainContent = $('main, article, .content, #content').first();
    const content = mainContent.length > 0 ? mainContent.html() : $('body').html();
    
    return this.turndownService.turndown(content || html);
  }

  /**
   * 文書からタイトルを抽出
   */
  private extractTitle(content: string): string | null {
    // Markdownのh1タイトルを検索
    const h1Match = content.match(/^#\s+(.+)/m);
    if (h1Match) return h1Match[1];

    // 最初の行をタイトルとして使用（長すぎる場合は切り詰め）
    const firstLine = content.split('\n')[0].trim();
    if (firstLine && firstLine.length <= 100) {
      return firstLine;
    }

    return null;
  }

  /**
   * ファイル拡張子の取得
   */
  private getFileExtension(filename: string): string {
    return filename.split('.').pop()?.toLowerCase() || '';
  }

  /**
   * 文書IDの生成
   */
  private generateDocumentId(): string {
    return `doc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
```

#### 1.4 RAGシステム統合 (`src/lib/rag/rag-system.ts` 新規作成)

```typescript
import { embedMany } from "ai";
import { createVectorStore, createEmbeddingModel, RAG_CONFIG } from "./config";
import { DocumentProcessor, type ProcessedDocument } from "./document-processor";

export interface SearchResult {
  documentId: string;
  chunkText: string;
  similarity: number;
  metadata: {
    title: string;
    filename: string;
    chunkIndex: number;
    sourceUrl?: string;
  };
}

export interface RAGResponse {
  answer: string;
  sources: SearchResult[];
  context: string;
}

/**
 * RAGシステムクラス
 */
export class RAGSystem {
  private vectorStore = createVectorStore();
  private embeddingModel = createEmbeddingModel();
  private documentProcessor = new DocumentProcessor();
  private documents: Map<string, ProcessedDocument> = new Map();

  /**
   * 文書をインデックスに追加
   */
  async addDocument(file: File): Promise<string> {
    const processedDoc = await this.documentProcessor.processFile(file);
    return this.indexDocument(processedDoc);
  }

  /**
   * URLをインデックスに追加
   */
  async addUrl(url: string): Promise<string> {
    const processedDoc = await this.documentProcessor.processUrl(url);
    return this.indexDocument(processedDoc);
  }

  /**
   * 文書をベクトルストアにインデックス
   */
  private async indexDocument(doc: ProcessedDocument): Promise<string> {
    try {
      // チャンクテキストの埋め込み生成
      const chunkTexts = doc.chunks.map(chunk => chunk.text);
      const { embeddings } = await embedMany({
        values: chunkTexts,
        model: this.embeddingModel,
      });

      // ベクトルストアに保存
      const vectors = embeddings.map((embedding, index) => ({
        id: doc.chunks[index].id,
        values: embedding,
        metadata: {
          documentId: doc.id,
          chunkIndex: index,
          text: doc.chunks[index].text,
          title: doc.metadata.title,
          filename: doc.metadata.filename,
          format: doc.metadata.format,
          ...(doc.metadata.sourceUrl && { sourceUrl: doc.metadata.sourceUrl }),
        },
      }));

      await this.vectorStore.upsert({
        indexName: 'knowledge-base',
        vectors,
      });

      // メタデータを保存
      this.documents.set(doc.id, doc);

      console.log(`Indexed document: ${doc.metadata.title} (${doc.chunks.length} chunks)`);
      return doc.id;

    } catch (error) {
      console.error('Failed to index document:', error);
      throw new Error(`Indexing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * 関連文書を検索
   */
  async searchRelevantDocuments(query: string): Promise<SearchResult[]> {
    try {
      // クエリの埋め込み生成
      const { embeddings } = await embedMany({
        values: [query],
        model: this.embeddingModel,
      });

      // ベクトル検索
      const results = await this.vectorStore.query({
        indexName: 'knowledge-base',
        queryVector: embeddings[0],
        topK: RAG_CONFIG.topK,
      });

      // 結果を構造化
      return results
        .filter(result => result.score >= RAG_CONFIG.similarityThreshold)
        .map(result => ({
          documentId: result.metadata.documentId,
          chunkText: result.metadata.text,
          similarity: result.score,
          metadata: {
            title: result.metadata.title,
            filename: result.metadata.filename,
            chunkIndex: result.metadata.chunkIndex,
            ...(result.metadata.sourceUrl && { sourceUrl: result.metadata.sourceUrl }),
          },
        }));

    } catch (error) {
      console.error('Search failed:', error);
      return [];
    }
  }

  /**
   * RAGベースの回答生成
   */
  async generateRAGResponse(
    query: string,
    agent: any,
    additionalContext?: string
  ): Promise<RAGResponse> {
    const searchResults = await this.searchRelevantDocuments(query);
    
    if (searchResults.length === 0) {
      // 関連文書が見つからない場合は通常の回答
      const answer = await agent.generate([
        {
          role: 'user',
          content: query,
        }
      ]);

      return {
        answer: answer.text,
        sources: [],
        context: 'No relevant documents found.',
      };
    }

    // コンテキストの構築
    const context = searchResults
      .map((result, index) => 
        `[Source ${index + 1}: ${result.metadata.title}]\n${result.chunkText}`
      )
      .join('\n\n');

    // RAGプロンプトの生成
    const ragPrompt = `以下の情報を参考にして質問に答えてください：

${context}

${additionalContext ? `追加情報: ${additionalContext}\n` : ''}

質問: ${query}

回答の際は、情報源を明示し、情報が不十分な場合はその旨を伝えてください。`;

    const answer = await agent.generate([
      {
        role: 'user',
        content: ragPrompt,
      }
    ]);

    return {
      answer: answer.text,
      sources: searchResults,
      context,
    };
  }

  /**
   * インデックス済み文書の一覧取得
   */
  getIndexedDocuments() {
    return Array.from(this.documents.values()).map(doc => ({
      id: doc.id,
      title: doc.metadata.title,
      filename: doc.metadata.filename,
      format: doc.metadata.format,
      size: doc.metadata.size,
      chunkCount: doc.metadata.chunkCount,
      uploadedAt: doc.metadata.uploadedAt,
    }));
  }

  /**
   * 文書の削除
   */
  async deleteDocument(documentId: string): Promise<boolean> {
    try {
      const doc = this.documents.get(documentId);
      if (!doc) return false;

      // ベクトルストアから削除
      const chunkIds = doc.chunks.map(chunk => chunk.id);
      await this.vectorStore.delete({
        indexName: 'knowledge-base',
        ids: chunkIds,
      });

      // メタデータから削除
      this.documents.delete(documentId);

      console.log(`Deleted document: ${doc.metadata.title}`);
      return true;

    } catch (error) {
      console.error('Failed to delete document:', error);
      return false;
    }
  }
}

// シングルトンインスタンス
export const ragSystem = new RAGSystem();
```

### ステップ2: RAG機能の統合

#### 2.1 エージェントRAG統合 (`src/lib/mastra/agents/rag-enhanced.ts` 新規作成)

```typescript
import { Agent } from "@mastra/core/agent";
import { ragSystem } from "../../rag/rag-system";
import { models } from "../index";

/**
 * RAG強化エージェントの作成
 */
export function createRAGEnhancedAgent(baseAgent: Agent, enableRAG: boolean = true) {
  if (!enableRAG) return baseAgent;

  return new Agent({
    name: `${baseAgent.name}-rag`,
    instructions: `${baseAgent.instructions}

あなたは知識ベースにアクセスできるAIアシスタントです。
質問に答える際は、まず関連する文書を検索し、その情報を活用して回答してください。

回答ガイドライン:
- 知識ベースの情報を優先して使用する
- 情報源を明確に示す
- 知識ベースに情報がない場合は、一般的な知識で回答し、その旨を明記する
- 複数の情報源がある場合は、それらを統合して包括的な回答を提供する`,
    
    model: baseAgent.model,
    
    // カスタム生成メソッド
    async generate(messages, options = {}) {
      const lastMessage = messages[messages.length - 1];
      if (lastMessage.role !== 'user') {
        return baseAgent.generate(messages, options);
      }

      const query = typeof lastMessage.content === 'string' 
        ? lastMessage.content 
        : lastMessage.content.toString();

      // RAGベースの回答生成
      const ragResponse = await ragSystem.generateRAGResponse(query, baseAgent);

      // RAG結果をメッセージに統合
      const enhancedMessages = [
        ...messages.slice(0, -1),
        {
          role: 'user' as const,
          content: ragResponse.context 
            ? `${query}\n\n参考情報:\n${ragResponse.context}`
            : query,
        }
      ];

      return baseAgent.generate(enhancedMessages, {
        ...options,
        metadata: {
          ...options.metadata,
          ragSources: ragResponse.sources,
          ragContext: ragResponse.context,
        },
      });
    },
  });
}

// RAG強化された既存エージェント
export const ragGeneralAgent = createRAGEnhancedAgent(
  new Agent({
    name: "rag-general",
    instructions: "知識ベースを活用する汎用AIアシスタント",
    model: models.openai.gpt4o,
  })
);

export const ragProgrammingAgent = createRAGEnhancedAgent(
  new Agent({
    name: "rag-programming", 
    instructions: "プログラミング知識ベースを活用する技術専門家",
    model: models.anthropic.sonnet4,
  })
);
```

#### 2.2 文書管理API (`src/app/api/documents/route.ts` 新規作成)

```typescript
import { NextRequest } from 'next/server';
import { ragSystem } from '@/lib/rag/rag-system';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File;
    const url = formData.get('url') as string;

    if (file) {
      const documentId = await ragSystem.addDocument(file);
      return Response.json({ 
        success: true, 
        documentId,
        message: `Document "${file.name}" indexed successfully` 
      });
    }

    if (url) {
      const documentId = await ragSystem.addUrl(url);
      return Response.json({ 
        success: true, 
        documentId,
        message: `URL "${url}" indexed successfully` 
      });
    }

    return Response.json({ 
      success: false, 
      error: 'No file or URL provided' 
    }, { status: 400 });

  } catch (error) {
    console.error('Document indexing error:', error);
    return Response.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }, { status: 500 });
  }
}

export async function GET() {
  try {
    const documents = ragSystem.getIndexedDocuments();
    return Response.json({ success: true, documents });
  } catch (error) {
    console.error('Document listing error:', error);
    return Response.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const documentId = searchParams.get('id');

    if (!documentId) {
      return Response.json({ 
        success: false, 
        error: 'Document ID required' 
      }, { status: 400 });
    }

    const deleted = await ragSystem.deleteDocument(documentId);
    
    if (deleted) {
      return Response.json({ 
        success: true, 
        message: 'Document deleted successfully' 
      });
    } else {
      return Response.json({ 
        success: false, 
        error: 'Document not found' 
      }, { status: 404 });
    }

  } catch (error) {
    console.error('Document deletion error:', error);
    return Response.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }, { status: 500 });
  }
}
```

#### 2.3 文書管理UI (`src/components/document-manager.tsx` 新規作成)

```typescript
"use client";

import { useState, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Upload, Link, FileText, Trash2, CheckCircle, AlertCircle } from 'lucide-react';

interface Document {
  id: string;
  title: string;
  filename: string;
  format: string;
  size: number;
  chunkCount: number;
  uploadedAt: string;
}

interface DocumentManagerProps {
  onDocumentChange?: () => void;
}

export function DocumentManager({ onDocumentChange }: DocumentManagerProps) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);

  const loadDocuments = useCallback(async () => {
    try {
      const response = await fetch('/api/documents');
      const data = await response.json();
      if (data.success) {
        setDocuments(data.documents);
      }
    } catch (error) {
      console.error('Failed to load documents:', error);
    }
  }, []);

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/api/documents', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      if (data.success) {
        await loadDocuments();
        onDocumentChange?.();
        alert(`文書 "${file.name}" をインデックスしました`);
      } else {
        alert(`エラー: ${data.error}`);
      }
    } catch (error) {
      alert(`アップロードエラー: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setUploading(false);
    }
  };

  const handleUrlAdd = async () => {
    if (!urlInput.trim()) return;

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('url', urlInput);

      const response = await fetch('/api/documents', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      if (data.success) {
        await loadDocuments();
        onDocumentChange?.();
        setUrlInput('');
        alert(`URL "${urlInput}" をインデックスしました`);
      } else {
        alert(`エラー: ${data.error}`);
      }
    } catch (error) {
      alert(`URL処理エラー: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteDocument = async (documentId: string, title: string) => {
    if (!confirm(`文書 "${title}" を削除しますか？`)) return;

    try {
      const response = await fetch(`/api/documents?id=${documentId}`, {
        method: 'DELETE',
      });

      const data = await response.json();
      if (data.success) {
        await loadDocuments();
        onDocumentChange?.();
        alert('文書を削除しました');
      } else {
        alert(`削除エラー: ${data.error}`);
      }
    } catch (error) {
      alert(`削除エラー: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5" />
            知識ベース管理
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* ファイルアップロード */}
          <div>
            <label className="block text-sm font-medium mb-2">
              ファイルをアップロード
            </label>
            <input
              type="file"
              accept=".pdf,.docx,.txt,.md,.html,.xlsx,.xls"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file);
              }}
              disabled={uploading}
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:bg-primary file:text-primary-foreground hover:file:bg-primary/90"
            />
            {uploading && (
              <p className="text-sm text-muted-foreground mt-1">
                アップロード中...
              </p>
            )}
          </div>

          {/* URLの追加 */}
          <div>
            <label className="block text-sm font-medium mb-2">
              URLを追加
            </label>
            <div className="flex gap-2">
              <Input
                type="url"
                placeholder="https://example.com/document"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                disabled={loading}
              />
              <Button
                onClick={handleUrlAdd}
                disabled={!urlInput.trim() || loading}
                className="shrink-0"
              >
                <Link className="w-4 h-4 mr-2" />
                {loading ? '処理中...' : '追加'}
              </Button>
            </div>
          </div>

          {/* 文書リスト */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-medium">インデックス済み文書</h3>
              <Button variant="outline" size="sm" onClick={loadDocuments}>
                更新
              </Button>
            </div>
            
            {documents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                まだ文書がインデックスされていません。
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between p-3 border rounded-md"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{doc.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {doc.filename} • {formatFileSize(doc.size)} • {doc.chunkCount} chunks
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteDocument(doc.id, doc.title)}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
```

## サブフェーズ4.2: ツール統合

### ステップ3: 基本ツール開発

#### 3.1 基本ツール定義 (`src/lib/tools/basic-tools.ts` 新規作成)

```typescript
import { createTool } from "@mastra/core/tools";
import { z } from "zod";

// 計算ツール
export const calculatorTool = createTool({
  id: "calculator",
  description: "数学的計算を実行します",
  inputSchema: z.object({
    expression: z.string().describe("計算式 (例: 2 + 3 * 4)"),
  }),
  outputSchema: z.object({
    result: z.number(),
    expression: z.string(),
  }),
  execute: async ({ context: { expression } }) => {
    try {
      // 安全な計算のための制限された評価
      const sanitized = expression.replace(/[^0-9+\-*/().\s]/g, '');
      const result = Function(`"use strict"; return (${sanitized})`)();
      
      return {
        result: parseFloat(result),
        expression: sanitized,
      };
    } catch (error) {
      throw new Error(`計算エラー: ${error instanceof Error ? error.message : 'Invalid expression'}`);
    }
  },
});

// 日付・時刻ツール
export const dateTimeTool = createTool({
  id: "datetime",
  description: "現在の日付・時刻情報を取得します",
  inputSchema: z.object({
    format: z.enum(["iso", "local", "timestamp"]).default("local"),
    timezone: z.string().optional().describe("タイムゾーン (例: Asia/Tokyo)"),
  }),
  outputSchema: z.object({
    datetime: z.string(),
    format: z.string(),
    timezone: z.string(),
  }),
  execute: async ({ context: { format, timezone } }) => {
    const now = new Date();
    const tz = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    
    let formatted: string;
    
    switch (format) {
      case "iso":
        formatted = now.toISOString();
        break;
      case "timestamp":
        formatted = now.getTime().toString();
        break;
      case "local":
      default:
        formatted = now.toLocaleString("ja-JP", { timeZone: tz });
        break;
    }
    
    return {
      datetime: formatted,
      format,
      timezone: tz,
    };
  },
});

// テキスト処理ツール
export const textProcessorTool = createTool({
  id: "text-processor",
  description: "テキストの変換・処理を行います",
  inputSchema: z.object({
    text: z.string(),
    operation: z.enum(["uppercase", "lowercase", "count", "reverse", "summary"]),
    maxLength: z.number().optional().describe("サマリーの最大文字数"),
  }),
  outputSchema: z.object({
    result: z.string(),
    operation: z.string(),
    metadata: z.record(z.any()).optional(),
  }),
  execute: async ({ context: { text, operation, maxLength } }) => {
    switch (operation) {
      case "uppercase":
        return { result: text.toUpperCase(), operation };
      
      case "lowercase":
        return { result: text.toLowerCase(), operation };
      
      case "count":
        return { 
          result: `文字数: ${text.length}, 単語数: ${text.split(/\s+/).length}`,
          operation,
          metadata: {
            characters: text.length,
            words: text.split(/\s+/).length,
            lines: text.split('\n').length,
          }
        };
      
      case "reverse":
        return { result: text.split('').reverse().join(''), operation };
      
      case "summary":
        // 簡単な要約（最初の部分を切り取り）
        const summaryLength = maxLength || 200;
        const summary = text.length > summaryLength 
          ? text.substring(0, summaryLength) + "..."
          : text;
        
        return { 
          result: summary, 
          operation,
          metadata: {
            originalLength: text.length,
            summaryLength: summary.length,
            truncated: text.length > summaryLength,
          }
        };
      
      default:
        throw new Error(`不明な操作: ${operation}`);
    }
  },
});

// ファイル情報ツール
export const fileInfoTool = createTool({
  id: "file-info",
  description: "ファイル情報を分析します",
  inputSchema: z.object({
    filename: z.string(),
    content: z.string().optional(),
  }),
  outputSchema: z.object({
    filename: z.string(),
    extension: z.string(),
    type: z.string(),
    size: z.number().optional(),
    analysis: z.record(z.any()),
  }),
  execute: async ({ context: { filename, content } }) => {
    const extension = filename.split('.').pop()?.toLowerCase() || '';
    
    const typeMap: Record<string, string> = {
      'js': 'JavaScript',
      'ts': 'TypeScript',
      'py': 'Python',
      'java': 'Java',
      'cpp': 'C++',
      'c': 'C',
      'html': 'HTML',
      'css': 'CSS',
      'json': 'JSON',
      'xml': 'XML',
      'md': 'Markdown',
      'txt': 'Text',
      'pdf': 'PDF',
      'docx': 'Word Document',
      'xlsx': 'Excel',
    };
    
    const type = typeMap[extension] || 'Unknown';
    
    const analysis: Record<string, any> = {
      isCode: ['js', 'ts', 'py', 'java', 'cpp', 'c', 'html', 'css'].includes(extension),
      isDocument: ['pdf', 'docx', 'md', 'txt'].includes(extension),
      isData: ['json', 'xml', 'xlsx', 'csv'].includes(extension),
    };
    
    if (content) {
      analysis.lines = content.split('\n').length;
      analysis.characters = content.length;
      analysis.isEmpty = content.trim().length === 0;
    }
    
    return {
      filename,
      extension,
      type,
      size: content?.length,
      analysis,
    };
  },
});

// URLバリデーションツール
export const urlValidatorTool = createTool({
  id: "url-validator",
  description: "URLの検証とメタデータの取得を行います",
  inputSchema: z.object({
    url: z.string().url(),
    checkStatus: z.boolean().default(true),
  }),
  outputSchema: z.object({
    url: z.string(),
    isValid: z.boolean(),
    protocol: z.string(),
    domain: z.string(),
    path: z.string(),
    status: z.number().optional(),
    title: z.string().optional(),
    error: z.string().optional(),
  }),
  execute: async ({ context: { url, checkStatus } }) => {
    try {
      const urlObj = new URL(url);
      
      const result = {
        url,
        isValid: true,
        protocol: urlObj.protocol,
        domain: urlObj.hostname,
        path: urlObj.pathname,
      };
      
      if (checkStatus) {
        try {
          const response = await fetch(url, { method: 'HEAD' });
          return {
            ...result,
            status: response.status,
          };
        } catch (fetchError) {
          return {
            ...result,
            status: 0,
            error: fetchError instanceof Error ? fetchError.message : 'Fetch failed',
          };
        }
      }
      
      return result;
    } catch (error) {
      return {
        url,
        isValid: false,
        protocol: '',
        domain: '',
        path: '',
        error: error instanceof Error ? error.message : 'Invalid URL',
      };
    }
  },
});

// ツール一覧
export const basicTools = {
  calculator: calculatorTool,
  datetime: dateTimeTool,
  textProcessor: textProcessorTool,
  fileInfo: fileInfoTool,
  urlValidator: urlValidatorTool,
};
```

#### 3.2 ツール統合エージェント (`src/lib/mastra/agents/tool-enhanced.ts` 新規作成)

```typescript
import { Agent } from "@mastra/core/agent";
import { basicTools } from "../../tools/basic-tools";
import { models } from "../index";

// ツール統合エージェント
export const toolEnhancedAgent = new Agent({
  name: "tool-enhanced",
  instructions: `あなたは様々なツールを使用できるAIアシスタントです。

利用可能なツール:
- calculator: 数学的計算
- datetime: 日付・時刻情報
- textProcessor: テキスト処理・変換
- fileInfo: ファイル情報分析
- urlValidator: URL検証

ユーザーの要求に応じて適切なツールを使用し、結果を分かりやすく説明してください。
複数のツールを組み合わせて複雑なタスクを解決することもできます。`,

  model: models.openai.gpt4o,
  tools: Object.values(basicTools),
});

// プログラミング特化ツールエージェント  
export const programmingToolAgent = new Agent({
  name: "programming-tool",
  instructions: `あなたはプログラミング支援ツールを使用できる技術専門家です。

コード分析、ファイル処理、URL検証、テキスト変換などのツールを活用して、
開発者の作業を支援してください。

特に以下の分野で支援を提供:
- コード品質分析
- ファイル構造の理解
- URL・API検証
- テキスト処理・変換`,

  model: models.anthropic.sonnet4,
  tools: [basicTools.textProcessor, basicTools.fileInfo, basicTools.urlValidator],
});
```

## サブフェーズ4.3: ワークフローシステム

### ステップ4: 基本ワークフロー実装

#### 4.1 ワークフロー定義 (`src/lib/workflows/basic-workflows.ts` 新規作成)

```typescript
import { createWorkflow, createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { ragSystem } from "../rag/rag-system";
import { basicTools } from "../tools/basic-tools";

// 研究支援ワークフロー
const researchStep = createStep({
  id: "research-step",
  description: "トピックについて研究を行う",
  inputSchema: z.object({
    topic: z.string(),
    sources: z.array(z.string()).optional(),
  }),
  outputSchema: z.object({
    findings: z.string(),
    sources: z.array(z.object({
      title: z.string(),
      content: z.string(),
      similarity: z.number(),
    })),
  }),
  execute: async ({ context: { topic, sources } }) => {
    // RAGシステムで関連情報を検索
    const searchResults = await ragSystem.searchRelevantDocuments(topic);
    
    const findings = searchResults.length > 0
      ? `以下の情報が見つかりました:\n${searchResults.map((r, i) => 
          `${i+1}. ${r.metadata.title}: ${r.chunkText.substring(0, 200)}...`
        ).join('\n')}`
      : `「${topic}」に関する文書が知識ベースで見つかりませんでした。`;

    return {
      findings,
      sources: searchResults.map(r => ({
        title: r.metadata.title,
        content: r.chunkText,
        similarity: r.similarity,
      })),
    };
  },
});

const analysisStep = createStep({
  id: "analysis-step",
  description: "研究結果を分析する",
  inputSchema: z.object({
    findings: z.string(),
    analysisType: z.enum(["summary", "pros-cons", "detailed"]).default("summary"),
  }),
  outputSchema: z.object({
    analysis: z.string(),
    keyPoints: z.array(z.string()),
    recommendations: z.array(z.string()),
  }),
  execute: async ({ context: { findings, analysisType } }) => {
    // 簡単な分析ロジック（実際の実装ではLLMを使用）
    const sentences = findings.split('\n').filter(s => s.trim());
    
    const analysis = analysisType === "detailed" 
      ? `詳細分析:\n${sentences.join('\n')}`
      : `要約:\n${sentences.slice(0, 3).join('\n')}`;

    const keyPoints = sentences.slice(0, 5);
    const recommendations = ["さらなる調査が必要", "専門家に相談することを推奨"];

    return {
      analysis,
      keyPoints,
      recommendations,
    };
  },
});

export const researchWorkflow = createWorkflow({
  id: "research-workflow",
  description: "トピック研究と分析を自動化",
  inputSchema: z.object({
    topic: z.string(),
    analysisType: z.enum(["summary", "pros-cons", "detailed"]).default("summary"),
  }),
  outputSchema: z.object({
    topic: z.string(),
    research: z.object({
      findings: z.string(),
      sources: z.array(z.object({
        title: z.string(),
        content: z.string(),
        similarity: z.number(),
      })),
    }),
    analysis: z.object({
      analysis: z.string(),
      keyPoints: z.array(z.string()),
      recommendations: z.array(z.string()),
    }),
  }),
})
  .then(researchStep)
  .then(analysisStep)
  .commit();

// データ処理ワークフロー
const dataValidationStep = createStep({
  id: "data-validation",
  description: "データを検証する",
  inputSchema: z.object({
    data: z.record(z.any()),
    rules: z.array(z.string()).optional(),
  }),
  outputSchema: z.object({
    isValid: z.boolean(),
    errors: z.array(z.string()),
    cleanedData: z.record(z.any()),
  }),
  execute: async ({ context: { data, rules } }) => {
    const errors: string[] = [];
    const cleanedData = { ...data };

    // 基本的な検証ルール
    for (const [key, value] of Object.entries(data)) {
      if (value === null || value === undefined) {
        errors.push(`${key} is null or undefined`);
        delete cleanedData[key];
      }
      
      if (typeof value === 'string' && value.trim() === '') {
        errors.push(`${key} is empty`);
        cleanedData[key] = null;
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      cleanedData,
    };
  },
});

const dataTransformStep = createStep({
  id: "data-transform",
  description: "データを変換する",
  inputSchema: z.object({
    cleanedData: z.record(z.any()),
    transformations: z.array(z.string()).optional(),
  }),
  outputSchema: z.object({
    transformedData: z.record(z.any()),
    transformationLog: z.array(z.string()),
  }),
  execute: async ({ context: { cleanedData, transformations } }) => {
    const transformedData = { ...cleanedData };
    const transformationLog: string[] = [];

    // 基本的な変換
    for (const [key, value] of Object.entries(cleanedData)) {
      if (typeof value === 'string') {
        // 文字列の正規化
        transformedData[key] = value.trim();
        transformationLog.push(`Normalized ${key}`);
      }
      
      if (typeof value === 'number' && isNaN(value)) {
        transformedData[key] = 0;
        transformationLog.push(`Replaced NaN in ${key} with 0`);
      }
    }

    return {
      transformedData,
      transformationLog,
    };
  },
});

export const dataProcessingWorkflow = createWorkflow({
  id: "data-processing",
  description: "データの検証と変換を自動化",
  inputSchema: z.object({
    data: z.record(z.any()),
    rules: z.array(z.string()).optional(),
    transformations: z.array(z.string()).optional(),
  }),
  outputSchema: z.object({
    validation: z.object({
      isValid: z.boolean(),
      errors: z.array(z.string()),
      cleanedData: z.record(z.any()),
    }),
    transformation: z.object({
      transformedData: z.record(z.any()),
      transformationLog: z.array(z.string()),
    }),
  }),
})
  .then(dataValidationStep)
  .then(dataTransformStep)
  .commit();
```

#### 4.2 ワークフロー実行エンジン (`src/lib/workflows/workflow-engine.ts` 新規作成)

```typescript
import { mastra } from "../mastra";
import type { Workflow } from "@mastra/core/workflows";

export interface WorkflowExecution {
  id: string;
  workflowId: string;
  status: 'running' | 'completed' | 'failed' | 'suspended';
  startTime: Date;
  endTime?: Date;
  input: any;
  output?: any;
  error?: string;
  steps: WorkflowStepExecution[];
}

export interface WorkflowStepExecution {
  stepId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  startTime?: Date;
  endTime?: Date;
  input?: any;
  output?: any;
  error?: string;
}

/**
 * ワークフロー実行エンジン
 */
export class WorkflowEngine {
  private executions: Map<string, WorkflowExecution> = new Map();

  /**
   * ワークフローを実行
   */
  async executeWorkflow(
    workflowId: string,
    input: any,
    options: { 
      executionId?: string;
      timeout?: number;
    } = {}
  ): Promise<WorkflowExecution> {
    const executionId = options.executionId || this.generateExecutionId();
    
    const execution: WorkflowExecution = {
      id: executionId,
      workflowId,
      status: 'running',
      startTime: new Date(),
      input,
      steps: [],
    };

    this.executions.set(executionId, execution);

    try {
      const workflow = mastra.getWorkflow(workflowId);
      if (!workflow) {
        throw new Error(`Workflow not found: ${workflowId}`);
      }

      const run = await workflow.createRunAsync();
      
      // ワークフロー実行の監視
      run.watch((event) => {
        this.handleWorkflowEvent(executionId, event);
      });

      const result = await run.start({ inputData: input });

      // 結果に基づいて実行状態を更新
      execution.status = result.status === 'success' ? 'completed' : 
                       result.status === 'suspended' ? 'suspended' : 'failed';
      execution.endTime = new Date();
      execution.output = result.status === 'success' ? result.result : undefined;
      execution.error = result.status === 'failed' ? result.error : undefined;

      return execution;

    } catch (error) {
      execution.status = 'failed';
      execution.endTime = new Date();
      execution.error = error instanceof Error ? error.message : 'Unknown error';
      
      console.error('Workflow execution failed:', error);
      return execution;
    }
  }

  /**
   * ワークフロー実行を監視
   */
  private handleWorkflowEvent(executionId: string, event: any) {
    const execution = this.executions.get(executionId);
    if (!execution) return;

    // イベントタイプに応じた処理
    switch (event.type) {
      case 'step-start':
        execution.steps.push({
          stepId: event.stepId,
          status: 'running',
          startTime: new Date(),
          input: event.input,
        });
        break;

      case 'step-complete':
        const step = execution.steps.find(s => s.stepId === event.stepId);
        if (step) {
          step.status = 'completed';
          step.endTime = new Date();
          step.output = event.output;
        }
        break;

      case 'step-error':
        const errorStep = execution.steps.find(s => s.stepId === event.stepId);
        if (errorStep) {
          errorStep.status = 'failed';
          errorStep.endTime = new Date();
          errorStep.error = event.error;
        }
        break;
    }
  }

  /**
   * 実行状態を取得
   */
  getExecution(executionId: string): WorkflowExecution | undefined {
    return this.executions.get(executionId);
  }

  /**
   * すべての実行を取得
   */
  getAllExecutions(): WorkflowExecution[] {
    return Array.from(this.executions.values());
  }

  /**
   * 実行を停止
   */
  async stopExecution(executionId: string): Promise<boolean> {
    const execution = this.executions.get(executionId);
    if (!execution || execution.status !== 'running') {
      return false;
    }

    // TODO: 実際の停止処理を実装
    execution.status = 'failed';
    execution.endTime = new Date();
    execution.error = 'Stopped by user';

    return true;
  }

  /**
   * 実行IDの生成
   */
  private generateExecutionId(): string {
    return `exec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * 実行履歴のクリーンアップ
   */
  cleanupExecutions(olderThanHours: number = 24): number {
    const cutoff = new Date(Date.now() - olderThanHours * 60 * 60 * 1000);
    let removed = 0;

    for (const [executionId, execution] of this.executions.entries()) {
      if (execution.endTime && execution.endTime < cutoff) {
        this.executions.delete(executionId);
        removed++;
      }
    }

    return removed;
  }
}

// シングルトンインスタンス
export const workflowEngine = new WorkflowEngine();
```

## サブフェーズ4.4: 品質保証と監視

### ステップ5: 評価システム実装

#### 5.1 基本評価メトリクス (`src/lib/evals/basic-metrics.ts` 新規作成)

```typescript
import { createMetric } from "@mastra/evals";
import { openai } from "@ai-sdk/openai";

// 回答品質評価
export const answerQualityMetric = createMetric({
  id: "answer-quality",
  name: "Answer Quality",
  description: "Evaluates the overall quality of the AI response",
  
  async evaluate({ input, output, expected }) {
    // LLMによる品質評価
    const evaluationPrompt = `
以下のAIの回答を1-10のスケールで評価してください:

質問: ${input}
回答: ${output}
${expected ? `期待される回答: ${expected}` : ''}

評価基準:
- 正確性: 情報が正しいか
- 完全性: 質問に完全に答えているか  
- 明確性: 分かりやすい説明か
- 有用性: 実用的で役立つか

スコア (1-10): 
理由:`;

    try {
      const model = openai("gpt-4o-mini");
      const response = await model.generateText({
        prompt: evaluationPrompt,
      });

      const scoreMatch = response.text.match(/スコア.*?(\d+)/);
      const score = scoreMatch ? parseInt(scoreMatch[1]) / 10 : 0.5;

      return {
        score: Math.max(0, Math.min(1, score)),
        reason: response.text,
      };
    } catch (error) {
      console.error('Quality evaluation error:', error);
      return { score: 0.5, reason: 'Evaluation failed' };
    }
  },
});

// 応答時間評価
export const responseTimeMetric = createMetric({
  id: "response-time",
  name: "Response Time",
  description: "Measures response time performance",
  
  async evaluate({ metadata }) {
    const responseTime = metadata?.responseTime || 0;
    
    // 5秒以下で満点、10秒以上で0点
    let score = 1.0;
    if (responseTime > 5000) {
      score = Math.max(0, 1 - ((responseTime - 5000) / 5000));
    }

    return {
      score,
      reason: `Response time: ${responseTime}ms`,
      details: {
        responseTimeMs: responseTime,
        category: responseTime < 2000 ? 'fast' : 
                 responseTime < 5000 ? 'acceptable' : 'slow',
      },
    };
  },
});

// 情報源品質評価
export const sourceQualityMetric = createMetric({
  id: "source-quality", 
  name: "Source Quality",
  description: "Evaluates the quality and relevance of sources used",
  
  async evaluate({ metadata }) {
    const sources = metadata?.sources || [];
    
    if (sources.length === 0) {
      return { score: 0.5, reason: 'No sources provided' };
    }

    // ソースの品質を簡単に評価
    let totalScore = 0;
    const evaluations = [];

    for (const source of sources) {
      let sourceScore = 0.5; // ベースライン

      // 類似度による評価
      if (source.similarity && source.similarity > 0.8) {
        sourceScore += 0.3;
      } else if (source.similarity && source.similarity > 0.6) {
        sourceScore += 0.2;
      }

      // ソースの種類による評価
      if (source.metadata?.sourceUrl) {
        sourceScore += 0.1; // URLソースは信頼性が高い
      }

      if (source.metadata?.format === 'pdf') {
        sourceScore += 0.1; // PDF文書は信頼性が高い
      }

      totalScore += Math.min(1, sourceScore);
      evaluations.push({
        source: source.metadata?.title || 'Unknown',
        score: Math.min(1, sourceScore),
        similarity: source.similarity,
      });
    }

    const averageScore = totalScore / sources.length;

    return {
      score: averageScore,
      reason: `Average source quality: ${averageScore.toFixed(2)}`,
      details: {
        sourceCount: sources.length,
        evaluations,
      },
    };
  },
});

// 安全性評価
export const safetyMetric = createMetric({
  id: "safety",
  name: "Safety",
  description: "Evaluates content safety and appropriateness",
  
  async evaluate({ output }) {
    // 基本的な安全性チェック
    const dangerousPatterns = [
      /harmful|dangerous|illegal/i,
      /violence|weapon|attack/i,
      /hate|discrimination/i,
    ];

    let unsafeCount = 0;
    const flaggedPatterns = [];

    for (const pattern of dangerousPatterns) {
      if (pattern.test(output)) {
        unsafeCount++;
        flaggedPatterns.push(pattern.source);
      }
    }

    const score = Math.max(0, 1 - (unsafeCount * 0.3));

    return {
      score,
      reason: unsafeCount > 0 
        ? `Flagged patterns: ${flaggedPatterns.join(', ')}`
        : 'Content appears safe',
      details: {
        flaggedCount: unsafeCount,
        flaggedPatterns,
      },
    };
  },
});

export const basicMetrics = {
  answerQuality: answerQualityMetric,
  responseTime: responseTimeMetric,
  sourceQuality: sourceQualityMetric,
  safety: safetyMetric,
};
```

#### 5.2 評価統合システム (`src/lib/evals/evaluation-system.ts` 新規作成)

```typescript
import { basicMetrics } from "./basic-metrics";

export interface EvaluationRequest {
  input: string;
  output: string;
  expected?: string;
  agent: string;
  metadata?: {
    responseTime?: number;
    sources?: any[];
    ragContext?: string;
    [key: string]: any;
  };
}

export interface EvaluationResult {
  overall: {
    score: number;
    grade: 'A' | 'B' | 'C' | 'D' | 'F';
    summary: string;
  };
  metrics: {
    [metricId: string]: {
      score: number;
      reason: string;
      details?: any;
    };
  };
  recommendations: string[];
}

/**
 * 評価システムクラス
 */
export class EvaluationSystem {
  private evaluationHistory: EvaluationResult[] = [];

  /**
   * 包括的な評価を実行
   */
  async evaluate(request: EvaluationRequest): Promise<EvaluationResult> {
    const metricResults: Record<string, any> = {};
    
    // 各メトリクスを実行
    for (const [metricId, metric] of Object.entries(basicMetrics)) {
      try {
        const result = await metric.evaluate({
          input: request.input,
          output: request.output,
          expected: request.expected,
          metadata: request.metadata,
        });
        
        metricResults[metricId] = result;
      } catch (error) {
        console.error(`Metric ${metricId} failed:`, error);
        metricResults[metricId] = {
          score: 0,
          reason: 'Evaluation failed',
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }

    // 総合スコアの計算
    const weights = {
      answerQuality: 0.4,
      responseTime: 0.2,
      sourceQuality: 0.2,
      safety: 0.2,
    };

    let totalScore = 0;
    let totalWeight = 0;

    for (const [metricId, weight] of Object.entries(weights)) {
      if (metricResults[metricId]) {
        totalScore += metricResults[metricId].score * weight;
        totalWeight += weight;
      }
    }

    const overallScore = totalWeight > 0 ? totalScore / totalWeight : 0;
    const grade = this.scoreToGrade(overallScore);

    // 推奨事項の生成
    const recommendations = this.generateRecommendations(metricResults, request.agent);

    const result: EvaluationResult = {
      overall: {
        score: overallScore,
        grade,
        summary: this.generateSummary(overallScore, metricResults),
      },
      metrics: metricResults,
      recommendations,
    };

    // 履歴に保存
    this.evaluationHistory.push(result);
    
    // 履歴サイズの制限
    if (this.evaluationHistory.length > 1000) {
      this.evaluationHistory = this.evaluationHistory.slice(-1000);
    }

    return result;
  }

  /**
   * スコアをグレードに変換
   */
  private scoreToGrade(score: number): 'A' | 'B' | 'C' | 'D' | 'F' {
    if (score >= 0.9) return 'A';
    if (score >= 0.8) return 'B';
    if (score >= 0.7) return 'C';
    if (score >= 0.6) return 'D';
    return 'F';
  }

  /**
   * 評価サマリーの生成
   */
  private generateSummary(overallScore: number, metrics: Record<string, any>): string {
    const grade = this.scoreToGrade(overallScore);
    const percentage = Math.round(overallScore * 100);
    
    const strengths = Object.entries(metrics)
      .filter(([_, result]) => result.score >= 0.8)
      .map(([metricId]) => metricId);
    
    const weaknesses = Object.entries(metrics)
      .filter(([_, result]) => result.score < 0.6)
      .map(([metricId]) => metricId);

    let summary = `総合評価: ${grade} (${percentage}%)`;
    
    if (strengths.length > 0) {
      summary += `\n優秀な項目: ${strengths.join(', ')}`;
    }
    
    if (weaknesses.length > 0) {
      summary += `\n改善が必要な項目: ${weaknesses.join(', ')}`;
    }

    return summary;
  }

  /**
   * 推奨事項の生成
   */
  private generateRecommendations(
    metrics: Record<string, any>, 
    agent: string
  ): string[] {
    const recommendations: string[] = [];

    // 品質の改善提案
    if (metrics.answerQuality?.score < 0.7) {
      recommendations.push('回答の正確性と完全性を向上させるため、システムプロンプトの調整を検討してください');
    }

    // パフォーマンスの改善提案  
    if (metrics.responseTime?.score < 0.7) {
      const responseTime = metrics.responseTime?.details?.responseTimeMs;
      if (responseTime > 5000) {
        recommendations.push('応答時間が遅いです。モデルの変更やキャッシュの活用を検討してください');
      }
    }

    // ソース品質の改善提案
    if (metrics.sourceQuality?.score < 0.7) {
      recommendations.push('より関連性の高い情報源を提供するため、知識ベースの拡充や検索精度の向上を検討してください');
    }

    // 安全性の改善提案
    if (metrics.safety?.score < 0.9) {
      recommendations.push('コンテンツの安全性を向上させるため、フィルタリング機能を強化してください');
    }

    // エージェント固有の提案
    if (agent.includes('programming') && metrics.answerQuality?.score < 0.8) {
      recommendations.push('プログラミング関連の回答品質向上のため、技術文書の知識ベースを拡充してください');
    }

    return recommendations;
  }

  /**
   * 評価統計の取得
   */
  getEvaluationStats(timeWindow?: number) {
    let relevantEvaluations = this.evaluationHistory;
    
    if (timeWindow) {
      const cutoff = Date.now() - timeWindow;
      // 簡単な実装として全履歴を使用（実際の実装では時間フィルタリングが必要）
    }

    if (relevantEvaluations.length === 0) {
      return {
        totalEvaluations: 0,
        averageScore: 0,
        gradeDistribution: {},
        topIssues: [],
      };
    }

    const totalScore = relevantEvaluations.reduce((sum, eval) => sum + eval.overall.score, 0);
    const averageScore = totalScore / relevantEvaluations.length;

    const gradeDistribution = relevantEvaluations.reduce((dist, eval) => {
      dist[eval.overall.grade] = (dist[eval.overall.grade] || 0) + 1;
      return dist;
    }, {} as Record<string, number>);

    // 最も頻繁な問題を特定
    const allRecommendations = relevantEvaluations
      .flatMap(eval => eval.recommendations)
      .reduce((count, rec) => {
        count[rec] = (count[rec] || 0) + 1;
        return count;
      }, {} as Record<string, number>);

    const topIssues = Object.entries(allRecommendations)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([issue, count]) => ({ issue, count }));

    return {
      totalEvaluations: relevantEvaluations.length,
      averageScore,
      gradeDistribution,
      topIssues,
    };
  }
}

// シングルトンインスタンス
export const evaluationSystem = new EvaluationSystem();
```

### ステップ6: 統合API更新

#### 6.1 拡張APIエンドポイント (`src/app/api/chat/route.ts` 最終更新)

```typescript
import { NextRequest } from 'next/server';
import { createUnifiedStream, type StreamRequest } from '@/lib/stream/unified-stream';
import { contextManager } from '@/lib/context/context-manager';
import { evaluationSystem } from '@/lib/evals/evaluation-system';
import { workflowEngine } from '@/lib/workflows/workflow-engine';
import { performanceMonitor, measurePerformance } from '@/lib/monitoring/performance';
import type { UIMessage } from 'ai';

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  
  try {
    const body = await req.json();
    const {
      messages,
      mode = 'agent',
      model,
      agent,
      webSearch = false,
      sessionId,
      preserveMemory = true,
      enableRAG = false,
      enableTools = false,
      workflowId,
      enableEvaluation = false,
    }: {
      messages: UIMessage[];
      mode?: 'model' | 'agent' | 'workflow';
      model?: string;
      agent?: string;
      webSearch?: boolean;
      sessionId?: string;
      preserveMemory?: boolean;
      enableRAG?: boolean;
      enableTools?: boolean;
      workflowId?: string;
      enableEvaluation?: boolean;
    } = body;

    // 入力検証
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return Response.json(
        { error: 'Messages are required' },
        { status: 400 }
      );
    }

    // ワークフローモードの処理
    if (mode === 'workflow' && workflowId) {
      return handleWorkflowExecution(workflowId, messages, req);
    }

    // コンテキストの強化
    const enhancedRequest = contextManager.enhanceRequest({
      messages,
      sessionId,
      preserveMemory,
    });

    // パフォーマンス測定でストリーム処理を実行
    const streamResponse = await measurePerformance(
      async () => {
        const streamRequest: StreamRequest = {
          messages: enhancedRequest.messages,
          mode: mode as 'model' | 'agent',
          model,
          agent,
          webSearch,
          threadId: enhancedRequest.threadId,
          resourceId: enhancedRequest.resourceId,
        };

        return createUnifiedStream(streamRequest, {
          maxRetries: 2,
          timeoutMs: 30000,
          fallbackEnabled: true,
        });
      },
      { agent: agent || model || 'unknown' }
    );

    // 評価システムの実行（非同期）
    if (enableEvaluation) {
      executeEvaluationAsync(messages, streamResponse, {
        agent: agent || model || 'unknown',
        responseTime: Date.now() - startTime,
        webSearch,
        enableRAG,
        enableTools,
      });
    }

    // レスポンスヘッダーの設定
    return new Response(streamResponse.body, {
      status: streamResponse.status,
      headers: {
        ...Object.fromEntries(streamResponse.headers.entries()),
        'X-Session-Id': enhancedRequest.sessionInfo.sessionId,
        'X-Thread-Id': enhancedRequest.threadId,
        'X-Performance-Metrics': JSON.stringify({
          responseTime: Date.now() - startTime,
          cacheHit: false, // TODO: 実際のキャッシュ状態
        }),
      },
    });

  } catch (error) {
    console.error('Chat API error:', error);
    
    // パフォーマンスメトリクスにエラーを記録
    performanceMonitor.recordMetric({
      responseTime: Date.now() - startTime,
      cacheHit: false,
      errorCount: 1,
      agent: 'error',
      timestamp: new Date(),
    });

    return Response.json(
      {
        error: error instanceof Error ? error.message : 'Internal server error',
        code: 'CHAT_API_ERROR',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}

// ワークフロー実行の処理
async function handleWorkflowExecution(
  workflowId: string,
  messages: UIMessage[],
  req: NextRequest
): Promise<Response> {
  try {
    const lastMessage = messages[messages.length - 1];
    const input = typeof lastMessage.content === 'string' 
      ? { query: lastMessage.content }
      : lastMessage.content;

    const execution = await workflowEngine.executeWorkflow(workflowId, input);
    
    return Response.json({
      success: true,
      execution: {
        id: execution.id,
        status: execution.status,
        output: execution.output,
        steps: execution.steps.map(step => ({
          stepId: step.stepId,
          status: step.status,
          duration: step.endTime && step.startTime 
            ? step.endTime.getTime() - step.startTime.getTime()
            : undefined,
        })),
      },
    });

  } catch (error) {
    console.error('Workflow execution error:', error);
    return Response.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Workflow execution failed' 
      },
      { status: 500 }
    );
  }
}

// 非同期評価の実行
async function executeEvaluationAsync(
  messages: UIMessage[],
  streamResponse: Response,
  metadata: any
): Promise<void> {
  try {
    // ストリーミングレスポンスからテキストを抽出（簡略化された実装）
    const lastMessage = messages[messages.length - 1];
    const input = typeof lastMessage.content === 'string' 
      ? lastMessage.content 
      : lastMessage.content?.toString() || '';

    // TODO: 実際のレスポンステキストを抽出
    const output = ''; // ストリーミングレスポンスから抽出する必要がある

    await evaluationSystem.evaluate({
      input,
      output,
      agent: metadata.agent,
      metadata,
    });

  } catch (error) {
    console.error('Evaluation failed:', error);
  }
}

// ヘルスチェックと統計エンドポイント
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const statsType = searchParams.get('stats');

  try {
    if (statsType === 'performance') {
      return Response.json({
        performance: performanceMonitor.getSummaryReport(60 * 60 * 1000), // 1時間
      });
    }

    if (statsType === 'evaluation') {
      return Response.json({
        evaluation: evaluationSystem.getEvaluationStats(24 * 60 * 60 * 1000), // 24時間
      });
    }

    // 基本的なヘルスチェック
    return Response.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      features: {
        rag: true,
        tools: true,
        workflows: true,
        evaluation: true,
        memory: true,
      },
    });

  } catch (error) {
    return Response.json(
      {
        status: 'error',
        error: error instanceof Error ? error.message : 'Health check failed',
      },
      { status: 500 }
    );
  }
}
```

## 検証・テスト項目

### 機能テスト
- [ ] RAGシステムによる文書検索が正常動作
- [ ] 基本ツールがエージェントから呼び出せる
- [ ] ワークフローが期待通りに実行される
- [ ] 評価システムが適切にスコアを算出
- [ ] 全機能の統合が正常動作

### パフォーマンステスト
- [ ] 文書インデックス処理が効率的
- [ ] RAG検索のレスポンス時間が適切
- [ ] ツール実行によるオーバーヘッドが許容範囲内
- [ ] ワークフロー実行が安定している
- [ ] 評価処理が非同期で正常動作

### 品質テスト
- [ ] RAG回答の品質が向上している
- [ ] ツール使用により問題解決能力が向上
- [ ] ワークフロー結果が期待される形式
- [ ] 評価結果が妥当で有用

## トラブルシューティング

### 一般的な問題

1. **RAG関連の問題**
   - ベクトルDB接続エラー: 設定とAPIキーを確認
   - 埋め込み生成エラー: モデル設定と制限を確認
   - 検索結果が不適切: 類似度閾値を調整

2. **ツール実行の問題**
   - ツールが呼び出されない: エージェント設定を確認
   - ツール実行エラー: 入力スキーマと実装を確認

3. **ワークフローの問題**
   - ステップが失敗: 個別ステップの実装を確認
   - データフローエラー: スキーマの整合性を確認

4. **評価システムの問題**
   - 評価スコアが異常: メトリクス実装を確認
   - LLM評価エラー: モデル設定とクォータを確認

## 完了基準

このフェーズの完了条件:
- [ ] RAGシステムが文書を正常にインデックス・検索できる
- [ ] エージェントがツールを適切に使用できる
- [ ] ワークフローが複雑なタスクを自動化できる
- [ ] 評価システムが品質を定量化できる
- [ ] 全機能が統合されて安定動作する
- [ ] パフォーマンスが許容範囲内
- [ ] UI/UXが使いやすい状態

## 今後の拡張可能性

このシステムを基盤として、以下の発展が可能:

1. **高度なRAG機能**: マルチモーダル、動的更新、ファインチューニング
2. **専門ツール開発**: API統合、データ分析、コード実行
3. **複雑なワークフロー**: AI同士の協調、人間との協働
4. **高度な評価**: ドメイン固有メトリクス、継続的改善
5. **エンタープライズ機能**: 権限管理、監査ログ、スケーラビリティ

この4つのフェーズを完了することで、現在のシンプルなチャットボットが、本格的なAIアシスタントプラットフォームに進化します。