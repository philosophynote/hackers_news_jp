import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { 
  ApiResponse, 
  StoriesResponse, 
  ProcessedStory, 
  Story,
  ErrorResponse 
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

// GET /api/stories - Fetch and process top stories
app.get('/api/stories', async (req, res, next) => {
  try {
    console.log('Fetching top stories from Hacker News...');
    
    // Get top story IDs
    const storyIds = await hackerNewsService.getTopStories();
    const topStoryIds = storyIds.slice(0, 30); // Limit to top 30 stories
    
    console.log(`Processing ${topStoryIds.length} stories...`);
    
    // Fetch story details
    const storyPromises = topStoryIds.map(id => hackerNewsService.getStoryDetails(id));
    const stories = await Promise.all(storyPromises);
    
    // Process stories concurrently
    const processedStoryPromises = stories.map(story => processStory(story));
    const processedStories = await Promise.all(processedStoryPromises);
    
    const response: ApiResponse<StoriesResponse> = {
      success: true,
      data: {
        stories: processedStories,
        totalCount: processedStories.length,
        lastUpdated: new Date()
      }
    };
    
    console.log(`Successfully processed ${processedStories.length} stories`);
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
    
    // Fetch story details
    const storyPromises = topStoryIds.map(id => hackerNewsService.getStoryDetails(id));
    const stories = await Promise.all(storyPromises);
    
    // Process stories concurrently
    const processedStoryPromises = stories.map(story => processStory(story));
    const processedStories = await Promise.all(processedStoryPromises);
    
    const response: ApiResponse<StoriesResponse> = {
      success: true,
      data: {
        stories: processedStories,
        totalCount: processedStories.length,
        lastUpdated: new Date()
      }
    };
    
    console.log(`Refresh complete - processed ${processedStories.length} stories`);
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