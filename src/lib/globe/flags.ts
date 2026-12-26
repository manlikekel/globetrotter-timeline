/** Flags as pictures: Windows shows emoji flags as plain letters, in the film too. */
const cache = new Map<string, HTMLImageElement>();

export const flagUrl = (code: string) => `/flags/${code.toLowerCase()}.svg`;

export const loadFlags = (codes: string[]) =>
  Promise.all(
    codes.map(async (code) => {
      if (cache.has(code)) return;
      const img = new Image();
      img.src = flagUrl(code);
      await img.decode().then(
        () => cache.set(code, img),
        () => {},
      );
    }),
  );
export const flagOf = (code: string | undefined) => (code ? cache.get(code) : undefined);
