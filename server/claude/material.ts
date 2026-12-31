/** Marks text from a page as material, so that it can't close the mark and pass for what the person said. */
export const pageContent = (s: string) =>
  `<page-content>${s.replace(/<\/page-content/gi, '<\\/page-content')}</page-content>`;
