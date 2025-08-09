export interface HackerNewsItem {
  id: number;
  title: string;
  url?: string;
  score: number;
  by: string;
  time: number;
  descendants?: number;
  text?: string;
}

export interface SummaryRequest {
  url: string;
  language: 'ja' | 'en';
}

export interface SummaryResponse {
  summary: string;
  originalTitle: string;
  translatedTitle?: string;
  url: string;
  error?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}