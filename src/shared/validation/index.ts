import { Story, ProcessedStory } from '../types';

// Validation functions for API data
export class ValidationError extends Error {
  constructor(message: string, public field?: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

// Validate Hacker News Story data
export function validateStory(data: any): Story {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Story data must be an object');
  }

  if (typeof data.id !== 'number' || data.id <= 0) {
    throw new ValidationError('Story ID must be a positive number', 'id');
  }

  if (typeof data.title !== 'string' || data.title.trim().length === 0) {
    throw new ValidationError('Story title must be a non-empty string', 'title');
  }

  if (data.url !== undefined && (typeof data.url !== 'string' || !isValidUrl(data.url))) {
    throw new ValidationError('Story URL must be a valid URL string', 'url');
  }

  if (data.text !== undefined && typeof data.text !== 'string') {
    throw new ValidationError('Story text must be a string', 'text');
  }

  if (typeof data.score !== 'number' || data.score < 0) {
    throw new ValidationError('Story score must be a non-negative number', 'score');
  }

  if (typeof data.by !== 'string' || data.by.trim().length === 0) {
    throw new ValidationError('Story author must be a non-empty string', 'by');
  }

  if (typeof data.time !== 'number' || data.time <= 0) {
    throw new ValidationError('Story time must be a positive number', 'time');
  }

  if (data.descendants !== undefined && (typeof data.descendants !== 'number' || data.descendants < 0)) {
    throw new ValidationError('Story descendants must be a non-negative number', 'descendants');
  }

  if (data.type !== undefined && typeof data.type !== 'string') {
    throw new ValidationError('Story type must be a string', 'type');
  }

  return {
    id: data.id,
    title: data.title.trim(),
    url: data.url,
    text: data.text,
    score: data.score,
    by: data.by.trim(),
    time: data.time,
    descendants: data.descendants,
    type: data.type || 'story'
  };
}

// Validate ProcessedStory data
export function validateProcessedStory(data: any): ProcessedStory {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('ProcessedStory data must be an object');
  }

  if (typeof data.id !== 'number' || data.id <= 0) {
    throw new ValidationError('ProcessedStory ID must be a positive number', 'id');
  }

  if (typeof data.title !== 'string' || data.title.trim().length === 0) {
    throw new ValidationError('ProcessedStory title must be a non-empty string', 'title');
  }

  if (data.originalUrl !== undefined && (typeof data.originalUrl !== 'string' || !isValidUrl(data.originalUrl))) {
    throw new ValidationError('ProcessedStory originalUrl must be a valid URL string', 'originalUrl');
  }

  if (typeof data.japaneseSummary !== 'string') {
    throw new ValidationError('ProcessedStory japaneseSummary must be a string', 'japaneseSummary');
  }

  if (typeof data.score !== 'number' || data.score < 0) {
    throw new ValidationError('ProcessedStory score must be a non-negative number', 'score');
  }

  if (typeof data.author !== 'string' || data.author.trim().length === 0) {
    throw new ValidationError('ProcessedStory author must be a non-empty string', 'author');
  }

  if (!(data.publishedAt instanceof Date) && typeof data.publishedAt !== 'string') {
    throw new ValidationError('ProcessedStory publishedAt must be a Date or date string', 'publishedAt');
  }

  const validStatuses = ['loading', 'completed', 'error'];
  if (!validStatuses.includes(data.status)) {
    throw new ValidationError(`ProcessedStory status must be one of: ${validStatuses.join(', ')}`, 'status');
  }

  if (data.errorMessage !== undefined && typeof data.errorMessage !== 'string') {
    throw new ValidationError('ProcessedStory errorMessage must be a string', 'errorMessage');
  }

  return {
    id: data.id,
    title: data.title.trim(),
    originalUrl: data.originalUrl,
    japaneseSummary: data.japaneseSummary,
    score: data.score,
    author: data.author.trim(),
    publishedAt: data.publishedAt instanceof Date ? data.publishedAt : new Date(data.publishedAt),
    status: data.status,
    errorMessage: data.errorMessage
  };
}

// Validate array of story IDs from Hacker News API
export function validateStoryIds(data: any): number[] {
  if (!Array.isArray(data)) {
    throw new ValidationError('Story IDs must be an array');
  }

  const validIds: number[] = [];
  for (let i = 0; i < data.length; i++) {
    const id = data[i];
    if (typeof id !== 'number' || id <= 0) {
      throw new ValidationError(`Story ID at index ${i} must be a positive number`);
    }
    validIds.push(id);
  }

  return validIds;
}

// Helper function to validate URLs
function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

// Validate API response structure
export function validateApiResponse<T>(data: any, dataValidator?: (data: any) => T): { success: boolean; data?: T; error?: any } {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('API response must be an object');
  }

  if (typeof data.success !== 'boolean') {
    throw new ValidationError('API response success field must be a boolean', 'success');
  }

  if (data.success && data.data !== undefined && dataValidator) {
    try {
      const validatedData = dataValidator(data.data);
      return { success: true, data: validatedData };
    } catch (error) {
      throw new ValidationError(`Invalid data in API response: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  if (!data.success && data.error) {
    return { success: false, error: data.error };
  }

  return { success: data.success, data: data.data, error: data.error };
}