/** Reader settings, as every Casebook app has them, and one of our own. */
import { createSettings, createStorage } from 'casebook-core';

export { motionReduced } from 'casebook-core';
/** `shortcuts`: single keys (V, B, A…). WCAG 2.1.4: they can be switched off. */
export const settings = createSettings(createStorage('casebook-media'), { shortcuts: true });
