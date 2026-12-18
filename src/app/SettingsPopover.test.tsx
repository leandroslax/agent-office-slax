// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { SettingsPopover } from './SettingsPopover.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('offers logout from the settings panel so wide desktops can sign out', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<SettingsPopover onClose={() => {}} />); });
    const logout = [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Sair');
    expect(logout).toBeTruthy();
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
