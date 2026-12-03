import { describe, it, expect, vi, afterEach } from 'vitest';
import { getBuildId } from '../src/ui/buildId';

describe('Build tag reader', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns the build-id meta content written by the Vite config', () => {
    const querySelector = vi.fn(() => ({ getAttribute: () => 'abc1234 2026-11-29' }));
    vi.stubGlobal('document', { querySelector });
    expect(getBuildId()).toBe('abc1234 2026-11-29');
    expect(querySelector).toHaveBeenCalledWith('meta[name="build-id"]');
  });

  it("falls back to 'dev' without a document or without the tag", () => {
    vi.stubGlobal('document', undefined);
    expect(getBuildId()).toBe('dev');
    vi.stubGlobal('document', { querySelector: () => null });
    expect(getBuildId()).toBe('dev');
  });
});
