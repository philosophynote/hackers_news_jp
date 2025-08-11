// Core Hacker News API data model
export interface Story {
  id: number;
  title: string;
  url?: string;
  text?: string;
  score: number;
  by: string;
  time: number;
  descendants?: number;
  type: string;
}

// Processed story with Japanese summary
export interface ProcessedStory {
  id: number;
  title: string;
  originalUrl?: string;
  japaneseSummary: string;
  score: number;
  author: string;
  publishedAt: Date;
  status: "loading" | "completed" | "error";
  errorMessage?: string;
}

// API Response models
export interface StoriesResponse {
  stories: ProcessedStory[];
  totalCount: number;
  lastUpdated: Date;
}

export interface ErrorResponse {
  error: string;
  message: string;
  timestamp: Date;
}

// Generic API response wrapper
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ErrorResponse;
}

// Streaming event types for Server-Sent Events
export interface StreamEvent {
  type: 'story_update' | 'story_complete' | 'story_error' | 'processing_complete' | 'error';
  data: any;
  timestamp: Date;
}

export interface StoryUpdateEvent extends StreamEvent {
  type: 'story_update';
  data: ProcessedStory;
}

export interface ProcessingCompleteEvent extends StreamEvent {
  type: 'processing_complete';
  data: {
    totalProcessed: number;
    successCount: number;
    errorCount: number;
  };
}

// Service interfaces for backend
export interface HackerNewsService {
  getTopStories(): Promise<number[]>;
  getStoryDetails(id: number): Promise<Story>;
}

export interface ContentScraperService {
  extractContent(url: string): Promise<string>;
  isValidUrl(url: string): boolean;
}

export interface SummarizationService {
  generateJapaneseSummary(content: string, title: string): Promise<string>;
}

export interface CacheService {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttl: number): Promise<void>;
  clear(): Promise<void>;
}

// Re-export validation functions and constants
export * from '../validation';
export * from '../constants';