/**
 * アプリケーション全体で使用される定数
 */

// Web Search 関連
export const WEB_SEARCH_MODEL = 'perplexity/sonar';

// UI 関連
export const MAX_MESSAGE_LENGTH = 4000;
export const TYPING_DELAY = 50;

// API 関連
export const MAX_API_DURATION = 30;
export const DEFAULT_SYSTEM_MESSAGE = 'You are a helpful assistant that can answer questions and help with tasks';

// プロバイダー関連
export const PROVIDER_NAMES = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  deepseek: 'Deepseek',
} as const;
