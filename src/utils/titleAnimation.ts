const originalDocumentTitle = import.meta.env.VITE_APP_TITLE || 'zug';
const TITLE_SWAP_MS = 1250;
let swapInterval: ReturnType<typeof setInterval> | undefined;

/** alternate the tab's title with `newTitle` until stopped */
export const startTitleNotification = (newTitle: string) => {
  // only one runs at a time, so a single stop always ends it
  stopTitleNotification();
  let showingNew = false;
  swapInterval = setInterval(() => {
    showingNew = !showingNew;
    document.title = showingNew ? newTitle : originalDocumentTitle;
  }, TITLE_SWAP_MS);
};

export const stopTitleNotification = () => {
  clearInterval(swapInterval);
  document.title = originalDocumentTitle;
};
