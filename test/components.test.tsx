// @vitest-environment jsdom
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TableView } from '../src/webview/components/TableView';
import { ThemeProvider } from '../src/webview/utils/themeContext';

const vscodeApi = { postMessage: vi.fn(), getState: vi.fn(), setState: vi.fn() };

let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  ReactDOM.unmountComponentAtNode(container);
  container.remove();
  document.body.className = '';
});

describe('TableView', () => {
  it('keeps a single message listener while data goes empty and back', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const messageCalls = (spy: typeof add) => spy.mock.calls.filter(([type]) => type === 'message').length;
    const render = (data: unknown) =>
      act(() => {
        ReactDOM.render(<TableView data={data} vscodeApi={vscodeApi} yamlContent="a: 1\n" documentUri="file:///a.yaml" />, container);
      });

    render({ a: 1 });
    render(null);
    expect(container.textContent).toContain('No valid data to display');
    render({ a: 1 });
    expect(container.querySelector('.yaml-table')).not.toBeNull();
    expect(messageCalls(add)).toBe(1);

    act(() => {
      ReactDOM.unmountComponentAtNode(container);
    });
    expect(messageCalls(remove)).toBe(1);

    add.mockRestore();
    remove.mockRestore();
  });
});

describe('ThemeProvider', () => {
  it('follows VS Code theme changes on <body>', async () => {
    document.body.className = 'vscode-light';
    act(() => {
      ReactDOM.render(<ThemeProvider><span /></ThemeProvider>, container);
    });
    const themed = () => container.querySelector('[data-theme]')!.getAttribute('data-theme');
    expect(themed()).toBe('light');

    await act(async () => {
      document.body.className = 'vscode-dark';
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(themed()).toBe('dark');

    await act(async () => {
      document.body.className = 'vscode-high-contrast-light';
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(themed()).toBe('light');
  });
});
