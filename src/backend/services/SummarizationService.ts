import OpenAI from 'openai';

export interface SummarizationService {
  generateJapaneseSummary(content: string, title: string): Promise<string>;
}

export class SummarizationServiceImpl implements SummarizationService {
  private openai: OpenAI;

  constructor(apiKey?: string) {
    const key = apiKey || process.env.OPENAI_API_KEY;
    
    if (!key || key === 'your_openai_api_key_here') {
      console.warn('OpenAI API key not configured. Using mock responses for development.');
      this.openai = new OpenAI({
        apiKey: 'mock-key-for-development',
      });
    } else {
      this.openai = new OpenAI({
        apiKey: key,
      });
    }
  }

  async generateJapaneseSummary(content: string, title: string): Promise<string> {
    // Check if we're using a mock API key for development
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || apiKey === 'your_openai_api_key_here' || apiKey === 'mock-key-for-development') {
      return this.generateMockSummary(title, content);
    }

    try {
      const prompt = this.createJapanesePrompt(content, title);
      
      const response = await this.openai.chat.completions.create({
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'system',
            content: 'あなたは技術記事の要約を日本語で作成する専門家です。簡潔で分かりやすい要約を作成してください。'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        max_tokens: 200,
        temperature: 0.3,
      });

      const summary = response.choices[0]?.message?.content?.trim();
      
      if (!summary) {
        throw new Error('Empty response from OpenAI');
      }

      return summary;
    } catch (error) {
      console.error('Summarization failed:', error);
      return this.generateFallbackSummary(title);
    }
  }

  private createJapanesePrompt(content: string, title: string): string {
    return `以下の技術記事を日本語で2-3文で要約してください。主要なポイント、技術的な洞察、技術コミュニティへの関連性を含めてください。

タイトル: ${title}

内容:
${content.substring(0, 3000)}

要約は簡潔で分かりやすく、日本の技術者にとって有用な情報を含めてください。`;
  }

  private generateMockSummary(title: string, content: string): string {
    // Generate a simple mock summary for development
    const contentPreview = content.substring(0, 200).replace(/\s+/g, ' ').trim();
    return `【開発用モック要約】${title} - この記事では${contentPreview}について説明されています。技術的な詳細や実装方法について詳しく解説されており、開発者にとって有用な情報が含まれています。`;
  }

  private generateFallbackSummary(title: string): string {
    return `${title} - 詳細な要約を生成できませんでした。元の記事をご確認ください。`;
  }
}