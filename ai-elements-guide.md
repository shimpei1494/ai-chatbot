# AI Elements コンポーネントガイド

このファイルはAIチャットボットアプリケーションで使用される `ai-elements` コンポーネントの詳細ガイドです。

## 概要

`/src/components/ai-elements/` には、AIチャット機能に特化したUIコンポーネントが含まれています。これらのコンポーネントは shadcn/ui をベースに構築され、AI SDK と連携してリアルタイムなチャット体験を提供します。

## コンポーネント一覧

### 1. Actions（アクション）
**ファイル**: `actions.tsx`  
**用途**: メッセージやレスポンスに対するアクション（コピー、編集など）

#### 主要コンポーネント
- `Actions` - アクションボタンのコンテナ
- `Action` - 個別のアクションボタン（ツールチップ付き）

#### 使用例
```jsx
<Actions>
  <Action tooltip="Copy message" onClick={handleCopy}>
    <CopyIcon />
  </Action>
  <Action tooltip="Edit message" onClick={handleEdit}>
    <EditIcon />  
  </Action>
</Actions>
```

### 2. Branch（分岐）
**ファイル**: `branch.tsx`  
**用途**: AIの複数の回答候補を切り替え表示

#### 主要コンポーネント
- `Branch` - 分岐表示のコンテナ
- `BranchMessages` - 分岐メッセージの表示
- `BranchSelector` - 分岐選択UI
- `BranchPrevious` / `BranchNext` - 前後切り替えボタン
- `BranchPage` - 現在の分岐番号表示

#### 使用例
```jsx
<Branch defaultBranch={0} onBranchChange={(index) => console.log(index)}>
  <BranchMessages>
    {responses.map((response) => (
      <Message key={response.id}>{response.content}</Message>
    ))}
  </BranchMessages>
  <BranchSelector from="assistant">
    <BranchPrevious />
    <BranchPage />
    <BranchNext />
  </BranchSelector>
</Branch>
```

### 3. Code Block（コードブロック）
**ファイル**: `code-block.tsx`  
**用途**: コードのシンタックスハイライトとコピー機能

#### 主要コンポーネント
- `CodeBlock` - コード表示コンテナ（ライト/ダークテーマ対応）
- `CodeBlockCopyButton` - コピーボタン

#### 使用例
```jsx
<CodeBlock code={codeString} language="javascript" showLineNumbers>
  <CodeBlockCopyButton />
</CodeBlock>
```

### 4. Conversation（会話）
**ファイル**: `conversation.tsx`  
**用途**: チャット画面のメインレイアウト

#### 主要コンポーネント
- `Conversation` - 会話全体のコンテナ（スクロール自動調整）
- `ConversationContent` - メッセージ表示エリア
- `ConversationScrollButton` - 最下部スクロールボタン

#### 使用例
```jsx
<Conversation>
  <ConversationContent>
    {messages.map((message) => (
      <Message key={message.id}>{message.content}</Message>
    ))}
  </ConversationContent>
  <ConversationScrollButton />
</Conversation>
```

### 5. Image（画像）
**ファイル**: `image.tsx`  
**用途**: AI生成画像の表示

#### 使用例
```jsx
<Image 
  base64={imageData.base64}
  mediaType={imageData.mediaType}
  alt="Generated image"
  className="rounded-lg"
/>
```

### 6. Inline Citation（引用）
**ファイル**: `inline-citation.tsx`  
**用途**: テキスト内引用の表示（ホバーカード付き）

#### 主要コンポーネント
- `InlineCitation` - 引用全体のコンテナ
- `InlineCitationText` - 引用対象テキスト
- `InlineCitationCard` - ホバーカード
- `InlineCitationCardTrigger` - トリガーバッジ
- `InlineCitationCarousel` - 複数ソースのカルーセル表示
- `InlineCitationSource` - 個別ソース情報
- `InlineCitationQuote` - 引用文

#### 使用例
```jsx
<InlineCitation>
  <InlineCitationText>引用対象のテキスト</InlineCitationText>
  <InlineCitationCard>
    <InlineCitationCardTrigger sources={['https://example.com']} />
    <InlineCitationCardBody>
      <InlineCitationSource 
        title="Example Site"
        url="https://example.com"
        description="サンプル説明"
      />
    </InlineCitationCardBody>
  </InlineCitationCard>
</InlineCitation>
```

### 7. Loader（ローダー）
**ファイル**: `loader.tsx`  
**用途**: AI応答中の読み込み表示

#### 使用例
```jsx
{status === "streaming" && <Loader size={24} />}
```

### 8. Message（メッセージ）
**ファイル**: `message.tsx`  
**用途**: チャットメッセージの表示

#### 主要コンポーネント
- `Message` - メッセージ全体のコンテナ（ユーザー/アシスタント切り替え）
- `MessageContent` - メッセージ内容
- `MessageAvatar` - ユーザーアバター

#### 使用例
```jsx
<Message from="assistant">
  <MessageContent>
    <Response>{message.text}</Response>
  </MessageContent>
</Message>
```

### 9. Prompt Input（入力フォーム）
**ファイル**: `prompt-input.tsx`  
**用途**: ユーザー入力フォーム

#### 主要コンポーネント
- `PromptInput` - フォーム全体
- `PromptInputTextarea` - テキスト入力エリア（Enter送信対応）
- `PromptInputToolbar` - ツールバー
- `PromptInputTools` - ツールボタン群
- `PromptInputButton` - 個別ツールボタン
- `PromptInputModelSelect*` - モデル選択コンポーネント群
- `PromptInputSubmit` - 送信ボタン

#### 使用例
```jsx
<PromptInput onSubmit={handleSubmit}>
  <PromptInputTextarea 
    value={input}
    onChange={(e) => setInput(e.target.value)}
    placeholder="メッセージを入力..."
  />
  <PromptInputToolbar>
    <PromptInputTools>
      <PromptInputButton onClick={toggleWebSearch}>
        <SearchIcon />
      </PromptInputButton>
    </PromptInputTools>
    <PromptInputSubmit disabled={!input} />
  </PromptInputToolbar>
</PromptInput>
```

### 10. Reasoning（推論）
**ファイル**: `reasoning.tsx`  
**用途**: AI推論プロセスの表示（折りたたみ式）

#### 主要コンポーネント
- `Reasoning` - 推論全体のコンテナ（自動開閉制御）
- `ReasoningTrigger` - 開閉トリガー（思考時間表示）
- `ReasoningContent` - 推論内容表示

#### 使用例
```jsx
<Reasoning isStreaming={isStreaming}>
  <ReasoningTrigger />
  <ReasoningContent>{reasoningText}</ReasoningContent>
</Reasoning>
```

### 11. Response（レスポンス）
**ファイル**: `response.tsx`  
**用途**: AIレスポンスのMarkdown表示

#### 特徴
- Markdown→HTML変換（数式、コードブロック対応）
- 不完全なMarkdownトークンのパース処理
- ストリーミング中の部分表示対応
- セキュリティ強化（hardened-react-markdown使用）

#### 使用例
```jsx
<Response parseIncompleteMarkdown={true}>
  {aiResponse}
</Response>
```

### 12. Source（ソース）
**ファイル**: `source.tsx`  
**用途**: 情報源の表示（折りたたみ式）

#### 主要コンポーネント
- `Sources` - ソース全体のコンテナ
- `SourcesTrigger` - 開閉トリガー（ソース数表示）
- `SourcesContent` - ソース一覧
- `Source` - 個別ソースリンク

#### 使用例
```jsx
<Sources>
  <SourcesTrigger count={sources.length} />
  <SourcesContent>
    {sources.map((source) => (
      <Source key={source.id} href={source.url} title={source.title} />
    ))}
  </SourcesContent>
</Sources>
```

### 13. Suggestion（提案）
**ファイル**: `suggestion.tsx`  
**用途**: フォローアップ質問の提案

#### 主要コンポーネント
- `Suggestions` - 提案一覧のコンテナ（水平スクロール）
- `Suggestion` - 個別提案ボタン

#### 使用例
```jsx
<Suggestions>
  {suggestions.map((suggestion) => (
    <Suggestion 
      key={suggestion}
      suggestion={suggestion}
      onClick={handleSuggestionClick}
    />
  ))}
</Suggestions>
```

### 14. Task（タスク）
**ファイル**: `task.tsx`  
**用途**: AI実行タスクの表示

#### 主要コンポーネント
- `Task` - タスク全体のコンテナ
- `TaskTrigger` - タスク開閉トリガー
- `TaskContent` - タスク詳細内容
- `TaskItem` - タスク項目
- `TaskItemFile` - ファイル名表示

#### 使用例
```jsx
<Task>
  <TaskTrigger title="検索タスク" />
  <TaskContent>
    <TaskItem>検索中...</TaskItem>
    <TaskItemFile>search-results.json</TaskItemFile>
  </TaskContent>
</Task>
```

### 15. Tool（ツール）
**ファイル**: `tool.tsx`  
**用途**: AI SDK ツール実行結果の表示

#### 主要コンポーネント
- `Tool` - ツール全体のコンテナ
- `ToolHeader` - ツール名と状態表示
- `ToolContent` - ツール詳細内容
- `ToolInput` - ツール入力パラメータ表示
- `ToolOutput` - ツール実行結果表示

#### 使用例
```jsx
<Tool>
  <ToolHeader type="web_search" state="output-available" />
  <ToolContent>
    <ToolInput input={toolInput} />
    <ToolOutput output={toolOutput} errorText={null} />
  </ToolContent>
</Tool>
```

### 16. Web Preview（Webプレビュー）
**ファイル**: `web-preview.tsx`  
**用途**: Web ページのプレビュー表示

#### 主要コンポーネント
- `WebPreview` - プレビュー全体のコンテナ
- `WebPreviewNavigation` - ナビゲーションバー
- `WebPreviewNavigationButton` - ナビボタン
- `WebPreviewUrl` - URL入力フィールド
- `WebPreviewBody` - iframe表示エリア
- `WebPreviewConsole` - デバッグコンソール

#### 使用例
```jsx
<WebPreview defaultUrl="https://example.com">
  <WebPreviewNavigation>
    <WebPreviewNavigationButton tooltip="戻る">
      <ArrowLeftIcon />
    </WebPreviewNavigationButton>
    <WebPreviewUrl />
  </WebPreviewNavigation>
  <WebPreviewBody />
  <WebPreviewConsole logs={consoleLogs} />
</WebPreview>
```

## 設計パターン

### 1. Compound Components（複合コンポーネント）
多くのコンポーネントが Compound Components パターンを採用しており、柔軟な組み合わせが可能です。

### 2. Context API
Branch、Reasoning、WebPreview などは Context API を使用して、子コンポーネント間で状態を共有します。

### 3. Controllable State
多くのコンポーネントが制御/非制御の両方をサポートしており、`@radix-ui/react-use-controllable-state` を使用しています。

### 4. TypeScript
全コンポーネントで厳密な型定義を提供し、型安全性を確保しています。

### 5. アクセシビリティ
Radix UI をベースとして、WAI-ARIA に準拠したアクセシブルなコンポーネントを提供します。

## 活用のポイント

1. **組み合わせ自由度**: 各コンポーネントは独立して使用可能
2. **カスタマイズ性**: className props でスタイル調整可能  
3. **AI SDK 連携**: AI SDK の型（UIMessage、ToolUIPart など）に対応
4. **レスポンシブ**: モバイル対応済み
5. **ダークモード**: 自動的にテーマ切り替え対応
6. **ストリーミング対応**: リアルタイム更新に最適化

このコンポーネント群を活用することで、高品質なAIチャットインターフェースを効率的に構築できます。