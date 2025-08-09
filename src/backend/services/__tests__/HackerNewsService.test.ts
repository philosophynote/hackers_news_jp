import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import axios from 'axios';
import { HackerNewsService } from '../HackerNewsService';
import { Story } from '../../../shared/types';

// Mock axios
vi.mock('axios');
const mockedAxios = vi.mocked(axios);

describe('HackerNewsService', () => {
  let service: HackerNewsService;

  beforeEach(() => {
    service = new HackerNewsService();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getTopStories', () => {
    it('should fetch and return top 30 stories', async () => {
      const mockStoryIds = Array.from({ length: 50 }, (_, i) => i + 1);
      mockedAxios.get.mockResolvedValueOnce({
        data: mockStoryIds,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      });

      const result = await service.getTopStories();

      expect(mockedAxios.get).toHaveBeenCalledWith(
        'https://hacker-news.firebaseio.com/v0/topstories.json',
        expect.objectContaining({
          timeout: 10000,
          headers: {
            'User-Agent': 'HackerNews-Japanese-Summarizer/1.0'
          }
        })
      );
      expect(result).toHaveLength(30);
      expect(result).toEqual(mockStoryIds.slice(0, 30));
    });

    it('should handle empty response', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: [],
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      });

      const result = await service.getTopStories();

      expect(result).toEqual([]);
    });

    it('should throw error on network failure', async () => {
      const networkError = new Error('Network Error');
      mockedAxios.get.mockRejectedValueOnce(networkError);

      await expect(service.getTopStories()).rejects.toThrow(
        'Failed to fetch top stories: Network Error'
      );
    });

    it('should retry on server errors and eventually succeed', async () => {
      const serverError = {
        response: { status: 500, statusText: 'Internal Server Error' },
        isAxiosError: true
      };
      const mockStoryIds = [1, 2, 3];

      mockedAxios.get
        .mockRejectedValueOnce(serverError)
        .mockRejectedValueOnce(serverError)
        .mockResolvedValueOnce({
          data: mockStoryIds,
          status: 200,
          statusText: 'OK',
          headers: {},
          config: {} as any
        });

      mockedAxios.isAxiosError.mockReturnValue(true);

      const result = await service.getTopStories();

      expect(mockedAxios.get).toHaveBeenCalledTimes(3);
      expect(result).toEqual(mockStoryIds);
    });

    it('should fail after max retries', async () => {
      const serverError = {
        response: { status: 500, statusText: 'Internal Server Error' },
        isAxiosError: true
      };

      mockedAxios.get.mockRejectedValue(serverError);
      mockedAxios.isAxiosError.mockReturnValue(true);

      await expect(service.getTopStories()).rejects.toThrow(
        'Failed to fetch top stories: HTTP 500: Internal Server Error'
      );

      expect(mockedAxios.get).toHaveBeenCalledTimes(3); // Initial + 2 retries
    });
  });

  describe('getStoryDetails', () => {
    const mockStory: Story = {
      id: 123,
      title: 'Test Story',
      url: 'https://example.com',
      score: 100,
      by: 'testuser',
      time: 1640995200,
      type: 'story'
    };

    it('should fetch and return story details', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: mockStory,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      });

      const result = await service.getStoryDetails(123);

      expect(mockedAxios.get).toHaveBeenCalledWith(
        'https://hacker-news.firebaseio.com/v0/item/123.json',
        expect.objectContaining({
          timeout: 10000,
          headers: {
            'User-Agent': 'HackerNews-Japanese-Summarizer/1.0'
          }
        })
      );
      expect(result).toEqual(mockStory);
    });

    it('should handle story with text content (Ask HN posts)', async () => {
      const askHnStory: Story = {
        ...mockStory,
        text: 'This is an Ask HN post content',
        url: undefined
      };

      mockedAxios.get.mockResolvedValueOnce({
        data: askHnStory,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      });

      const result = await service.getStoryDetails(123);

      expect(result).toEqual(askHnStory);
      expect(result.text).toBe('This is an Ask HN post content');
    });

    it('should throw error when story not found', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: null,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      });

      await expect(service.getStoryDetails(999)).rejects.toThrow(
        'Failed to fetch story details for ID 999: Story with ID 999 not found'
      );
    });

    it('should handle 404 errors', async () => {
      const notFoundError = {
        response: { status: 404, statusText: 'Not Found' },
        isAxiosError: true
      };

      mockedAxios.get.mockRejectedValueOnce(notFoundError);
      mockedAxios.isAxiosError.mockReturnValue(true);

      await expect(service.getStoryDetails(999)).rejects.toThrow(
        'Failed to fetch story details for ID 999: HTTP 404: Not Found'
      );
    });

    it('should not retry on 4xx client errors', async () => {
      const clientError = {
        response: { status: 400, statusText: 'Bad Request' },
        isAxiosError: true
      };

      mockedAxios.get.mockRejectedValueOnce(clientError);
      mockedAxios.isAxiosError.mockReturnValue(true);

      await expect(service.getStoryDetails(123)).rejects.toThrow(
        'Failed to fetch story details for ID 123: HTTP 400: Bad Request'
      );

      expect(mockedAxios.get).toHaveBeenCalledTimes(1); // No retries
    });

    it('should retry on network errors', async () => {
      const networkError = {
        request: {},
        isAxiosError: true
      };

      mockedAxios.get
        .mockRejectedValueOnce(networkError)
        .mockResolvedValueOnce({
          data: mockStory,
          status: 200,
          statusText: 'OK',
          headers: {},
          config: {} as any
        });

      mockedAxios.isAxiosError.mockReturnValue(true);

      const result = await service.getStoryDetails(123);

      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
      expect(result).toEqual(mockStory);
    });
  });

  describe('error handling', () => {
    it('should handle timeout errors', async () => {
      const timeoutError = {
        code: 'ECONNABORTED',
        message: 'timeout of 10000ms exceeded',
        isAxiosError: true
      };

      mockedAxios.get.mockRejectedValue(timeoutError);
      mockedAxios.isAxiosError.mockReturnValue(true);

      await expect(service.getTopStories()).rejects.toThrow(
        'Failed to fetch top stories: timeout of 10000ms exceeded'
      );
    });

    it('should handle non-axios errors', async () => {
      const genericError = new Error('Something went wrong');

      mockedAxios.get.mockRejectedValue(genericError);
      mockedAxios.isAxiosError.mockReturnValue(false);

      await expect(service.getTopStories()).rejects.toThrow(
        'Failed to fetch top stories: Something went wrong'
      );
    });
  });
});