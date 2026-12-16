// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useOfficeStore } from '../state/store.ts';
import { ChatMarkdown } from './ChatMarkdown.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  useOfficeStore.getState().updateSettings({ locale: 'en' });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('renders Markdown headings, emphasis and a copyable code block without executing HTML', async () => {
  await act(async () => root.render(
    <ChatMarkdown text={'# Title\n\nThis is **bold**.\n\n```ts\nconst x = 1;\n```\n\n<script>window.hacked = true</script>'} />,
  ));
  expect(container.querySelector('h1')?.textContent).toBe('Title');
  expect(container.querySelector('strong')?.textContent).toBe('bold');
  expect(container.querySelector('pre code')?.textContent).toContain('const x = 1;');
  expect(container.querySelector('button[aria-label="Copy code"]')).toBeTruthy();
  expect(container.querySelector('script')).toBeNull();
  expect((window as { hacked?: boolean }).hacked).toBeUndefined();
});

it('copies code block contents and shows feedback', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await act(async () => root.render(<ChatMarkdown text={'```bash\nnpm test\n```'} />));
  const button = container.querySelector('button[aria-label="Copy code"]') as HTMLButtonElement;
  await act(async () => { button.click(); });
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('npm test'));
  await vi.waitFor(() => expect(button.textContent).toContain('Copied'));
});
