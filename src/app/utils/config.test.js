jest.mock('webextension-polyfill', () => ({
  storage: {
    local: {
      get: jest.fn(() => Promise.resolve({})),
      set: jest.fn(() => Promise.resolve()),
    },
  },
}));

import browser from 'webextension-polyfill';
import * as config from './config';

describe('config utils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    browser.storage.local.get.mockResolvedValue({});
    browser.storage.local.set.mockResolvedValue();
  });

  it('getTheme returns a Promise', () => {
    expect(config.getTheme()).toBeInstanceOf(Promise);
  });

  it('setTheme returns a Promise', () => {
    expect(config.setTheme('dark')).toBeInstanceOf(Promise);
  });

  it('getShowSizes returns a Promise', () => {
    expect(config.getShowSizes()).toBeInstanceOf(Promise);
  });

  it('setShowSizes returns a Promise', () => {
    expect(config.setShowSizes(true)).toBeInstanceOf(Promise);
  });

  it('sanitizeInspectorWidth clamps valid finite numbers and falls back to default for invalid inputs', () => {
    expect(config.DEFAULT_INSPECTOR_WIDTH).toBe(420);
    expect(config.MIN_INSPECTOR_WIDTH).toBe(400);
    expect(config.MAX_INSPECTOR_WIDTH).toBe(640);

    expect(config.sanitizeInspectorWidth(420)).toBe(420);
    expect(config.sanitizeInspectorWidth(420.6)).toBe(421);
    expect(config.sanitizeInspectorWidth(100)).toBe(400);
    expect(config.sanitizeInspectorWidth(900)).toBe(640);
    expect(config.sanitizeInspectorWidth(undefined)).toBe(420);
    expect(config.sanitizeInspectorWidth(null)).toBe(420);
    expect(config.sanitizeInspectorWidth('400')).toBe(420);
    expect(config.sanitizeInspectorWidth(Number.NaN)).toBe(420);
    expect(config.sanitizeInspectorWidth(Number.POSITIVE_INFINITY)).toBe(420);
  });

  it('getInspectorWidth reads inspectorWidth from browser.storage.local', async () => {
    browser.storage.local.get.mockResolvedValueOnce({ inspectorWidth: 420 });
    await expect(config.getInspectorWidth()).resolves.toEqual({ inspectorWidth: 420 });
    expect(browser.storage.local.get).toHaveBeenCalledWith('inspectorWidth');
  });

  it('setInspectorWidth persists sanitized inspectorWidth to browser.storage.local', async () => {
    await config.setInspectorWidth(480);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ inspectorWidth: 480 });

    await config.setInspectorWidth(120);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ inspectorWidth: 400 });

    await config.setInspectorWidth(999);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ inspectorWidth: 640 });
  });

  it('getSearchRegex reads searchRegex from browser.storage.local', async () => {
    browser.storage.local.get.mockResolvedValueOnce({ searchRegex: true });
    await expect(config.getSearchRegex()).resolves.toEqual({ searchRegex: true });
    expect(browser.storage.local.get).toHaveBeenCalledWith('searchRegex');
  });

  it('setSearchRegex persists boolean searchRegex to browser.storage.local', async () => {
    await config.setSearchRegex(true);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ searchRegex: true });

    await config.setSearchRegex(0);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ searchRegex: false });
  });

  it('sanitizePinnedTools falls back to defaults for non-arrays, filters/orders valid tree IDs, and strips legacy export IDs', () => {
    expect(config.PINNABLE_TOOL_IDS).toEqual(['refresh', 'sort', 'sizes', 'expand', 'collapse']);
    expect(config.sanitizePinnedTools(undefined)).toEqual(config.DEFAULT_PINNED_TOOLS);
    expect(config.sanitizePinnedTools(null)).toEqual(config.DEFAULT_PINNED_TOOLS);
    expect(config.sanitizePinnedTools('invalid')).toEqual(config.DEFAULT_PINNED_TOOLS);
    expect(config.sanitizePinnedTools([])).toEqual([]);
    expect(
      config.sanitizePinnedTools([
        'copy',
        'exportRaw',
        'exportFormatted',
        'expand',
        'unknown',
        'refresh',
        'expand',
      ])
    ).toEqual(['refresh', 'expand']);
  });

  it('getPinnedTools returns defaults when unset and strips legacy export IDs from storage', async () => {
    await expect(config.getPinnedTools()).resolves.toEqual(['refresh']);

    browser.storage.local.get.mockResolvedValueOnce({
      pinnedTools: ['exportRaw', 'copy', 'exportFormatted', 'sort', 'collapse', 'bogus'],
    });
    await expect(config.getPinnedTools()).resolves.toEqual(['sort', 'collapse']);
  });

  it('setPinnedTools persists sanitized tree tool IDs to browser.storage.local', async () => {
    await config.setPinnedTools(['copy', 'expand', 'invalid', 'refresh']);
    expect(browser.storage.local.set).toHaveBeenCalledWith({
      pinnedTools: ['refresh', 'expand'],
    });
  });

  it('sanitizeAiCopyBudget validates presets and falls back to balanced', () => {
    expect(config.DEFAULT_AI_COPY_BUDGET).toBe('balanced');
    expect(config.sanitizeAiCopyBudget('compact')).toBe('compact');
    expect(config.sanitizeAiCopyBudget('balanced')).toBe('balanced');
    expect(config.sanitizeAiCopyBudget('detailed')).toBe('detailed');
    expect(config.sanitizeAiCopyBudget('invalid')).toBe('balanced');
    expect(config.sanitizeAiCopyBudget(null)).toBe('balanced');
    expect(config.sanitizeAiCopyBudget(undefined)).toBe('balanced');
    expect(config.sanitizeAiCopyBudget(123)).toBe('balanced');
  });

  it('getAiCopyBudget reads and sanitizes aiCopyBudget from browser.storage.local', async () => {
    await expect(config.getAiCopyBudget()).resolves.toBe('balanced');
    expect(browser.storage.local.get).toHaveBeenCalledWith('aiCopyBudget');

    browser.storage.local.get.mockResolvedValueOnce({ aiCopyBudget: 'detailed' });
    await expect(config.getAiCopyBudget()).resolves.toBe('detailed');

    browser.storage.local.get.mockResolvedValueOnce({ aiCopyBudget: 'bogus' });
    await expect(config.getAiCopyBudget()).resolves.toBe('balanced');
  });

  it('setAiCopyBudget sanitizes and persists aiCopyBudget to browser.storage.local', async () => {
    await config.setAiCopyBudget('compact');
    expect(browser.storage.local.set).toHaveBeenCalledWith({ aiCopyBudget: 'compact' });

    await config.setAiCopyBudget('unknown');
    expect(browser.storage.local.set).toHaveBeenCalledWith({ aiCopyBudget: 'balanced' });
  });

  describe('feedback persistence', () => {
    it('getFeedbackState returns safe defaults when storage is empty or malformed', async () => {
      await expect(config.getFeedbackState()).resolves.toEqual({
        openCount: 0,
        submitted: false,
        dismissed: false,
        rating: null,
      });

      browser.storage.local.get.mockResolvedValueOnce({
        feedbackOpenCount: -3,
        feedbackSubmitted: 0,
        feedbackDismissed: '',
        feedbackRating: 'invalid-rating',
      });
      await expect(config.getFeedbackState()).resolves.toEqual({
        openCount: 0,
        submitted: false,
        dismissed: false,
        rating: null,
      });

      browser.storage.local.get.mockResolvedValueOnce({
        feedbackOpenCount: '5',
        feedbackRating: 42,
      });
      await expect(config.getFeedbackState()).resolves.toEqual({
        openCount: 0,
        submitted: false,
        dismissed: false,
        rating: null,
      });
    });

    it('getFeedbackState returns normalized persisted values', async () => {
      browser.storage.local.get.mockResolvedValueOnce({
        feedbackOpenCount: 7.9,
        feedbackSubmitted: true,
        feedbackDismissed: false,
        feedbackRating: 'great',
      });

      await expect(config.getFeedbackState()).resolves.toEqual({
        openCount: 7,
        submitted: true,
        dismissed: false,
        rating: 'great',
      });
      expect(browser.storage.local.get).toHaveBeenCalledWith([
        'feedbackOpenCount',
        'feedbackSubmitted',
        'feedbackDismissed',
        'feedbackRating',
      ]);
    });

    it('incrementOpenCount increments feedbackOpenCount and returns updated FeedbackState', async () => {
      browser.storage.local.get.mockResolvedValueOnce({
        feedbackOpenCount: 4,
        feedbackSubmitted: false,
        feedbackDismissed: false,
        feedbackRating: null,
      });

      await expect(config.incrementOpenCount()).resolves.toEqual({
        openCount: 5,
        submitted: false,
        dismissed: false,
        rating: null,
      });
      expect(browser.storage.local.set).toHaveBeenCalledWith({ feedbackOpenCount: 5 });
    });

    it('incrementOpenCount serializes concurrent calls atomically without lost updates', async () => {
      let storedCount = 0;
      browser.storage.local.get.mockImplementation(async () => ({
        feedbackOpenCount: storedCount,
      }));
      browser.storage.local.set.mockImplementation(async (patch) => {
        await Promise.resolve();
        if (typeof patch.feedbackOpenCount === 'number') {
          storedCount = patch.feedbackOpenCount;
        }
      });

      const [first, second, third] = await Promise.all([
        config.incrementOpenCount(),
        config.incrementOpenCount(),
        config.incrementOpenCount(),
      ]);

      expect(first.openCount).toBe(1);
      expect(second.openCount).toBe(2);
      expect(third.openCount).toBe(3);
      expect(storedCount).toBe(3);
    });

    it('saveFeedbackVote persists valid ratings and ignores invalid ratings', async () => {
      await config.saveFeedbackVote('good');
      expect(browser.storage.local.set).toHaveBeenCalledWith({
        feedbackSubmitted: true,
        feedbackRating: 'good',
        feedbackDismissed: false,
      });

      browser.storage.local.set.mockClear();
      await config.saveFeedbackVote('invalid');
      await config.saveFeedbackVote(null);
      expect(browser.storage.local.set).not.toHaveBeenCalled();
    });

    it('dismissFeedbackPrompt sets feedbackDismissed to true', async () => {
      await config.dismissFeedbackPrompt();
      expect(browser.storage.local.set).toHaveBeenCalledWith({ feedbackDismissed: true });
    });
  });

  describe('MCP bridge config persistence', () => {
    it('DEFAULT_MCP_CONFIG disables the bridge by default on port 19372', () => {
      expect(config.DEFAULT_MCP_CONFIG).toEqual({
        enabled: false,
        port: 19372,
        token: '',
      });
    });

    it('sanitizeMcpConfig validates port bounds, trims token, and falls back to safe defaults', () => {
      expect(config.sanitizeMcpConfig(undefined)).toEqual({
        enabled: false,
        port: 19372,
        token: '',
      });
      expect(config.sanitizeMcpConfig(null)).toEqual({
        enabled: false,
        port: 19372,
        token: '',
      });
      expect(config.sanitizeMcpConfig({ enabled: 1, port: '20400', token: '  abc123  ' })).toEqual({
        enabled: true,
        port: 20400,
        token: 'abc123',
      });
      expect(config.sanitizeMcpConfig({ enabled: true, port: 0, token: 't' })).toEqual({
        enabled: true,
        port: 19372,
        token: 't',
      });
      expect(config.sanitizeMcpConfig({ enabled: true, port: 70000, token: 't' })).toEqual({
        enabled: true,
        port: 19372,
        token: 't',
      });
      expect(config.sanitizeMcpConfig({ enabled: false, port: 19372.5, token: 123 })).toEqual({
        enabled: false,
        port: 19372,
        token: '',
      });
    });

    it('getMcpConfig reads and sanitizes mcpConfig from browser.storage.local', async () => {
      await expect(config.getMcpConfig()).resolves.toEqual({
        enabled: false,
        port: 19372,
        token: '',
      });
      expect(browser.storage.local.get).toHaveBeenCalledWith('mcpConfig');

      browser.storage.local.get.mockResolvedValueOnce({
        mcpConfig: { enabled: true, port: 19400, token: 'secret-token' },
      });
      await expect(config.getMcpConfig()).resolves.toEqual({
        enabled: true,
        port: 19400,
        token: 'secret-token',
      });
    });

    it('setMcpConfig sanitizes and persists mcpConfig to browser.storage.local', async () => {
      const saved = await config.setMcpConfig({
        enabled: true,
        port: '19500',
        token: '  tok-123 ',
      });

      expect(saved).toEqual({
        enabled: true,
        port: 19500,
        token: 'tok-123',
      });
      expect(browser.storage.local.set).toHaveBeenCalledWith({
        mcpConfig: {
          enabled: true,
          port: 19500,
          token: 'tok-123',
        },
      });
    });
  });

  describe('sidebar tab & layout persistence', () => {
    it('sanitizes active inspector tab with safe fallback', () => {
      expect(config.sanitizeInspectorTab('tree')).toBe('tree');
      expect(config.sanitizeInspectorTab('network')).toBe('network');
      expect(config.sanitizeInspectorTab('unknown')).toBe('inspector');
      expect(config.sanitizeInspectorTab(null)).toBe('inspector');
    });

    it('getInspectorTab and setInspectorTab read and persist active tab', async () => {
      await expect(config.getInspectorTab()).resolves.toBe('inspector');
      expect(browser.storage.local.get).toHaveBeenCalledWith('inspectorTab');

      browser.storage.local.get.mockResolvedValueOnce({ inspectorTab: 'tree' });
      await expect(config.getInspectorTab()).resolves.toBe('tree');

      await expect(config.setInspectorTab('audit')).resolves.toBe('audit');
      expect(browser.storage.local.set).toHaveBeenCalledWith({ inspectorTab: 'audit' });
    });

    it('sanitizeSidebarTabs deduplicates order, appends missing tabs, and keeps at least one tab visible', () => {
      expect(config.sanitizeSidebarTabs(null)).toEqual({
        order: ['inspector', 'tree', 'audit', 'diff', 'network'],
        hidden: [],
      });

      expect(
        config.sanitizeSidebarTabs({
          order: ['tree', 'network', 'tree', 'invalid'],
          hidden: ['diff', 'invalid'],
        })
      ).toEqual({
        order: ['tree', 'network', 'inspector', 'audit', 'diff'],
        hidden: ['diff'],
      });

      // Attempting to hide all tabs keeps the first tab in order visible
      expect(
        config.sanitizeSidebarTabs({
          order: ['network', 'tree', 'inspector', 'audit', 'diff'],
          hidden: ['network', 'tree', 'inspector', 'audit', 'diff'],
        })
      ).toEqual({
        order: ['network', 'tree', 'inspector', 'audit', 'diff'],
        hidden: ['tree', 'inspector', 'audit', 'diff'],
      });
    });

    it('getSidebarTabs and setSidebarTabs read and persist sanitized tab config', async () => {
      browser.storage.local.get.mockResolvedValueOnce({
        sidebarTabs: { order: ['tree', 'inspector'], hidden: ['diff'] },
      });
      await expect(config.getSidebarTabs()).resolves.toEqual({
        order: ['tree', 'inspector', 'audit', 'diff', 'network'],
        hidden: ['diff'],
      });

      const saved = await config.setSidebarTabs({
        order: ['audit', 'tree'],
        hidden: ['network'],
      });
      expect(saved).toEqual({
        order: ['audit', 'tree', 'inspector', 'diff', 'network'],
        hidden: ['network'],
      });
      expect(browser.storage.local.set).toHaveBeenCalledWith({ sidebarTabs: saved });
    });
  });
});
