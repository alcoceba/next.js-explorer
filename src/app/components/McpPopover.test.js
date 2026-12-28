jest.mock('webextension-polyfill', () => ({
  runtime: {
    sendMessage: jest.fn(),
    onMessage: {
      addListener: jest.fn(),
      removeListener: jest.fn(),
    },
  },
  storage: {
    local: {
      get: jest.fn(),
      set: jest.fn(),
    },
  },
}));

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import browser from 'webextension-polyfill';
import { DEFAULT_MCP_PORT, MESSAGE_TYPE } from '../../helpers/constants';
import * as copyHelper from '../utils/copy';
import McpPopover, { MCP_PACKAGE_SPEC } from './McpPopover';

jest.mock('../utils/copy', () => ({
  ...jest.requireActual('../utils/copy'),
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

const defaultStatusResponse = (overrides = {}) => ({
  ok: true,
  status: 'disconnected',
  enabled: false,
  port: DEFAULT_MCP_PORT,
  error: null,
  sharedTabs: [],
  ...overrides,
});

describe('McpPopover (Zero-Config 1-Click Local Bridge)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    browser.storage.local.get.mockResolvedValue({});
    browser.runtime.sendMessage.mockResolvedValue(defaultStatusResponse());
    copyHelper.copyToClipboard.mockResolvedValue(true);
  });

  it('opens a slide-over Drawer with zero-token IDE snippets, all 7 nextjs_explorer_* tools, collapsed custom port, and smooth close', async () => {
    const user = userEvent.setup();
    render(<McpPopover />);

    const trigger = screen.getByRole('button', { name: 'Local MCP Bridge' });
    expect(trigger).toHaveTextContent('MCP');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: 'Local MCP Bridge' })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
        type: MESSAGE_TYPE.MCP_GET_STATUS,
      });
    });

    await user.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog', { name: 'Local MCP Bridge' });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Off')).toBeInTheDocument();

    const toggle = screen.getByRole('switch', { name: 'Enable Local MCP Bridge' });
    expect(toggle).not.toBeChecked();

    // Zero tokens / zero password inputs in the UI
    expect(screen.queryByLabelText(/Pairing Token/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/--print-token/)).not.toBeInTheDocument();
    expect(screen.getByText('Add to your AI agent (once)')).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'IDE setup instructions' })).toBeInTheDocument();

    // Copied IDE snippet uses pinned exact version and contains ZERO secrets
    await user.click(screen.getByRole('button', { name: 'Copy Claude Code snippet' }));
    const copiedSnippet = copyHelper.copyToClipboard.mock.calls[0][0];
    expect(copiedSnippet).toContain(MCP_PACKAGE_SPEC);
    expect(copiedSnippet).not.toContain('NEXTJS_EXPLORER_MCP_TOKEN');

    // Secondary accordions (prompts, tools, advanced custom port) are collapsed by default
    const accordions = dialog.querySelectorAll('details');
    expect(accordions.length).toBeGreaterThanOrEqual(3);
    accordions.forEach((details) => expect(details).not.toHaveAttribute('open'));

    // Expanding Prompt preview lets users copy starter prompts
    await user.click(screen.getByText('Once connected, try asking…'));
    await user.click(screen.getByRole('button', { name: 'Copy Payload Audit prompt' }));
    expect(copyHelper.copyToClipboard).toHaveBeenLastCalledWith(expect.stringContaining('128 KB'));

    // Expanding What can the AI read? lists all 7 unified nextjs_explorer_* tools
    await user.click(screen.getByText('What can the AI read?'));
    for (const toolName of [
      'nextjs_explorer_list_tabs',
      'nextjs_explorer_get_page_summary',
      'nextjs_explorer_get_payload_hotspots',
      'nextjs_explorer_query_page_data',
      'nextjs_explorer_search_page_data',
      'nextjs_explorer_get_resource_timings',
      'nextjs_explorer_get_snapshot_diff',
    ]) {
      expect(screen.getByText(toolName)).toBeInTheDocument();
    }
    expect(
      screen.getByText(
        '127.0.0.1 loopback only · Extension origin verified · Read-only · Never incognito'
      )
    ).toBeInTheDocument();

    // Close via Escape and restore focus to trigger
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Local MCP Bridge' })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();

    // Re-open and close via close button
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Close MCP panel' }));
    expect(screen.queryByRole('dialog', { name: 'Local MCP Bridge' })).not.toBeInTheDocument();

    // Re-open and close via backdrop click
    await user.click(trigger);
    await user.click(screen.getByTestId('mcp-drawer-backdrop'));
    expect(screen.queryByRole('dialog', { name: 'Local MCP Bridge' })).not.toBeInTheDocument();
  });

  it('connects and disconnects in 1 click via switch or button without any token', async () => {
    const user = userEvent.setup();
    browser.runtime.sendMessage.mockImplementation(async (message) => {
      if (message.type === MESSAGE_TYPE.MCP_CONNECT) {
        return {
          ok: true,
          status: 'connecting',
          enabled: true,
          port: DEFAULT_MCP_PORT,
          error: null,
        };
      }
      if (message.type === MESSAGE_TYPE.MCP_DISCONNECT) {
        return {
          ok: true,
          status: 'disconnected',
          enabled: false,
          port: DEFAULT_MCP_PORT,
          error: null,
        };
      }
      return defaultStatusResponse();
    });

    render(<McpPopover />);
    const trigger = screen.getByRole('button', { name: 'Local MCP Bridge' });
    expect(trigger).toHaveAttribute('data-status', 'disconnected');
    await user.click(trigger);

    await user.click(screen.getByRole('switch', { name: 'Enable Local MCP Bridge' }));

    await waitFor(() => {
      expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
        type: MESSAGE_TYPE.MCP_CONNECT,
        config: { port: DEFAULT_MCP_PORT },
      });
    });

    expect(screen.getByText('Waiting for IDE')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Enable Local MCP Bridge' })).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Disconnect' }));

    await waitFor(() => {
      expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
        type: MESSAGE_TYPE.MCP_DISCONNECT,
      });
    });
    expect(screen.getByText('Off')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Enable Local MCP Bridge' })).not.toBeChecked();
  });

  it('renders live shared tabs and prompts when connected and refreshes tabs via Refresh', async () => {
    const user = userEvent.setup();
    let callCount = 0;
    browser.runtime.sendMessage.mockImplementation(async (message) => {
      if (message.type === MESSAGE_TYPE.MCP_GET_STATUS) {
        callCount += 1;
        if (callCount <= 2) {
          return defaultStatusResponse({
            status: 'connected',
            enabled: true,
            sharedTabs: [
              {
                tabId: 10,
                title: 'Trail Running Shoes | Shop',
                url: 'https://shop.example.com/products/1',
              },
            ],
          });
        }
        return defaultStatusResponse({
          status: 'connected',
          enabled: true,
          sharedTabs: [
            {
              tabId: 10,
              title: 'Trail Running Shoes | Shop',
              url: 'https://shop.example.com/products/1',
            },
            {
              tabId: 22,
              title: 'Docs Home',
              url: 'https://docs.example.com/getting-started',
            },
          ],
        });
      }
      return defaultStatusResponse();
    });

    render(<McpPopover />);
    const trigger = screen.getByRole('button', { name: 'Local MCP Bridge' });
    await waitFor(() => {
      expect(trigger).toHaveAttribute('data-status', 'connected');
    });
    await user.click(trigger);

    expect(await screen.findByText('Trail Running Shoes | Shop')).toBeInTheDocument();
    expect(screen.getByText('https://shop.example.com/products/1')).toBeInTheDocument();
    expect(screen.getByText('Tab #10')).toBeInTheDocument();
    expect(screen.getByText('Try asking your AI')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Refresh shared tabs' }));

    expect(await screen.findByText('Docs Home')).toBeInTheDocument();
    expect(screen.getByText('Tab #22')).toBeInTheDocument();
  });

  it('updates live status on MCP_STATUS_CHANGED broadcasts and validates optional custom port in Advanced accordion', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<McpPopover />);

    await waitFor(() => {
      expect(browser.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
    });
    const listener = browser.runtime.onMessage.addListener.mock.calls[0][0];

    await user.click(screen.getByRole('button', { name: 'Local MCP Bridge' }));

    act(() => {
      listener({
        type: MESSAGE_TYPE.MCP_STATUS_CHANGED,
        status: {
          status: 'connected',
          enabled: true,
          port: 19372,
          error: null,
        },
      });
    });

    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('127.0.0.1:19372')).toBeInTheDocument();

    // Open collapsed Advanced (Custom Port) accordion and test invalid port validation
    await user.click(screen.getByText('Advanced (Custom Port)'));
    const portInput = screen.getByLabelText('Loopback Port');
    await user.clear(portInput);
    await user.type(portInput, '70000');
    await user.click(screen.getByRole('button', { name: 'Apply Port' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/between 1 and 65535/i);

    act(() => {
      listener({
        type: MESSAGE_TYPE.MCP_STATUS_CHANGED,
        status: {
          status: 'disconnected',
          enabled: false,
          port: 19372,
          error: 'MCP bridge protocol mismatch — update nextjs-explorer-mcp to v0.3.0+.',
        },
      });
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/protocol mismatch/i);

    unmount();
    expect(browser.runtime.onMessage.removeListener).toHaveBeenCalledWith(listener);
  });

  it('switches IDE setup tabs with pinned version, zero secrets, and optional custom port override', async () => {
    const user = userEvent.setup();
    render(<McpPopover />);

    await user.click(screen.getByRole('button', { name: 'Local MCP Bridge' }));

    const claudeTab = screen.getByRole('tab', { name: 'Claude Code' });
    expect(claudeTab).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByText(`claude mcp add nextjs-explorer -- npx -y ${MCP_PACKAGE_SPEC}`)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Codex' }));
    expect(
      screen.getByText(`codex mcp add nextjs-explorer -- npx -y ${MCP_PACKAGE_SPEC}`)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'OpenCode' }));
    expect(
      screen.getByText(`opencode mcp add nextjs-explorer --global -- npx -y ${MCP_PACKAGE_SPEC}`)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Cursor' }));
    expect(screen.getByText('.cursor/mcp.json or ~/.cursor/mcp.json')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy Cursor snippet' }));
    const cursorSnippet = copyHelper.copyToClipboard.mock.calls[0][0];
    expect(cursorSnippet).toContain(`"${MCP_PACKAGE_SPEC}"`);
    expect(cursorSnippet).not.toContain('NEXTJS_EXPLORER_MCP_TOKEN');
    await waitFor(() => {
      expect(screen.getByText('Copied!')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: 'Antigravity' }));
    expect(screen.getByText('~/.gemini/config/mcp_config.json')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Windsurf' }));
    expect(screen.getByText('~/.codeium/windsurf/mcp_config.json')).toBeInTheDocument();

    // Updating custom port inside Advanced accordion updates CLI snippets dynamically
    await user.click(screen.getByText('Advanced (Custom Port)'));
    const portInput = screen.getByLabelText('Loopback Port');
    await user.clear(portInput);
    await user.type(portInput, '19555');

    await user.click(screen.getByRole('tab', { name: 'Claude Code' }));
    expect(
      screen.getByText(
        `claude mcp add nextjs-explorer -e NEXTJS_EXPLORER_MCP_PORT=19555 -- npx -y ${MCP_PACKAGE_SPEC}`
      )
    ).toBeInTheDocument();
  });
});
