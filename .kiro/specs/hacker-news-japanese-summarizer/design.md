# Design Document

## Overview

The Hacker News Japanese Summarizer is a web application that fetches trending stories from the Hacker News API, extracts article content, generates Japanese summaries using AI, and presents them in a clean interface. The application will be built as a single-page application with a Node.js backend for API handling and content processing.

## Architecture

The system follows a client-server architecture with the following components:

```mermaid
graph TB
    A[Web Frontend] --> B[Express.js Backend]
    B --> C[Hacker News API]
    B --> D[Content Scraper]
    B --> E[AI Summarization Service]
    B --> F[Cache Layer]

    C --> G[Story IDs & Metadata]
    D --> H[Article Content]
    E --> I[Japanese Summaries]
    F --> J[Redis/Memory Cache]
```

### Key Design Decisions

1. **Backend-driven approach**: Content fetching and summarization happen on the server to avoid CORS issues and protect API keys
2. **Caching strategy**: Implement caching to reduce API calls and improve response times
3. **Progressive loading**: Display stories as they're processed rather than waiting for all summaries
4. **Error resilience**: Graceful handling of failed content fetching or summarization

## Components and Interfaces

### Frontend Components

#### 1. App Component

- Main application container
- Manages global state (stories, loading, errors)
- Handles refresh functionality

#### 2. StoryList Component

- Renders list of story summaries
- Handles loading states for individual stories
- Manages scroll behavior

#### 3. StoryCard Component

- Displays individual story with Japanese summary
- Shows original title, summary, and link
- Handles error states for failed summaries

#### 4. LoadingSpinner Component

- Reusable loading indicator
- Used during initial load and refresh

### Backend Services

#### 1. HackerNewsService

```typescript
interface HackerNewsService {
  getTopStories(): Promise<number[]>;
  getStoryDetails(id: number): Promise<Story>;
}

interface Story {
  id: number;
  title: string;
  url?: string;
  text?: string;
  score: number;
  by: string;
  time: number;
}
```

#### 2. ContentScraperService

```typescript
interface ContentScraperService {
  extractContent(url: string): Promise<string>;
  isValidUrl(url: string): boolean;
}
```

#### 3. SummarizationService

```typescript
interface SummarizationService {
  generateJapaneseSummary(content: string, title: string): Promise<string>;
}
```

#### 4. CacheService

```typescript
interface CacheService {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttl: number): Promise<void>;
  clear(): Promise<void>;
}
```

## Data Models

### Story Model

```typescript
interface ProcessedStory {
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
```

### API Response Models

```typescript
interface StoriesResponse {
  stories: ProcessedStory[];
  totalCount: number;
  lastUpdated: Date;
}

interface ErrorResponse {
  error: string;
  message: string;
  timestamp: Date;
}
```

## Error Handling

### Frontend Error Handling

1. **Network errors**: Display retry button with Japanese error message
2. **Individual story failures**: Show placeholder with error indicator
3. **Complete failure**: Display fallback message suggesting refresh

### Backend Error Handling

1. **Hacker News API failures**: Implement exponential backoff retry logic
2. **Content scraping failures**: Fall back to title-based summarization
3. **AI service failures**: Return error status with appropriate message
4. **Rate limiting**: Implement request queuing and throttling

### Error Messages (Japanese)

- Loading: "読み込み中..."
- Network error: "ネットワークエラーが発生しました。再試行してください。"
- Content unavailable: "コンテンツを取得できませんでした。"
- Summarization failed: "要約の生成に失敗しました。"

## Build and Development Tools

### Frontend Build System

- **Vite**: Modern build tool for fast development and optimized production builds
- **React**: UI framework with TypeScript support
- **Hot Module Replacement**: Instant updates during development
- **Development server**: Integrated proxy for backend API calls

### Testing Framework

- **Vitest**: Fast unit testing framework integrated with Vite
- **React Testing Library**: Component testing utilities
- **jsdom**: Browser environment simulation for tests
- **Coverage reporting**: Built-in code coverage analysis

### Development Scripts

- `npm run dev:frontend`: Start Vite development server
- `npm run dev:backend`: Start backend with nodemon
- `npm run test`: Run Vitest in watch mode
- `npm run test:ui`: Launch Vitest UI for interactive testing
- `npm run build`: Production build for both frontend and backend

## Testing Strategy

### Unit Tests (Vitest)

1. **Service layer tests**: Mock external APIs and test business logic
2. **Component tests**: Test React components with React Testing Library
3. **Utility function tests**: Test content extraction and formatting

### Integration Tests

1. **API endpoint tests**: Test complete request/response cycles
2. **Content scraping tests**: Test with real URLs (limited set)
3. **Cache integration tests**: Verify caching behavior

### End-to-End Tests

1. **Happy path**: Full application flow from load to display
2. **Error scenarios**: Network failures, invalid content
3. **Refresh functionality**: Verify data updates correctly

### Performance Tests

1. **Load testing**: Concurrent requests handling
2. **Memory usage**: Monitor for memory leaks during long sessions
3. **Response times**: Ensure summaries generate within acceptable timeframes

## Technical Implementation Details

### Content Extraction Strategy

1. **Primary**: Use Puppeteer for JavaScript-heavy sites
2. **Fallback**: Use Cheerio for simple HTML parsing
3. **Last resort**: Extract from Hacker News post content or comments

### AI Summarization Approach

1. **Service**: OpenAI GPT or similar API
2. **Prompt engineering**: Specific prompts for Japanese tech summaries
3. **Fallback**: Simple text truncation with translation if AI fails

### Caching Strategy

1. **Story metadata**: Cache for 5 minutes
2. **Article content**: Cache for 1 hour
3. **Generated summaries**: Cache for 24 hours
4. **Cache invalidation**: Manual refresh clears relevant caches

### Performance Optimizations

1. **Parallel processing**: Process multiple stories concurrently
2. **Streaming responses**: Send stories to frontend as they're completed
3. **Content compression**: Gzip responses
4. **CDN integration**: Cache static assets
