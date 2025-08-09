import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ContentScraperServiceImpl } from '../ContentScraperService';
import axios from 'axios';
import puppeteer from 'puppeteer';

// Mock axios
vi.mock('axios');
const mockedAxios = vi.mocked(axios);

// Mock puppeteer
vi.mock('puppeteer');
const mockedPuppeteer = vi.mocked(puppeteer);

describe('ContentScraperService', () => {
  let service: ContentScraperServiceImpl;
  let mockBrowser: any;
  let mockPage: any;

  beforeEach(() => {
    service = new ContentScraperServiceImpl();
    
    // Setup puppeteer mocks
    mockPage = {
      setUserAgent: vi.fn(),
      setViewport: vi.fn(),
      goto: vi.fn(),
      waitForTimeout: vi.fn(),
      evaluate: vi.fn(),
      close: vi.fn(),
    };
    
    mockBrowser = {
      newPage: vi.fn().mockResolvedValue(mockPage),
      close: vi.fn(),
    };
    
    mockedPuppeteer.launch.mockResolvedValue(mockBrowser);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('isValidUrl', () => {
    it('should return true for valid HTTP URLs', () => {
      expect(service.isValidUrl('http://example.com')).toBe(true);
      expect(service.isValidUrl('https://example.com')).toBe(true);
      expect(service.isValidUrl('https://news.ycombinator.com/item?id=123')).toBe(true);
    });

    it('should return false for invalid URLs', () => {
      expect(service.isValidUrl('not-a-url')).toBe(false);
      expect(service.isValidUrl('ftp://example.com')).toBe(false);
      expect(service.isValidUrl('')).toBe(false);
      expect(service.isValidUrl('javascript:alert(1)')).toBe(false);
    });
  });

  describe('extractContent', () => {
    it('should throw error for invalid URLs', async () => {
      await expect(service.extractContent('invalid-url')).rejects.toThrow('Invalid URL provided');
    });

    it('should successfully extract content using Cheerio', async () => {
      const mockHtml = `
        <html>
          <body>
            <article>
              <h1>Test Article</h1>
              <p>This is a test article with sufficient content to be extracted. It contains multiple sentences and provides meaningful information about the topic being discussed.</p>
              <p>This is another paragraph with more content to ensure we have enough text for extraction.</p>
            </article>
          </body>
        </html>
      `;

      mockedAxios.get.mockResolvedValue({ data: mockHtml });

      const result = await service.extractContent('https://example.com/article');
      
      expect(result).toContain('Test Article');
      expect(result).toContain('test article with sufficient content');
      expect(result.length).toBeGreaterThan(100);
      expect(mockedAxios.get).toHaveBeenCalledWith('https://example.com/article', expect.objectContaining({
        timeout: 10000,
        headers: expect.objectContaining({
          'User-Agent': expect.stringContaining('Mozilla'),
        }),
      }));
    });

    it('should fall back to Puppeteer when Cheerio fails', async () => {
      mockedAxios.get.mockRejectedValue(new Error('Network error'));
      
      mockPage.evaluate.mockResolvedValue('This is content extracted by Puppeteer with sufficient length to pass validation tests.');

      const result = await service.extractContent('https://example.com/spa');
      
      expect(result).toContain('content extracted by Puppeteer');
      expect(mockedPuppeteer.launch).toHaveBeenCalled();
      expect(mockPage.goto).toHaveBeenCalledWith('https://example.com/spa', expect.any(Object));
    });

    it('should fall back to Puppeteer when Cheerio returns insufficient content', async () => {
      const mockHtml = '<html><body><p>Short</p></body></html>';
      mockedAxios.get.mockResolvedValue({ data: mockHtml });
      
      mockPage.evaluate.mockResolvedValue('This is much longer content extracted by Puppeteer that should be sufficient for our needs.');

      const result = await service.extractContent('https://example.com/short');
      
      expect(result).toContain('longer content extracted by Puppeteer');
      expect(mockedPuppeteer.launch).toHaveBeenCalled();
    });

    it('should handle different content selectors', async () => {
      const mockHtml = `
        <html>
          <body>
            <div class="content">
              <h2>Main Content</h2>
              <p>This is the main content area with substantial text that should be extracted properly by our content scraper service.</p>
            </div>
          </body>
        </html>
      `;

      mockedAxios.get.mockResolvedValue({ data: mockHtml });

      const result = await service.extractContent('https://example.com/content');
      
      expect(result).toContain('Main Content');
      expect(result).toContain('main content area');
    });

    it('should remove unwanted elements', async () => {
      const mockHtml = `
        <html>
          <body>
            <nav>Navigation</nav>
            <header>Header</header>
            <article>
              <h1>Article Title</h1>
              <p>This is the main article content that should be extracted without the navigation and header elements.</p>
              <script>console.log('script');</script>
              <style>.test { color: red; }</style>
            </article>
            <footer>Footer</footer>
          </body>
        </html>
      `;

      mockedAxios.get.mockResolvedValue({ data: mockHtml });

      const result = await service.extractContent('https://example.com/clean');
      
      expect(result).toContain('Article Title');
      expect(result).toContain('main article content');
      expect(result).not.toContain('Navigation');
      expect(result).not.toContain('Header');
      expect(result).not.toContain('Footer');
      expect(result).not.toContain('console.log');
      expect(result).not.toContain('color: red');
    });

    it('should clean and normalize content', async () => {
      const mockHtml = `
        <html>
          <body>
            <article>
              <p>This    has     excessive     whitespace.</p>
              <p>


              Multiple line breaks.


              </p>
              <p>Normal content here with proper spacing and formatting that should be preserved correctly.</p>
            </article>
          </body>
        </html>
      `;

      mockedAxios.get.mockResolvedValue({ data: mockHtml });

      const result = await service.extractContent('https://example.com/messy');
      
      expect(result).not.toMatch(/\s{2,}/); // No multiple spaces
      expect(result).toContain('excessive whitespace');
      expect(result).toContain('Multiple line breaks');
      expect(result).toContain('Normal content here');
    });

    it('should throw error when both Cheerio and Puppeteer fail', async () => {
      mockedAxios.get.mockRejectedValue(new Error('Cheerio failed'));
      mockPage.evaluate.mockRejectedValue(new Error('Puppeteer failed'));

      await expect(service.extractContent('https://example.com/fail')).rejects.toThrow('Failed to extract content');
    });

    it('should throw error when extracted content is too short', async () => {
      const mockHtml = '<html><body><p>Hi</p></body></html>';
      mockedAxios.get.mockResolvedValue({ data: mockHtml });
      mockPage.evaluate.mockResolvedValue('Short');

      await expect(service.extractContent('https://example.com/short')).rejects.toThrow('Failed to extract content');
    });

    it('should handle axios timeout and other network errors', async () => {
      mockedAxios.get.mockRejectedValue(new Error('ECONNABORTED'));
      mockPage.evaluate.mockResolvedValue('Puppeteer fallback content that is long enough to pass our validation requirements.');

      const result = await service.extractContent('https://example.com/timeout');
      
      expect(result).toContain('Puppeteer fallback content');
    });
  });

  describe('Puppeteer integration', () => {
    it('should configure Puppeteer with correct options', async () => {
      mockedAxios.get.mockRejectedValue(new Error('Force Puppeteer'));
      mockPage.evaluate.mockResolvedValue('Content extracted with proper Puppeteer configuration and settings applied correctly.');

      await service.extractContent('https://example.com/puppeteer');

      expect(mockedPuppeteer.launch).toHaveBeenCalledWith({
        headless: true,
        args: expect.arrayContaining([
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage'
        ])
      });

      expect(mockPage.setUserAgent).toHaveBeenCalled();
      expect(mockPage.setViewport).toHaveBeenCalledWith({ width: 1280, height: 720 });
      expect(mockPage.goto).toHaveBeenCalledWith(
        'https://example.com/puppeteer',
        { waitUntil: 'networkidle2', timeout: 10000 }
      );
    });

    it('should close page after extraction', async () => {
      mockedAxios.get.mockRejectedValue(new Error('Force Puppeteer'));
      mockPage.evaluate.mockResolvedValue('Content that requires Puppeteer extraction with proper cleanup afterwards.');

      await service.extractContent('https://example.com/cleanup');

      expect(mockPage.close).toHaveBeenCalled();
    });

    it('should close page even when extraction fails', async () => {
      mockedAxios.get.mockRejectedValue(new Error('Force Puppeteer'));
      mockPage.evaluate.mockRejectedValue(new Error('Extraction failed'));

      await expect(service.extractContent('https://example.com/fail')).rejects.toThrow();
      expect(mockPage.close).toHaveBeenCalled();
    });
  });

  describe('close', () => {
    it('should close browser when close is called', async () => {
      // Force browser creation
      mockedAxios.get.mockRejectedValue(new Error('Force Puppeteer'));
      mockPage.evaluate.mockResolvedValue('Content to create browser instance for testing close functionality.');
      
      await service.extractContent('https://example.com/test');
      await service.close();

      expect(mockBrowser.close).toHaveBeenCalled();
    });

    it('should handle close when browser is not initialized', async () => {
      await expect(service.close()).resolves.not.toThrow();
    });
  });
});