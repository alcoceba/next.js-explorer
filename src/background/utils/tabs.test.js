import * as tabs from './tabs';

describe('tabs util', () => {
  it('should export at least one function', () => {
    expect(Object.keys(tabs).length).toBeGreaterThan(0);
  });
});
import { getCurrentTab, shouldInspectTabUpdate } from './tabs';

jest.mock('webextension-polyfill', () => ({
  tabs: {
    query: jest.fn(),
  },
}));
import browser from 'webextension-polyfill';

describe('getCurrentTab', () => {
  it('returns the first tab when successful', async () => {
    browser.tabs.query.mockResolvedValue([{ id: 1, title: 'Tab1' }]);
    const tab = await getCurrentTab();
    expect(tab).toEqual({ id: 1, title: 'Tab1' });
    expect(browser.tabs.query).toHaveBeenCalledWith({ active: true, currentWindow: true });
  });

  it('returns 0 on error', async () => {
    browser.tabs.query.mockRejectedValue(new Error('fail'));
    const tab = await getCurrentTab();
    expect(tab).toBe(0);
  });
});

describe('shouldInspectTabUpdate', () => {
  it('returns true when active tab completes loading', () => {
    expect(shouldInspectTabUpdate({ status: 'complete' }, { active: true })).toBe(true);
  });

  it('returns true when active tab URL changes (SPA navigation)', () => {
    expect(shouldInspectTabUpdate({ url: 'https://example.com/about' }, { active: true })).toBe(
      true
    );
  });

  it('returns false for inactive tabs even when complete or URL changes', () => {
    expect(shouldInspectTabUpdate({ status: 'complete' }, { active: false })).toBe(false);
    expect(shouldInspectTabUpdate({ url: 'https://example.com/about' }, { active: false })).toBe(
      false
    );
    expect(shouldInspectTabUpdate({ status: 'complete' }, undefined)).toBe(false);
  });

  it('returns false for intermediate loading, title, or favicon updates on active tab', () => {
    expect(shouldInspectTabUpdate({ status: 'loading' }, { active: true })).toBe(false);
    expect(
      shouldInspectTabUpdate(
        { status: 'loading', url: 'https://example.com/page' },
        { active: true }
      )
    ).toBe(false);
    expect(shouldInspectTabUpdate({ title: 'New Title' }, { active: true })).toBe(false);
    expect(shouldInspectTabUpdate({ favIconUrl: '/icon.png' }, { active: true })).toBe(false);
    expect(shouldInspectTabUpdate({}, { active: true })).toBe(false);
    expect(shouldInspectTabUpdate(undefined, { active: true })).toBe(false);
  });
});
