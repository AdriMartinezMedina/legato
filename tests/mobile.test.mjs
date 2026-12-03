import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const load = (url) => {
  process.env.LEGATO_APP_URL = url
  delete require.cache[require.resolve('../mobile/capacitor.config.js')]
  return require('../mobile/capacitor.config.js')
}

test('app nativa: configuración Capacitor coherente con Android e iOS', () => {
  const cfg = load('https://legato.example.com')
  assert.equal(cfg.server.url, 'https://legato.example.com')
  assert.equal(cfg.server.cleartext, false)
  assert.deepEqual(cfg.server.allowNavigation, ['legato.example.com'])
  assert.ok(existsSync(`mobile/${cfg.webDir}/index.html`), 'pantalla de reintento offline')

  assert.match(
    readFileSync('mobile/android/app/build.gradle', 'utf8'),
    new RegExp(`applicationId "${cfg.appId}"`),
  )
  assert.match(
    readFileSync('mobile/ios/App/App.xcodeproj/project.pbxproj', 'utf8'),
    new RegExp(`PRODUCT_BUNDLE_IDENTIFIER = ${cfg.appId.replace(/\./g, '\\.')}`),
  )
})

test('app nativa: HTTP solo se permite en desarrollo (emulador)', () => {
  assert.equal(load('http://10.0.2.2:3000').server.cleartext, true)
  load('https://legato.example.com')
})

test('app nativa: iconos y splash generados en ambas plataformas', () => {
  for (const f of [
    'mobile/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
    'mobile/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    'mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
    'mobile/ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png',
  ])
    assert.ok(existsSync(f), f)
})

test('web: viewport-fit=cover y safe-area para el notch de iOS', () => {
  assert.match(readFileSync('nuxt.config.ts', 'utf8'), /viewport-fit=cover/)
  assert.match(readFileSync('app/assets/css/main.css', 'utf8'), /env\(safe-area-inset-top\)/)
})
