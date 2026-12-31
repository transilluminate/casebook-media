import type { Page } from '@playwright/test';
/** Nothing's half way through fading, which would pass for words too faint to read. */
export const calm = (page: Page) => page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running'));
