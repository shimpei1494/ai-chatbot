/**
 * AI モデルの設定に関する型定義
 */

export interface AIModel {
  /** モデルの表示名 */
  name: string;
  /** API で使用されるモデル識別子 */
  value: string;
  /** モデルの提供元 */
  provider: 'openai' | 'anthropic' | 'google' | 'deepseek';
  /** モデルの説明（オプション） */
  description?: string;
  /** 最大トークン数（オプション） */
  maxTokens?: number;
  /** 利用可能かどうか */
  available?: boolean;
}

export interface AIModelCategory {
  /** カテゴリ名 */
  category: string;
  /** カテゴリに属するモデル一覧 */
  models: AIModel[];
}
