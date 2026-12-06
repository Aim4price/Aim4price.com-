// Capture the single-use browser prompt before hydration or client navigation.
export const WEB_APP_INSTALL_SCRIPT = `
window.addEventListener('beforeinstallprompt', function (event) {
  event.preventDefault();
  window.atAssetInstallPrompt = event;
});
window.addEventListener('appinstalled', function () {
  window.atAssetInstallPrompt = undefined;
  window.atAssetInstalled = true;
});
`;

declare global {
  interface Window {
    atAssetInstallPrompt?: Event & {
      prompt(): Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    atAssetInstalled?: boolean;
  }
}
