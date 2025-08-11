import request from 'supertest';
import express from 'express';
import cors from 'cors';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { Story, ProcessedStory, StreamEvent, ApiResponse, StoriesResponse } from '../../shared/types';

// Mock story data
const mockStories: Story[] = [
  {
    id: 1,
    title: 'Test Story 1',
    url: 'https://example.com/story1',
    text: 'Test content 1',
    score: 100,
    by: 'testuser1',
    time: 1640995200,
    type: 'story'
  },
  {
    id: 2,
    title: 'Test Story 2',
    url: 'https://example.com/story2',
    text: 'Test content 2',
    score: 200,
    by: 'testuser2',
    time: 1640995300,
    type: 'story'
  },
  {
    id: 3,
    title: 'Test Story 3 - Error Case',
    url: 'https://example.com/story3',
    text: 'Test content 3',
    score: 150,
    by: 'testuser3',
    time: 1640995400,
    type: 'story'
  }
];

// Create test server with streaming endpoints
function createTestServer() {
  const app = express();
  app.use(express.json());
  app.use(cors());

  // Mock services
  const mockServices = {
    hackerNewsService: {
      getTopStories: vi.fn().mockResolvedValue([1, 2, 3]),
      getStoryDetails: vi.fn().mockImplementation(async (id: number) => {
        return mockStories.find(story => story.id === id)!;
      })
    },
    contentScraperService: {
      isValidUrl: vi.fn().mockReturnValue(true),
      extractContent: vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('story3')) {
          throw new Error('Content extraction failed');
        }
        return `Extracted content for ${url}`;
      })
    },
    summarizationService: {
      generateJapaneseSummary: vi.fn().mockImplementation(async (content: string, title: string) => {
        if (title.includes('Error Case')) {
          throw new Error('Summarization failed');
        }
        return `Japanese summary for: ${title}`;
      })
    },
    cacheService: {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn().mockResolvedValue(undefined)
    }
  };

  // Helper function to process individual story
  async function processStory(story: Story): Promise<ProcessedStory> {
    const processedStory: ProcessedStory = {
      id: story.id,
      title: story.title,
      originalUrl: story.url,
      japaneseSummary: '',
      score: story.score,
      author: story.by,
      publishedAt: new Date(story.time * 1000),
      status: 'loading'
    };

    try {
      // Check cache first
      const cacheKey = `summary:${story.id}`;
      const cachedSummary = await mockServices.cacheService.get(cacheKey);
      
      if (cachedSummary) {
        processedStory.japaneseSummary = cachedSummary;
        processedStory.status = 'completed';
        return processedStory;
      }

      let content = '';
      
      // Try to extract content from URL if available
      if (story.url && mockServices.contentScraperService.isValidUrl(story.url)) {
        try {
          content = await mockServices.contentScraperService.extractContent(story.url);
        } catch (error) {
          console.warn(`Failed to scrape content for story ${story.id}:`, error);
          content = story.text || story.title;
        }
      } else {
        content = story.text || story.title;
      }

      // Generate Japanese summary
      const summary = await mockServices.summarizationService.generateJapaneseSummary(content, story.title);
      
      // Cache the summary
      await mockServices.cacheService.set(cacheKey, summary, 24 * 60 * 60);
      
      processedStory.japaneseSummary = summary;
      processedStory.status = 'completed';
      
    } catch (error) {
      console.error(`Failed to process story ${story.id}:`, error);
      processedStory.status = 'error';
      processedStory.errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    }

    return processedStory;
  }

  // Helper function to process story with streaming callback
  async function processStoryWithCallback(
    story: Story, 
    onUpdate: (processedStory: ProcessedStory) => void
  ): Promise<ProcessedStory> {
    const processedStory: ProcessedStory = {
      id: story.id,
      title: story.title,
      originalUrl: story.url,
      japaneseSummary: '',
      score: story.score,
      author: story.by,
      publishedAt: new Date(story.time * 1000),
      status: 'loading'
    };

    // Send initial loading state
    onUpdate({ ...processedStory });

    // Add small delay to simulate processing
    await new Promise(resolve => setTimeout(resolve, 10));

    const result = await processStory(story);
    onUpdate({ ...result });
    return result;
  }

  // Helper function to send SSE event
  function sendSSEEvent(res: express.Response, event: StreamEvent): void {
    const eventData = JSON.stringify({
      type: event.type,
      data: event.data,
      timestamp: event.timestamp
    });
    
    res.write(`data: ${eventData}\n\n`);
  }

  // Streaming endpoint
  app.get('/api/stories/stream', async (req, res) => {
    try {
      // Set up Server-Sent Events headers
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Cache-Control'
      });

      // Get top story IDs
      const storyIds = await mockServices.hackerNewsService.getTopStories();
      const topStoryIds = storyIds.slice(0, 3);
      
      // Fetch story details
      const storyPromises = topStoryIds.map(id => mockServices.hackerNewsService.getStoryDetails(id));
      const stories = await Promise.all(storyPromises);
      
      // Track processing statistics
      let successCount = 0;
      let errorCount = 0;

      // Process stories concurrently with streaming updates
      const processingPromises = stories.map(async (story) => {
        return processStoryWithCallback(story, (processedStory) => {
          // Send story update event
          const event: StreamEvent = {
            type: 'story_update',
            data: processedStory,
            timestamp: new Date()
          };
          
          sendSSEEvent(res, event);
          
          // Update statistics when story is complete
          if (processedStory.status === 'completed') {
            successCount++;
          } else if (processedStory.status === 'error') {
            errorCount++;
          }
        });
      });

      // Wait for all stories to be processed
      const results = await Promise.allSettled(processingPromises);
      
      // Send processing complete event
      const completeEvent: StreamEvent = {
        type: 'processing_complete',
        data: {
          totalProcessed: results.length,
          successCount,
          errorCount
        },
        timestamp: new Date()
      };
      
      sendSSEEvent(res, completeEvent);
      
      // Close the connection
      res.end();
      
    } catch (error) {
      console.error('Streaming error:', error);
      
      // Send error event
      const errorEvent: StreamEvent = {
        type: 'error',
        data: {
          error: error instanceof Error ? error.name : 'UnknownError',
          message: error instanceof Error ? error.message : 'An unexpected error occurred'
        },
        timestamp: new Date()
      };
      
      sendSSEEvent(res, errorEvent);
      res.end();
    }
  });

  // Traditional endpoint with concurrent processing
  app.get('/api/stories', async (req, res) => {
    try {
      // Get top story IDs
      const storyIds = await mockServices.hackerNewsService.getTopStories();
      const topStoryIds = storyIds.slice(0, 3);
      
      // Fetch story details
      const storyPromises = topStoryIds.map(id => mockServices.hackerNewsService.getStoryDetails(id));
      const stories = await Promise.all(storyPromises);
      
      // Process stories concurrently with proper error handling
      const processingPromises = stories.map(async (story) => {
        try {
          return await processStory(story);
        } catch (error) {
          console.error(`Failed to process story ${story.id}:`, error);
          return {
            id: story.id,
            title: story.title,
            originalUrl: story.url,
            japaneseSummary: '',
            score: story.score,
            author: story.by,
            publishedAt: new Date(story.time * 1000),
            status: 'error' as const,
            errorMessage: error instanceof Error ? error.message : 'Unknown error occurred'
          };
        }
      });
      
      const processedStories = await Promise.all(processingPromises);
      
      const response: ApiResponse<StoriesResponse> = {
        success: true,
        data: {
          stories: processedStories,
          totalCount: processedStories.length,
          lastUpdated: new Date()
        }
      };
      
      res.json(response);
      
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          error: error instanceof Error ? error.name : 'UnknownError',
          message: error instanceof Error ? error.message : 'An unexpected error occurred',
          timestamp: new Date()
        }
      });
    }
  });

  return { app, mocks: mockServices };
}

describe('Streaming Integration Tests', () => {
  let testServer: { app: express.Application; mocks: any };

  beforeEach(() => {
    testServer = createTestServer();
  });

  describe('GET /api/stories/stream', () => {
    it('should return correct headers for streaming endpoint', async () => {
      const response = await request(testServer.app)
        .get('/api/stories/stream')
        .set('Accept', 'text/event-stream')
        .expect(200);

      expect(response.headers['content-type']).toBe('text/event-stream');
      expect(response.headers['cache-control']).toBe('no-cache');
      expect(response.headers['connection']).toBe('keep-alive');
    });

    it('should handle service errors gracefully during streaming', async () => {
      // Mock a service failure
      testServer.mocks.hackerNewsService.getTopStories.mockRejectedValue(new Error('API failure'));

      const response = await request(testServer.app)
        .get('/api/stories/stream')
        .set('Accept', 'text/event-stream')
        .expect(200);

      // Should receive streaming headers even on error
      expect(response.headers['content-type']).toBe('text/event-stream');
    });
  });

  describe('GET /api/stories - Concurrent Processing', () => {
    it('should process stories concurrently and handle individual failures', async () => {
      const response = await request(testServer.app)
        .get('/api/stories')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('stories');
      expect(response.body.data).toHaveProperty('totalCount');
      expect(response.body.data).toHaveProperty('lastUpdated');

      const stories: ProcessedStory[] = response.body.data.stories;
      expect(stories).toHaveLength(3);

      // Check that we have both successful and failed stories
      const completedStories = stories.filter(s => s.status === 'completed');
      const errorStories = stories.filter(s => s.status === 'error');

      expect(completedStories).toHaveLength(2);
      expect(errorStories).toHaveLength(1);

      // Verify error story has error message
      const errorStory = errorStories[0];
      expect(errorStory.errorMessage).toBeDefined();
      expect(errorStory.title).toContain('Error Case');
    });

    it('should use cached summaries when available', async () => {
      // Mock cache hit for first story
      testServer.mocks.cacheService.get.mockImplementation(async (key: string) => {
        if (key === 'summary:1') {
          return 'Cached Japanese summary';
        }
        return null;
      });

      const response = await request(testServer.app)
        .get('/api/stories')
        .expect(200);

      const stories: ProcessedStory[] = response.body.data.stories;
      const cachedStory = stories.find(s => s.id === 1);
      
      expect(cachedStory).toBeDefined();
      expect(cachedStory!.japaneseSummary).toBe('Cached Japanese summary');
      expect(cachedStory!.status).toBe('completed');

      // Verify cache was checked
      expect(testServer.mocks.cacheService.get).toHaveBeenCalledWith('summary:1');
      
      // Verify summarization service was not called for cached story
      expect(testServer.mocks.summarizationService.generateJapaneseSummary).not.toHaveBeenCalledWith(
        expect.anything(),
        'Test Story 1'
      );
    });
  });

  describe('Concurrent Processing Error Handling', () => {
    it('should handle individual story processing failures without affecting others', async () => {
      // Mock one story to fail during processing
      testServer.mocks.summarizationService.generateJapaneseSummary.mockImplementation(
        async (content: string, title: string) => {
          if (title.includes('Test Story 2')) {
            throw new Error('Temporary summarization failure');
          }
          return `Japanese summary for: ${title}`;
        }
      );

      const response = await request(testServer.app)
        .get('/api/stories')
        .expect(200);

      const stories: ProcessedStory[] = response.body.data.stories;
      expect(stories).toHaveLength(3);

      // Verify that other stories still processed successfully
      const completedStories = stories.filter(s => s.status === 'completed');
      const errorStories = stories.filter(s => s.status === 'error');

      expect(completedStories.length).toBeGreaterThan(0);
      expect(errorStories.length).toBeGreaterThan(0);

      // Verify error stories have proper error messages
      errorStories.forEach(story => {
        expect(story.errorMessage).toBeDefined();
        expect(story.japaneseSummary).toBe('');
      });
    });

    it('should handle content scraping failures gracefully', async () => {
      // Mock content scraping to fail for all stories
      testServer.mocks.contentScraperService.extractContent.mockRejectedValue(
        new Error('Network timeout')
      );

      const response = await request(testServer.app)
        .get('/api/stories')
        .expect(200);

      const stories: ProcessedStory[] = response.body.data.stories;
      expect(stories).toHaveLength(3);

      // Stories should still be processed using fallback content (story text/title)
      const completedStories = stories.filter(s => s.status === 'completed');
      expect(completedStories.length).toBeGreaterThan(0);

      // Verify summarization was called with fallback content
      expect(testServer.mocks.summarizationService.generateJapaneseSummary).toHaveBeenCalled();
    });
  });
});