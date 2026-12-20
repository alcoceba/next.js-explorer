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
import McpPopover, { MCP_PACKAGE_SPEC, PRINT_TOKEN_COMMAND } from './McpPopover';

jest.mock('../utils/copy', () => ({
  ...jest.requireActual('../utils/copy'),
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

const VALID_TOKEN = '0123456789abcdef0123456789abcdef';

const defaultStatusResponse = (overrides = {}) => ({
  ok: true,
  status: 'disconnected',
  enabled: false,
  port: DEFAULT_MCP_PORT,
  hasToken: false,
  error: null,
  sharedTabs: [],
  ...overrides,
});

describe('McpPopover', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    browser.storage.local.get.mockResolvedValue({});
    browser.runtime.sendMessage.mockResolvedValue(defaultStatusResponse());
    copyHelper.copyToClipboard.mockResolvedValue(true);
  });

  it('opens a slide-over Drawer with zero-secret pinned IDE snippets, --print-token helper, all 7 nextjs_explorer_* tools, and smooth close', async () => {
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
    expect(screen.getByText('Disconnected')).toBeInTheDocument();

    const toggle = screen.getByRole('switch', { name: 'Enable Local MCP Bridge' });
    expect(toggle).not.toBeChecked();

    // 2-step zero-secret setup guide
    expect(screen.getByText('Add to your AI agent')).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'IDE setup instructions' })).toBeInTheDocument();
    expect(screen.getByText('Pair once with your local token')).toBeInTheDocument();
    expect(screen.getByText(PRINT_TOKEN_COMMAND)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect to Local Bridge' })).toBeInTheDocument();

    // Copied IDE snippet (Claude Code first by default) uses pinned exact version and contains ZERO secrets
    await user.click(screen.getByRole('button', { name: 'Copy Claude Code snippet' }));
    const copiedSnippet = copyHelper.copyToClipboard.mock.calls[0][0];
    expect(copiedSnippet).toContain(MCP_PACKAGE_SPEC);
    expect(copiedSnippet).not.toContain('NEXTJS_EXPLORER_MCP_TOKEN');

    // Copy --print-token helper command
    await user.click(screen.getByRole('button', { name: 'Copy print-token command' }));
    expect(copyHelper.copyToClipboard).toHaveBeenLastCalledWith(PRINT_TOKEN_COMMAND);

    // Port and Pairing Token are both visible side-by-side without extra toggles
    expect(screen.getByLabelText('Port')).toBeInTheDocument();
    expect(screen.getByLabelText('Pairing Token')).toBeInTheDocument();

    // Secondary sections are collapsed <details> accordions by default
    const accordions = dialog.querySelectorAll('details');
    expect(accordions.length).toBeGreaterThanOrEqual(2);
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
      screen.getByText('127.0.0.1 loopback only · Mutual HMAC-SHA256 · Read-only · Never incognito')
    ).toBeInTheDocument();

    // Close via Escape and restore focus to trigger
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Local MCP Bridge' })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();

    // Re-open and close via close button
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Local MCP Bridge' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close MCP panel' }));
    expect(screen.queryByRole('dialog', { name: 'Local MCP Bridge' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Re-open and close via backdrop click
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Local MCP Bridge' })).toBeInTheDocument();
    await user.click(screen.getByTestId('mcp-drawer-backdrop'));
    expect(screen.queryByRole('dialog', { name: 'Local MCP Bridge' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('toggles pairing token visibility between password and text', async () => {
    const user = userEvent.setup();
    render(<McpPopover />);

    await user.click(screen.getByRole('button', { name: 'Local MCP Bridge' }));

    const tokenInput = screen.getByLabelText('Pairing Token');
    const showBtn = screen.getByRole('button', { name: 'Show token' });

    expect(tokenInput).toHaveAttribute('type', 'password');
    await user.type(tokenInput, VALID_TOKEN);

    await user.click(showBtn);
    expect(tokenInput).toHaveAttribute('type', 'text');
    const hideBtn = screen.getByRole('button', { name: 'Hide token' });
    expect(hideBtn).toHaveAttribute('aria-pressed', 'true');

    await user.click(hideBtn);
    expect(tokenInput).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Show token' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('renders live shared tabs and prompts in Live mode when connected and refreshes tabs via Refresh', async () => {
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
    await user.click(screen.getByRole('button', { name: 'Local MCP Bridge' }));

    expect(await screen.findByText('Trail Running Shoes | Shop')).toBeInTheDocument();
    expect(screen.getByText('https://shop.example.com/products/1')).toBeInTheDocument();
    expect(screen.getByText('Tab #10')).toBeInTheDocument();
    expect(screen.getByText('Try asking your AI')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Refresh shared tabs' }));

    expect(await screen.findByText('Docs Home')).toBeInTheDocument();
    expect(screen.getByText('Tab #22')).toBeInTheDocument();
  });

  it('validates empty token, unsafe token format, and invalid port before sending MCP_CONNECT', async () => {
    const user = userEvent.setup();
    render(<McpPopover />);

    await user.click(screen.getByRole('button', { name: 'Local MCP Bridge' }));

    // Empty token
    await user.click(screen.getByRole('button', { name: 'Connect to Local Bridge' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/pairing token/i);

    // Invalid / shell-injection token format
    const tokenInput = screen.getByLabelText('Pairing Token');
    await user.type(tokenInput, 'bad;rm -rf /');
    await user.click(screen.getByRole('button', { name: 'Connect to Local Bridge' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Invalid pairing token format/i);

    // Invalid port
    const portInput = screen.getByLabelText('Port');
    await user.clear(portInput);
    await user.type(portInput, '70000');
    await user.clear(tokenInput);
    await user.type(tokenInput, VALID_TOKEN);
    await user.click(screen.getByRole('button', { name: 'Connect to Local Bridge' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/between 1 and 65535/i);
    expect(browser.runtime.sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: MESSAGE_TYPE.MCP_CONNECT })
    );
  });

  it('connects and disconnects via background runtime messages and opt-in switch', async () => {
    const user = userEvent.setup();
    browser.runtime.sendMessage.mockImplementation(async (message) => {
      if (message.type === MESSAGE_TYPE.MCP_CONNECT) {
        return {
          ok: true,
          status: 'connecting',
          enabled: true,
          port: 19400,
          hasToken: true,
          error: null,
        };
      }
      if (message.type === MESSAGE_TYPE.MCP_DISCONNECT) {
        return {
          ok: true,
          status: 'disconnected',
          enabled: false,
          port: 19400,
          hasToken: true,
          error: null,
        };
      }
      return defaultStatusResponse();
    });

    render(<McpPopover />);
    await user.click(screen.getByRole('button', { name: 'Local MCP Bridge' }));

    const portInput = screen.getByLabelText('Port');
    await user.clear(portInput);
    await user.type(portInput, '19400');
    const tokenInput = screen.getByLabelText('Pairing Token');
    await user.type(tokenInput, VALID_TOKEN);
    await user.click(screen.getByRole('button', { name: 'Connect to Local Bridge' }));

    await waitFor(() => {
      expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
        type: MESSAGE_TYPE.MCP_CONNECT,
        config: { port: 19400, token: VALID_TOKEN },
      });
    });

    expect(screen.getByText('Connecting')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Enable Local MCP Bridge' })).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Disconnect' }));

    await waitFor(() => {
      expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
        type: MESSAGE_TYPE.MCP_DISCONNECT,
      });
    });
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Enable Local MCP Bridge' })).not.toBeChecked();
    // Once configured, disconnecting keeps the compact Edit | Reconnect view instead of the setup wizard
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(screen.queryByText('Add to your AI agent')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reconnect' }));
    await waitFor(() => {
      expect(browser.runtime.sendMessage).toHaveBeenLastCalledWith({
        type: MESSAGE_TYPE.MCP_CONNECT,
        config: { port: 19400, token: VALID_TOKEN },
      });
    });
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
  });

  it('updates live status and displays invalid token errors on MCP_STATUS_CHANGED broadcasts', async () => {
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
          hasToken: true,
          error: null,
        },
      });
    });

    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('127.0.0.1:19372')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();

    // Clicking Edit reveals the Port & Token form while connected
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Port')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save & Reconnect' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();

    act(() => {
      listener({
        type: MESSAGE_TYPE.MCP_STATUS_CHANGED,
        status: {
          status: 'disconnected',
          enabled: false,
          port: 19372,
          hasToken: true,
          error: 'Invalid token (Unauthorized)',
        },
      });
    });

    expect(screen.getByText('Disconnected')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid token (Unauthorized)');

    unmount();
    expect(browser.runtime.onMessage.removeListener).toHaveBeenCalledWith(listener);
  });

  it('switches IDE setup tabs with pinned version, zero secrets, and optional custom port', async () => {
    const user = userEvent.setup();
    browser.storage.local.get.mockResolvedValue({
      mcpConfig: { enabled: false, port: 19372, token: VALID_TOKEN },
    });
    render(<McpPopover />);

    await user.click(screen.getByRole('button', { name: 'Local MCP Bridge' }));

    // Default tab is Claude Code with pinned version and zero secrets
    const claudeTab = screen.getByRole('tab', { name: 'Claude Code' });
    expect(claudeTab).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByText(`claude mcp add nextjs-explorer -- npx -y ${MCP_PACKAGE_SPEC}`)
    ).toBeInTheDocument();

    // Switch to Codex and OpenCode
    await user.click(screen.getByRole('tab', { name: 'Codex' }));
    expect(
      screen.getByText(`codex mcp add nextjs-explorer -- npx -y ${MCP_PACKAGE_SPEC}`)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'OpenCode' }));
    expect(
      screen.getByText(`opencode mcp add nextjs-explorer --global -- npx -y ${MCP_PACKAGE_SPEC}`)
    ).toBeInTheDocument();

    // Switch to Cursor
    await user.click(screen.getByRole('tab', { name: 'Cursor' }));
    expect(screen.getByRole('tab', { name: 'Cursor' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('.cursor/mcp.json or ~/.cursor/mcp.json')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy Cursor snippet' }));
    const cursorSnippet = copyHelper.copyToClipboard.mock.calls[0][0];
    expect(cursorSnippet).toContain(`"${MCP_PACKAGE_SPEC}"`);
    expect(cursorSnippet).not.toContain(VALID_TOKEN);
    expect(cursorSnippet).not.toContain('NEXTJS_EXPLORER_MCP_TOKEN');
    await waitFor(() => {
      expect(screen.getByText('Copied!')).toBeInTheDocument();
    });

    // Switch to Antigravity and Windsurf
    await user.click(screen.getByRole('tab', { name: 'Antigravity' }));
    expect(screen.getByText('~/.gemini/config/mcp_config.json')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Windsurf' }));
    expect(screen.getByText('~/.codeium/windsurf/mcp_config.json')).toBeInTheDocument();

    // Custom port updates snippet without leaking token
    const portInput = screen.getByLabelText('Port');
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
