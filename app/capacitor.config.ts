import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'de.planumplants.app',
  appName: 'PlanumPlants',
  // Vite baut mit `--mode capacitor` (base '/') nach dist -> lokal gebündelt.
  webDir: 'dist',
  backgroundColor: '#F6F1E6',
  ios: { contentInset: 'never', backgroundColor: '#F6F1E6' },
  // Universal Links / NFC-Taps auf planumplants.de faengt die App ueber
  // Associated Domains (native/entitlements/) + AASA (native/aasa/) ab.
  // ios.scheme wird dafuer NICHT gebraucht: es ist das interne Schema, mit dem
  // die WebView die gebuendelten Dateien ausliefert, und muss ein gueltiges
  // URL-Schema sein (keine Leerzeichen). Default 'capacitor' beibehalten.
  plugins: {
    // Tastatur: Die WebView schrumpft mit (resize native). Ohne das blieb die Seite nach dem
    // Schließen der Tastatur verschoben, und feste Elemente wie die Navigationsleiste
    // reagierten nicht mehr auf Tippen (Befund 19.12.2026).
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
