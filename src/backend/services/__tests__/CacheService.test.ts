import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CacheServiceImpl } from '../CacheService';

describe('CacheService', () => {
  let cacheService: CacheServiceImpl;

  beforeEach(() => {
    cacheService = new CacheServiceImpl();
  });

  afterEach(() => {
    cacheService.destroy();
  });

  describe('basic cache operations', () => {
    it('should store and retrieve values', async () => {
      await cacheService.set('test-key', 'test-value', 60);
      const result = await cacheService.get('test-key');
      expect(result).toBe('test-value');
    });

    it('should return null for non-existent keys', async () => {
      const result = await cacheService.get('non-existent');
      expect(result).toBeNull();
    });

    it('should clear all cache entries', async () => {
      await cacheService.set('key1', 'value1', 60);
      await cacheService.set('key2', 'value2', 60);
      
      await cacheService.clear();
      
      expect(await cacheService.get('key1')).toBeNull();
      expect(await cacheService.get('key2')).toBeNull();
    });
  });

  describe('TTL (Time To Live) functionality', () => {
    it('should expire entries after TTL', async () => {
      // Set with 1 second TTL
      await cacheService.set('expire-key', 'expire-value', 1);
      
      // Should be available immediately
      expect(await cacheService.get('expire-key')).toBe('expire-value');
      
      // Wait for expiration
      await new Promise(resolve => setTimeout(resolve, 1100));
      
      // Should be expired
      expect(await cacheService.get('expire-key')).toBeNull();
    });

    it('should not expire entries before TTL', async () => {
      await cacheService.set('valid-key', 'valid-value', 10);
      
      // Wait a short time (less than TTL)
      await new Promise(resolve => setTimeout(resolve, 100));
      
      expect(await cacheService.get('valid-key')).toBe('valid-value');
    });
  });

  describe('cache key generation', () => {
    it('should generate keys with prefix and parts', () => {
      const key = CacheServiceImpl.generateKey('stories', '123');
      expect(key).toBe('stories:123');
    });

    it('should generate keys with multiple parts', () => {
      const key = CacheServiceImpl.generateKey('content', 'url', 'https://example.com');
      expect(key).toBe('content:url:https://example.com');
    });

    it('should handle empty parts', () => {
      const key = CacheServiceImpl.generateKey('prefix');
      expect(key).toBe('prefix:');
    });
  });

  describe('prefix-based operations', () => {
    it('should clear entries by prefix', async () => {
      await cacheService.set('stories:1', 'story1', 60);
      await cacheService.set('stories:2', 'story2', 60);
      await cacheService.set('content:url1', 'content1', 60);
      
      await cacheService.clearByPrefix('stories:');
      
      expect(await cacheService.get('stories:1')).toBeNull();
      expect(await cacheService.get('stories:2')).toBeNull();
      expect(await cacheService.get('content:url1')).toBe('content1');
    });

    it('should not affect other entries when clearing by prefix', async () => {
      await cacheService.set('test:1', 'value1', 60);
      await cacheService.set('other:1', 'value2', 60);
      
      await cacheService.clearByPrefix('test:');
      
      expect(await cacheService.get('test:1')).toBeNull();
      expect(await cacheService.get('other:1')).toBe('value2');
    });
  });

  describe('cache statistics and utilities', () => {
    it('should return cache statistics', async () => {
      await cacheService.set('key1', 'value1', 60);
      await cacheService.set('key2', 'value2', 60);
      
      const stats = cacheService.getStats();
      expect(stats.size).toBe(2);
      expect(stats.keys).toContain('key1');
      expect(stats.keys).toContain('key2');
    });

    it('should check if key exists', async () => {
      await cacheService.set('existing-key', 'value', 60);
      
      expect(cacheService.has('existing-key')).toBe(true);
      expect(cacheService.has('non-existing-key')).toBe(false);
    });

    it('should return correct stats after clearing', async () => {
      await cacheService.set('key1', 'value1', 60);
      await cacheService.clear();
      
      const stats = cacheService.getStats();
      expect(stats.size).toBe(0);
      expect(stats.keys).toEqual([]);
    });
  });

  describe('cleanup functionality', () => {
    it('should clean up expired entries when forced', async () => {
      // Set entries with short TTL
      await cacheService.set('expire1', 'value1', 1);
      await cacheService.set('expire2', 'value2', 1);
      await cacheService.set('keep', 'value3', 300);
      
      // Verify all entries are initially present
      expect(cacheService.getStats().size).toBe(3);
      
      // Wait for expiration
      await new Promise(resolve => setTimeout(resolve, 1100));
      
      // Force cleanup
      cacheService.forceCleanup();
      
      const stats = cacheService.getStats();
      expect(stats.size).toBe(1);
      expect(stats.keys).toContain('keep');
      expect(stats.keys).not.toContain('expire1');
      expect(stats.keys).not.toContain('expire2');
    });
  });

  describe('error handling and edge cases', () => {
    it('should handle empty string values', async () => {
      await cacheService.set('empty', '', 60);
      expect(await cacheService.get('empty')).toBe('');
    });

    it('should handle very long keys', async () => {
      const longKey = 'a'.repeat(1000);
      await cacheService.set(longKey, 'value', 60);
      expect(await cacheService.get(longKey)).toBe('value');
    });

    it('should handle very long values', async () => {
      const longValue = 'x'.repeat(10000);
      await cacheService.set('long-value', longValue, 60);
      expect(await cacheService.get('long-value')).toBe(longValue);
    });

    it('should handle zero TTL', async () => {
      await cacheService.set('zero-ttl', 'value', 0);
      // Should expire immediately
      expect(await cacheService.get('zero-ttl')).toBeNull();
    });

    it('should handle negative TTL', async () => {
      await cacheService.set('negative-ttl', 'value', -1);
      // Should expire immediately
      expect(await cacheService.get('negative-ttl')).toBeNull();
    });
  });

  describe('memory management', () => {
    it('should properly destroy and cleanup resources', () => {
      const testCache = new CacheServiceImpl();
      
      // Add some entries
      testCache.set('key1', 'value1', 60);
      testCache.set('key2', 'value2', 60);
      
      expect(testCache.getStats().size).toBe(2);
      
      // Destroy should clear everything
      testCache.destroy();
      
      expect(testCache.getStats().size).toBe(0);
    });
  });
});