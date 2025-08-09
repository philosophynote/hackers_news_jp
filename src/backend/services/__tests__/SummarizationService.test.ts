import { describe, it, expect, vi, beforeEach } from "vitest";
import { SummarizationServiceImpl } from "../SummarizationService";
import OpenAI from "openai";

// Mock OpenAI
vi.mock("openai", () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      chat: {
        completions: {
          create: vi.fn(),
        },
      },
    })),
  };
});

describe("SummarizationService", () => {
  let service: SummarizationServiceImpl;
  let mockOpenAI: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockOpenAI = {
      chat: {
        completions: {
          create: vi.fn(),
        },
      },
    };
    (OpenAI as any).mockImplementation(() => mockOpenAI);
    service = new SummarizationServiceImpl("test-api-key");
  });

  describe("generateJapaneseSummary", () => {
    it("should generate Japanese summary successfully", async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              content:
                "これは新しいJavaScriptフレームワークに関する記事です。パフォーマンスの向上と開発者体験の改善が主な特徴です。",
            },
          },
        ],
      };

      mockOpenAI.chat.completions.create.mockResolvedValue(mockResponse);

      const result = await service.generateJapaneseSummary(
        "This is an article about a new JavaScript framework that improves performance and developer experience.",
        "New JavaScript Framework Released"
      );

      expect(result).toBe(
        "これは新しいJavaScriptフレームワークに関する記事です。パフォーマンスの向上と開発者体験の改善が主な特徴です。"
      );
      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledWith({
        model: "gpt-3.5-turbo",
        messages: [
          {
            role: "system",
            content:
              "あなたは技術記事の要約を日本語で作成する専門家です。簡潔で分かりやすい要約を作成してください。",
          },
          {
            role: "user",
            content: expect.stringContaining(
              "以下の技術記事を日本語で2-3文で要約してください"
            ),
          },
        ],
        max_tokens: 200,
        temperature: 0.3,
      });
    });

    it("should include title and content in the prompt", async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              content: "テスト要約",
            },
          },
        ],
      };

      mockOpenAI.chat.completions.create.mockResolvedValue(mockResponse);

      await service.generateJapaneseSummary(
        "Test content about React hooks",
        "React Hooks Tutorial"
      );

      const callArgs = mockOpenAI.chat.completions.create.mock.calls[0][0];
      const userMessage = callArgs.messages[1].content;

      expect(userMessage).toContain("React Hooks Tutorial");
      expect(userMessage).toContain("Test content about React hooks");
    });

    it("should truncate long content to 3000 characters", async () => {
      const longContent = "a".repeat(5000);
      const mockResponse = {
        choices: [
          {
            message: {
              content: "テスト要約",
            },
          },
        ],
      };

      mockOpenAI.chat.completions.create.mockResolvedValue(mockResponse);

      await service.generateJapaneseSummary(longContent, "Test Title");

      const callArgs = mockOpenAI.chat.completions.create.mock.calls[0][0];
      const userMessage = callArgs.messages[1].content;

      // Should contain truncated content (3000 chars + prompt text)
      expect(userMessage.length).toBeLessThan(longContent.length + 500);
      expect(userMessage).toContain("a".repeat(3000));
    });

    it("should return fallback summary when OpenAI returns empty response", async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              content: "",
            },
          },
        ],
      };

      mockOpenAI.chat.completions.create.mockResolvedValue(mockResponse);

      const result = await service.generateJapaneseSummary(
        "Test content",
        "Test Title"
      );

      expect(result).toBe(
        "Test Title - 詳細な要約を生成できませんでした。元の記事をご確認ください。"
      );
    });

    it("should return fallback summary when OpenAI API fails", async () => {
      mockOpenAI.chat.completions.create.mockRejectedValue(
        new Error("API Error")
      );

      const result = await service.generateJapaneseSummary(
        "Test content",
        "Test Title"
      );

      expect(result).toBe(
        "Test Title - 詳細な要約を生成できませんでした。元の記事をご確認ください。"
      );
    });

    it("should handle missing choices in response", async () => {
      const mockResponse = {
        choices: [],
      };

      mockOpenAI.chat.completions.create.mockResolvedValue(mockResponse);

      const result = await service.generateJapaneseSummary(
        "Test content",
        "Test Title"
      );

      expect(result).toBe(
        "Test Title - 詳細な要約を生成できませんでした。元の記事をご確認ください。"
      );
    });

    it("should trim whitespace from summary", async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              content: "  \n  テスト要約です。  \n  ",
            },
          },
        ],
      };

      mockOpenAI.chat.completions.create.mockResolvedValue(mockResponse);

      const result = await service.generateJapaneseSummary(
        "Test content",
        "Test Title"
      );

      expect(result).toBe("テスト要約です。");
    });
  });

  describe("constructor", () => {
    it("should use provided API key", () => {
      new SummarizationServiceImpl("custom-key");

      expect(OpenAI).toHaveBeenCalledWith({
        apiKey: "custom-key",
      });
    });

    it("should use environment variable when no API key provided", () => {
      process.env.OPENAI_API_KEY = "env-key";

      new SummarizationServiceImpl();

      expect(OpenAI).toHaveBeenCalledWith({
        apiKey: "env-key",
      });
    });
  });
});
