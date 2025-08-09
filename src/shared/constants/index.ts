// API endpoints
export const API_ENDPOINTS = {
  STORIES: "/api/stories",
  REFRESH: "/api/refresh",
} as const;

// Cache TTL values (in seconds)
export const CACHE_TTL = {
  STORY_METADATA: 5 * 60, // 5 minutes
  ARTICLE_CONTENT: 60 * 60, // 1 hour
  GENERATED_SUMMARIES: 24 * 60 * 60, // 24 hours
} as const;

// Cache key prefixes
export const CACHE_KEYS = {
  STORY_METADATA: "story",
  ARTICLE_CONTENT: "content",
  GENERATED_SUMMARY: "summary",
  TOP_STORIES: "top_stories",
} as const;

// Processing status values
export const STORY_STATUS = {
  LOADING: "loading",
  COMPLETED: "completed",
  ERROR: "error",
} as const;

// Error messages in Japanese
export const ERROR_MESSAGES = {
  LOADING: "読み込み中...",
  NETWORK_ERROR: "ネットワークエラーが発生しました。再試行してください。",
  CONTENT_UNAVAILABLE: "コンテンツを取得できませんでした。",
  SUMMARIZATION_FAILED: "要約の生成に失敗しました。",
  GENERAL_ERROR: "エラーが発生しました。",
} as const;

// Hacker News API configuration
export const HACKER_NEWS_CONFIG = {
  BASE_URL: "https://hacker-news.firebaseio.com/v0",
  TOP_STORIES_LIMIT: 30,
  REQUEST_TIMEOUT: 10000, // 10 seconds
} as const;
