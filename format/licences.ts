/** What each licence allows, so a list can be filtered by it. No NoDerivatives licence: drawing over something adapts it. */
export const LICENCES = {
  'CC0 1.0': { url: 'https://creativecommons.org/publicdomain/zero/1.0/', credit: false, nonCommercial: false, shareAlike: false },
  'CC BY 2.0': { url: 'https://creativecommons.org/licenses/by/2.0/', credit: true, nonCommercial: false, shareAlike: false },
  'CC BY 3.0': { url: 'https://creativecommons.org/licenses/by/3.0/', credit: true, nonCommercial: false, shareAlike: false },
  'CC BY 4.0': { url: 'https://creativecommons.org/licenses/by/4.0/', credit: true, nonCommercial: false, shareAlike: false },
  'CC BY-SA 3.0': { url: 'https://creativecommons.org/licenses/by-sa/3.0/', credit: true, nonCommercial: false, shareAlike: true },
  'CC BY-SA 4.0': { url: 'https://creativecommons.org/licenses/by-sa/4.0/', credit: true, nonCommercial: false, shareAlike: true },
  'CC BY-NC 4.0': { url: 'https://creativecommons.org/licenses/by-nc/4.0/', credit: true, nonCommercial: true, shareAlike: false },
  'CC BY-NC-SA 3.0': { url: 'https://creativecommons.org/licenses/by-nc-sa/3.0/', credit: true, nonCommercial: true, shareAlike: true },
  'CC BY-NC-SA 4.0': { url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', credit: true, nonCommercial: true, shareAlike: true },
  'ODC-By 1.0': { url: 'https://opendatacommons.org/licenses/by/1-0/', credit: true, nonCommercial: false, shareAlike: false },
} as const;
export type Licence = keyof typeof LICENCES;
