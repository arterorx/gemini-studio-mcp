import { describe, it, expect } from 'vitest';
import { Session } from '../../src/session/session.js';

describe('Session', () => {
  it('starts with no last image', () => {
    expect(new Session().getLastImageId()).toBeNull();
  });
  it('remembers the last image id', () => {
    const s = new Session();
    s.setLastImageId('xyz');
    expect(s.getLastImageId()).toBe('xyz');
  });
});
