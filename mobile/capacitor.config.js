// URL de la instancia de Legato que cargará la app. Para el emulador de Android usa http://10.0.2.2:3000.
const url = process.env.LEGATO_APP_URL || 'https://legato.example.com'

module.exports = {
  appId: 'app.legato.mobile',
  appName: 'Legato',
  webDir: 'www',
  server: {
    url,
    cleartext: url.startsWith('http://'),
    allowNavigation: [new URL(url).host],
  },
  ios: { contentInset: 'always', backgroundColor: '#6c5ce7' },
  android: { backgroundColor: '#6c5ce7', allowMixedContent: false },
  plugins: {
    SplashScreen: { launchShowDuration: 800, backgroundColor: '#6c5ce7', showSpinner: false },
    StatusBar: { style: 'LIGHT', backgroundColor: '#6c5ce7' },
  },
}
