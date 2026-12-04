# Apps nativas de Legato (Android e iOS)

Proyectos [Capacitor](https://capacitorjs.com) que cargan la webapp desplegada dentro de un WebView nativo, con icono, splash, barra de estado y pantalla de reintento sin conexión (`www/index.html`). La app usa la misma sesión por cookie y el mismo service worker que la web, así que todo cambio de la web llega sin republicar.

> Estado: los proyectos `android/` e `ios/` están generados y sincronizados, pero **no se han compilado** en este entorno (no había JDK ni macOS). Hay que compilarlos y probarlos en dispositivo antes de publicar.

## Requisitos

- Node ≥ 22, y tu instancia de Legato **con HTTPS** accesible desde el móvil.
- Android: Android Studio (incluye JDK 21) y Android SDK.
- iOS: macOS con Xcode y CocoaPods/SPM, y cuenta de Apple Developer para publicar.

## Uso

```bash
cd mobile
npm install
export LEGATO_APP_URL=https://tu-dominio     # PowerShell: $env:LEGATO_APP_URL='https://tu-dominio'
npm run assets      # (re)genera iconos y splash desde assets/
npm run sync        # copia la configuración a android/ e ios/
npm run open:android   # abre Android Studio -> Run
npm run open:ios       # abre Xcode (solo macOS) -> Run
```

Para probar contra tu máquina en el emulador de Android: `LEGATO_APP_URL=http://10.0.2.2:3000` (activa `cleartext` automáticamente; no lo uses en producción).

## Personalizar

- Identificador: `app.legato.mobile` en `capacitor.config.js` (cámbialo **antes** de publicar y vuelve a ejecutar `npx cap sync`; también en `android/app/build.gradle` e iOS si ya los generaste).
- Iconos: sustituye los PNG de `assets/` (icono 1024×1024, splash 2732×2732) ejecuta `npx capacitor-assets generate --iconBackgroundColor '#5b3fd1' --splashBackgroundColor '#5b3fd1'` (`npm run assets` regenera antes los PNG provisionales y los sobrescribiría).
- Firma y publicación: genera el _keystore_ (Android) o el perfil de aprovisionamiento (iOS) según la documentación de cada tienda.

## Pendiente / límites

- Push nativo: el proyecto incluye `@capacitor-firebase/messaging` y el servidor envía por FCM (`LEGATO_FCM_SERVICE_ACCOUNT`). Falta tu configuración de Firebase: crea el proyecto, descarga `google-services.json` a `android/app/` y `GoogleService-Info.plist` a `ios/App/App/`, activa Push Notifications y Background Modes (Remote notifications) en Xcode y sube la clave APNs a Firebase. Pendiente de verificar en dispositivo real que el plugin queda expuesto en la app con `server.url` remoto.
- El check-in por geolocalización usa la API del WebView; en iOS/Android pedirá el permiso de ubicación. Si se quiere mejor control, añadir `@capacitor/geolocation` y los textos de permisos en `Info.plist`.
- Las tiendas pueden rechazar apps que sean solo un WebView sin valor nativo; conviene añadir funciones nativas (push, cámara para QR) antes de enviarlas a revisión.
