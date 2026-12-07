import { App as CapApp } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

let initialized = false;

export async function initCapacitorChrome(): Promise<void> {
  if (initialized || !Capacitor.isNativePlatform()) {
    return;
  }
  initialized = true;

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: '#0A1325' });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // StatusBar unavailable on current runtime
  }

  try {
    await SplashScreen.hide();
  } catch {
    // SplashScreen already hidden
  }
}

export function registerHardwareBackHandler(onBack: () => boolean): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let handle: PluginListenerHandle | null = null;
  let removed = false;

  CapApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onBack();
    if (handled) return;
    if (canGoBack) {
      window.history.back();
      return;
    }
    void CapApp.exitApp();
  }).then((listener) => {
    if (removed) {
      void listener.remove();
    } else {
      handle = listener;
    }
  });

  return () => {
    removed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}
