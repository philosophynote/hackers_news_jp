import * as cheerio from "cheerio";
import puppeteer, { Browser, Page } from "puppeteer";
import axios from "axios";
import { ContentScraperService } from "../../shared/types";

export class ContentScraperServiceImpl implements ContentScraperService {
  private browser: Browser | null = null;
  private readonly USER_AGENT =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
  private readonly TIMEOUT = 10000; // 10 seconds
  private readonly MAX_CONTENT_LENGTH = 50000; // Limit content size

  /**
   * Validates if a URL is properly formatted and accessible
   */
  isValidUrl(url: string): boolean {
    try {
      const parsedUrl = new URL(url);
      return ["http:", "https:"].includes(parsedUrl.protocol);
    } catch {
      return false;
    }
  }

  /**
   * Extracts content from a URL using Cheerio first, falling back to Puppeteer if needed
   */
  async extractContent(url: string): Promise<string> {
    if (!this.isValidUrl(url)) {
      throw new Error("Invalid URL provided");
    }

    try {
      // First attempt: Use Cheerio for fast HTML parsing
      const content = await this.extractWithCheerio(url);
      if (content && content.length > 100) {
        return content;
      }
    } catch (error) {
      console.warn(`Cheerio extraction failed for ${url}:`, error);
    }

    try {
      // Fallback: Use Puppeteer for JavaScript-heavy sites
      return await this.extractWithPuppeteer(url);
    } catch (error) {
      console.error(`Puppeteer extraction failed for ${url}:`, error);
      throw new Error(
        `Failed to extract content from ${url}: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }

  /**
   * Extract content using Cheerio for basic HTML parsing
   */
  private async extractWithCheerio(url: string): Promise<string> {
    const response = await axios.get(url, {
      timeout: this.TIMEOUT,
      headers: {
        "User-Agent": this.USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
        "Accept-Encoding": "gzip, deflate",
        Connection: "keep-alive",
      },
      maxContentLength: this.MAX_CONTENT_LENGTH,
    });

    const $ = cheerio.load(response.data);

    // Remove unwanted elements
    $(
      "script, style, nav, header, footer, aside, .advertisement, .ads, .social-share"
    ).remove();

    // Try to find main content using common selectors
    const contentSelectors = [
      "article",
      '[role="main"]',
      ".content",
      ".post-content",
      ".entry-content",
      ".article-content",
      "main",
      ".story-body",
      ".post-body",
    ];

    let content = "";

    for (const selector of contentSelectors) {
      const element = $(selector);
      if (element.length > 0) {
        content = element.text().trim();
        if (content.length > 100) {
          break;
        }
      }
    }

    // Fallback to body content if no specific content area found
    if (!content || content.length < 100) {
      content = $("body").text().trim();
    }

    // Clean up the content
    content = this.cleanContent(content);

    if (!content || content.length < 50) {
      throw new Error("Insufficient content extracted");
    }

    return content;
  }

  /**
   * Extract content using Puppeteer for JavaScript-heavy sites
   */
  private async extractWithPuppeteer(url: string): Promise<string> {
    if (!this.browser) {
      this.browser = await puppeteer.launch({
        headless: true,
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-accelerated-2d-canvas",
          "--no-first-run",
          "--no-zygote",
          "--disable-gpu",
        ],
      });
    }

    const page: Page = await this.browser.newPage();

    try {
      await page.setUserAgent(this.USER_AGENT);
      await page.setViewport({ width: 1280, height: 720 });

      // Set timeout and navigate
      await page.goto(url, {
        waitUntil: "networkidle2",
        timeout: this.TIMEOUT,
      });

      // Wait a bit for dynamic content to load
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Extract content using the same selectors as Cheerio
      const content = await page.evaluate(() => {
        const doc = (globalThis as any).document;
        
        // Remove unwanted elements
        const unwantedSelectors = [
          "script",
          "style",
          "nav",
          "header",
          "footer",
          "aside",
          ".advertisement",
          ".ads",
          ".social-share",
        ];
        
        unwantedSelectors.forEach((selector) => {
          const elements = doc.querySelectorAll(selector);
          for (let i = 0; i < elements.length; i++) {
            elements[i].remove();
          }
        });

        // Try to find main content
        const contentSelectors = [
          "article",
          '[role="main"]',
          ".content",
          ".post-content",
          ".entry-content",
          ".article-content",
          "main",
          ".story-body",
          ".post-body",
        ];

        let content = "";

        for (const selector of contentSelectors) {
          const element = doc.querySelector(selector);
          if (element && element.textContent) {
            content = element.textContent.trim();
            if (content.length > 100) {
              break;
            }
          }
        }

        // Fallback to body content
        if (!content || content.length < 100) {
          if (doc.body && doc.body.textContent) {
            content = doc.body.textContent.trim();
          }
        }

        return content;
      });

      const cleanedContent = this.cleanContent(content);

      if (!cleanedContent || cleanedContent.length < 50) {
        throw new Error("Insufficient content extracted with Puppeteer");
      }

      return cleanedContent;
    } finally {
      await page.close();
    }
  }

  /**
   * Clean and normalize extracted content
   */
  private cleanContent(content: string): string {
    if (!content || typeof content !== "string") {
      return "";
    }

    return (
      content
        // Remove excessive whitespace
        .replace(/\s+/g, " ")
        // Remove multiple line breaks
        .replace(/\n\s*\n/g, "\n")
        // Trim whitespace
        .trim()
        // Limit content length
        .substring(0, this.MAX_CONTENT_LENGTH)
    );
  }

  /**
   * Close the Puppeteer browser instance
   */
  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }
}
