import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { 
  ApiResponse, 
  StoriesResponse, 
  ProcessedStory, 
  Story,
  ErrorResponse,
  StreamEvent,
  StoryUpdateEvent,
  ProcessingCompleteEvent
} from '../shared/types';
import { 
  HackerNewsService,
  ContentScraperServiceImpl,
  SummarizationServiceImpl,
  cacheService
} from './services';

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize services
const hackerNewsService = new HackerNewsService();
const contentScraperService = new ContentScraperServiceImpl();
const summarizationService = new SummarizationServiceImpl();

// Middleware
app.use(express.json());
app.use(cors());

// Request logging middleware
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.path}`);
  next();
});

// Error handling middleware
const errorHandler = (error: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', error);
  
  const errorResponse: ErrorResponse = {
    error: error.name || 'InternalServerError',
    message: error.message || 'An unexpected error occurred',
    timestamp: new Date()
  };

  const response: ApiResponse<never> = {
    success: false,
    error: errorResponse
  };

  res.status(500).json(response);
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
    const cachedSummary = await cacheService.get(cacheKey);
    
    if (cachedSummary) {
      processedStory.japaneseSummary = cachedSummary;
      processedStory.status = 'completed';
      return processedStory;
    }

    let content = '';
    
    // Try to extract content from URL if available
    if (story.url && contentScraperService.isValidUrl(story.url)) {
      try {
        content = await contentScraperService.extractContent(story.url);
      } catch (error) {
        console.warn(`Failed to scrape content for story ${story.id}:`, error);
        // Fall back to story text or title
        content = story.text || story.title;
      }
    } else {
      // Use story text or title if no URL
      content = story.text || story.title;
    }

    // Generate Japanese summary
    const summary = await summarizationService.generateJapaneseSummary(content, story.title);
    
    // Cache the summary for 24 hours
    await cacheService.set(cacheKey, summary, 24 * 60 * 60);
    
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

  try {
    // Check cache first
    const cacheKey = `summary:${story.id}`;
    const cachedSummary = await cacheService.get(cacheKey);
    
    if (cachedSummary) {
      processedStory.japaneseSummary = cachedSummary;
      processedStory.status = 'completed';
      onUpdate({ ...processedStory });
      return processedStory;
    }

    let content = '';
    
    // Try to extract content from URL if available
    if (story.url && contentScraperService.isValidUrl(story.url)) {
      try {
        content = await contentScraperService.extractContent(story.url);
      } catch (error) {
        console.warn(`Failed to scrape content for story ${story.id}:`, error);
        // Fall back to story text or title
        content = story.text || story.title;
      }
    } else {
      // Use story text or title if no URL
      content = story.text || story.title;
    }

    // Generate Japanese summary
    const summary = await summarizationService.generateJapaneseSummary(content, story.title);
    
    // Cache the summary for 24 hours
    await cacheService.set(cacheKey, summary, 24 * 60 * 60);
    
    processedStory.japaneseSummary = summary;
    processedStory.status = 'completed';
    
    // Send completed state
    onUpdate({ ...processedStory });
    
  } catch (error) {
    console.error(`Failed to process story ${story.id}:`, error);
    processedStory.status = 'error';
    processedStory.errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    
    // Send error state
    onUpdate({ ...processedStory });
  }

  return processedStory;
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

// GET /api/stories/stream - Stream stories as they are processed (Server-Sent Events)
app.get('/api/stories/stream', async (req, res, next) => {
  try {
    console.log('Starting streaming story processing...');
    
    // Set up Server-Sent Events headers
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Cache-Control'
    });

    // Keep connection alive
    const keepAlive = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 30000);

    // Clean up on client disconnect
    req.on('close', () => {
      clearInterval(keepAlive);
      console.log('Client disconnected from stream');
    });

    // Get top story IDs
    const storyIds = await hackerNewsService.getTopStories();
    const topStoryIds = storyIds.slice(0, 30); // Limit to top 30 stories
    
    console.log(`Streaming processing of ${topStoryIds.length} stories...`);
    
    // Fetch story details
    const storyPromises = topStoryIds.map(id => hackerNewsService.getStoryDetails(id));
    const stories = await Promise.all(storyPromises);
    
    // Track processing statistics
    let successCount = 0;
    let errorCount = 0;
    const processedStories: ProcessedStory[] = [];

    // Process stories concurrently with streaming updates
    const processingPromises = stories.map(async (story) => {
      return processStoryWithCallback(story, (processedStory) => {
        // Send story update event
        const event: StoryUpdateEvent = {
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
    
    // Collect all processed stories
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        processedStories.push(result.value);
      } else {
        console.error(`Failed to process story ${stories[index].id}:`, result.reason);
        errorCount++;
      }
    });

    // Send processing complete event
    const completeEvent: ProcessingCompleteEvent = {
      type: 'processing_complete',
      data: {
        totalProcessed: processedStories.length,
        successCount,
        errorCount
      },
      timestamp: new Date()
    };
    
    sendSSEEvent(res, completeEvent);
    
    console.log(`Streaming complete - processed ${processedStories.length} stories (${successCount} success, ${errorCount} errors)`);
    
    // Close the connection
    clearInterval(keepAlive);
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

// GET /api/stories - Fetch and process top stories (traditional endpoint)
app.get('/api/stories', async (req, res, next) => {
  try {
    console.log('Fetching top stories from Hacker News...');
    
    // Get top story IDs
    const storyIds = await hackerNewsService.getTopStories();
    const topStoryIds = storyIds.slice(0, 30); // Limit to top 30 stories
    
    console.log(`Processing ${topStoryIds.length} stories concurrently...`);
    
    // Fetch story details
    const storyPromises = topStoryIds.map(id => hackerNewsService.getStoryDetails(id));
    const stories = await Promise.all(storyPromises);
    
    // Process stories concurrently with proper error handling
    const processingPromises = stories.map(async (story) => {
      try {
        return await processStory(story);
      } catch (error) {
        console.error(`Failed to process story ${story.id}:`, error);
        // Return error story instead of throwing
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
    
    const successCount = processedStories.filter(s => s.status === 'completed').length;
    const errorCount = processedStories.filter(s => s.status === 'error').length;
    
    console.log(`Successfully processed ${processedStories.length} stories (${successCount} success, ${errorCount} errors)`);
    res.json(response);
    
  } catch (error) {
    next(error);
  }
});

// POST /api/refresh - Manual refresh endpoint
app.post('/api/refresh', async (req, res, next) => {
  try {
    console.log('Manual refresh requested - clearing cache...');
    
    // Clear all cached data
    await cacheService.clear();
    
    console.log('Cache cleared, fetching fresh stories...');
    
    // Get fresh top story IDs
    const storyIds = await hackerNewsService.getTopStories();
    const topStoryIds = storyIds.slice(0, 30);
    
    console.log(`Processing ${topStoryIds.length} stories concurrently...`);
    
    // Fetch story details
    const storyPromises = topStoryIds.map(id => hackerNewsService.getStoryDetails(id));
    const stories = await Promise.all(storyPromises);
    
    // Process stories concurrently with proper error handling
    const processingPromises = stories.map(async (story) => {
      try {
        return await processStory(story);
      } catch (error) {
        console.error(`Failed to process story ${story.id} during refresh:`, error);
        // Return error story instead of throwing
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
    
    const successCount = processedStories.filter(s => s.status === 'completed').length;
    const errorCount = processedStories.filter(s => s.status === 'error').length;
    
    console.log(`Refresh complete - processed ${processedStories.length} stories (${successCount} success, ${errorCount} errors)`);
    res.json(response);
    
  } catch (error) {
    next(error);
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  const response: ApiResponse<{ status: string }> = {
    success: true,
    data: { status: 'OK' }
  };
  res.json(response);
});

// Root endpoint
app.get('/', (req, res) => {
  const response: ApiResponse<{ message: string; endpoints: string[] }> = {
    success: true,
    data: { 
      message: 'Hacker News Japanese Summarizer API',
      endpoints: [
        'GET /api/health - Health check',
        'GET /api/stories - Get processed stories',
        'GET /api/stories/stream - Stream stories as they are processed',
        'POST /api/refresh - Refresh stories and clear cache'
      ]
    }
  };
  res.json(response);
});

// Apply error handling middleware
app.use(errorHandler);

// 404 handler for unmatched routes
app.use((req, res) => {
  const errorResponse: ErrorResponse = {
    error: 'NotFound',
    message: `Route ${req.originalUrl} not found`,
    timestamp: new Date()
  };

  const response: ApiResponse<never> = {
    success: false,
    error: errorResponse
  };

  res.status(404).json(response);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});