import { describe, expect, test } from 'vitest';
import { normalizeDistinctId } from './distinct-id';

describe('normalizeDistinctId', () => {
  test('lowercases a wallet address', () => {
    expect(normalizeDistinctId('0xF4F42dA1b2C3d4E5f60718293a4B5c6D7e8FA28E')).toBe(
      '0xf4f42da1b2c3d4e5f60718293a4b5c6d7e8fa28e',
    );
  });

  test('keeps any other distinct ID as sent', () => {
    expect(normalizeDistinctId('User-123')).toBe('User-123');
    expect(normalizeDistinctId('0xABC')).toBe('0xABC');
    expect(normalizeDistinctId(undefined)).toBe(undefined);
  });
});
