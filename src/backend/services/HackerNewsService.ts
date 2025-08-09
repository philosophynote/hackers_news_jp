import axios, { AxiosResponse } from 'axios';
import { Story, HackerNewsService as IHackerNewsService } from '../../shared/types';

export class HackerNewsService implements IHackerNewsService {
  private readonly baseUrl = 'https://hacker-news.firebaseio.com/v0';
  private readonly maxRetries = 3;
  private readonly retryDelay = 1000; // 1 second base delay

  /**
   * Fetches the top story IDs from Hacker News
   * @returns Promise<number[]> Array of story IDs
   */
  async getTopStories(): Promise<number[]> {
    const url = `${this.baseUrl}/topstories.json`;
    
    try {
      const response = await this.makeRequestWithRetry<number[]>(url);
      // Return top 30 stories as per requirements
      return response.data.slice(0, 30);
    } catch (error) {
      throw new Error(`Failed to fetch top stories: ${this.getErrorMessage(error)}`);
    }
  }

  /**
   * Fetches details for a specific story by ID
   * @param id Story ID
   * @returns Promise<Story> Story details
   */
  async getStoryDetails(id: number): Promise<Story> {
    const url = `${this.baseUrl}/item/${id}.json`;
    
    try {
      const response = await this.makeRequestWithRetry<Story>(url);
      
      if (!response.data) {
        throw new Error(`Story with ID ${id} not found`);
      }

      return response.data;
    } catch (error) {
      throw new Error(`Failed to fetch story details for ID ${id}: ${this.getErrorMessage(error)}`);
    }
  }

  /**
   * Makes HTTP request with exponential backoff retry logic
   * @param url URL to request
   * @param attempt Current attempt number (for internal use)
   * @returns Promise<AxiosResponse<T>>
   */
  private async makeRequestWithRetry<T>(url: string, attempt: number = 1): Promise<AxiosResponse<T>> {
    try {
      const response = await axios.get<T>(url, {
        timeout: 10000, // 10 second timeout
        headers: {
          'User-Agent': 'HackerNews-Japanese-Summarizer/1.0'
        }
      });
      
      return response;
    } catch (error) {
      if (attempt >= this.maxRetries) {
        throw error;
      }

      // Check if error is retryable
      if (this.isRetryableError(error)) {
        const delay = this.retryDelay * Math.pow(2, attempt - 1); // Exponential backoff
        await this.sleep(delay);
        return this.makeRequestWithRetry<T>(url, attempt + 1);
      }

      throw error;
    }
  }

  /**
   * Determines if an error is retryable
   * @param error The error to check
   * @returns boolean
   */
  private isRetryableError(error: any): boolean {
    if (axios.isAxiosError(error)) {
      // Retry on network errors or 5xx server errors
      return !error.response || (error.response.status >= 500 && error.response.status < 600);
    }
    return false;
  }

  /**
   * Extracts error message from various error types
   * @param error The error object
   * @returns string Error message
   */
  private getErrorMessage(error: any): string {
    if (axios.isAxiosError(error)) {
      if (error.response) {
        return `HTTP ${error.response.status}: ${error.response.statusText}`;
      } else if (error.request) {
        return 'Network error: No response received';
      }
    }
    return error.message || 'Unknown error';
  }

  /**
   * Sleep utility for retry delays
   * @param ms Milliseconds to sleep
   * @returns Promise<void>
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}