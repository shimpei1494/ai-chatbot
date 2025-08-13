import type { AIModel, AIModelCategory } from "@/types/models";

/**
 * 利用可能な AI モデル一覧
 *
 * このファイルでモデルの追加・削除・設定変更を一元管理します。
 */

export const AI_MODELS: AIModel[] = [
  // OpenAI GPT-5 Series
  {
    name: "GPT-5 nano",
    value: "openai/gpt-5-nano",
    provider: "openai",
    description: "最新のGPT-5 nanoモデル",
    available: true,
  },
  {
    name: "GPT-5 mini",
    value: "openai/gpt-5-mini",
    provider: "openai",
    description: "最新のGPT-5 miniモデル",
    available: true,
  },
  {
    name: "GPT-5",
    value: "openai/gpt-5",
    provider: "openai",
    description: "最新のGPT-5モデル",
    available: true,
  },

  // OpenAI GPT-OSS Series
  {
    name: "GPT-OSS 20B",
    value: "openai/gpt-oss-20b",
    provider: "openai",
    description: "オープンソース版GPT 20Bパラメータ",
    available: true,
  },
  {
    name: "GPT-OSS 120B",
    value: "openai/gpt-oss-120b",
    provider: "openai",
    description: "オープンソース版GPT 120Bパラメータ",
    available: true,
  },

  // OpenAI GPT-4 Series
  {
    name: "GPT-4o",
    value: "openai/gpt-4o",
    provider: "openai",
    description: "最新のGPT-4 Omniモデル",
    available: true,
  },

  // Anthropic Claude Series
  {
    name: "Claude Sonnet 4",
    value: "anthropic/claude-sonnet-4",
    provider: "anthropic",
    description: "Claude Sonnet 4モデル",
    available: true,
  },
  {
    name: "Claude Opus 4.1",
    value: "anthropic/claude-opus-4.1",
    provider: "anthropic",
    description: "Claude Opus 4.1モデル",
    available: true,
  },

  // Google Gemini Series
  {
    name: "Gemini 2.5 Flash",
    value: "google/gemini-2.5-flash",
    provider: "google",
    description: "Gemini 2.5 Flash - 高速推論",
    available: true,
  },
  {
    name: "Gemini 2.5 Pro",
    value: "google/gemini-2.5-pro",
    provider: "google",
    description: "Gemini 2.5 Pro - 高性能版",
    available: true,
  },
  {
    name: "Gemini 2.0 Flash Lite",
    value: "google/gemini-2.0-flash-lite",
    provider: "google",
    description: "Gemini 2.0 Flash Lite - 軽量版",
    available: true,
  },

  // Deepseek Series
  {
    name: "Deepseek R1",
    value: "deepseek/deepseek-r1",
    provider: "deepseek",
    description: "Deepseek R1 推論特化モデル",
    available: true,
  },
];

/**
 * プロバイダー別にモデルを分類
 */
export const AI_MODELS_BY_PROVIDER: AIModelCategory[] = [
  {
    category: "OpenAI",
    models: AI_MODELS.filter((model) => model.provider === "openai"),
  },
  {
    category: "Anthropic",
    models: AI_MODELS.filter((model) => model.provider === "anthropic"),
  },
  {
    category: "Google",
    models: AI_MODELS.filter((model) => model.provider === "google"),
  },
  {
    category: "Deepseek",
    models: AI_MODELS.filter((model) => model.provider === "deepseek"),
  },
];

/**
 * 利用可能なモデルのみをフィルタリング
 */
export const AVAILABLE_MODELS = AI_MODELS.filter((model) => model.available !== false);

/**
 * デフォルトで選択されるモデル
 */
export const DEFAULT_MODEL = AI_MODELS[0];

/**
 * モデル値から詳細情報を取得するヘルパー関数
 */
export function getModelByValue(value: string): AIModel | undefined {
  return AI_MODELS.find((model) => model.value === value);
}

/**
 * プロバイダーからモデル一覧を取得するヘルパー関数
 */
export function getModelsByProvider(provider: AIModel["provider"]): AIModel[] {
  return AI_MODELS.filter((model) => model.provider === provider);
}
