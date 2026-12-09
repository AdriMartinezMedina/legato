/** Descripción legible y aproximada de un User-Agent ("Chrome en Windows", "App de Legato en Android"). */
export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return 'Dispositivo desconocido'
  const os = /iPhone|iPad|iPod/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : null
  // Capacitor añade "; wv)" en Android y no trae "Safari" en iOS
  const app = /; wv\)/.test(ua) || (/iPhone|iPad/.test(ua) && !/Safari/.test(ua))
  const browser = app
    ? 'App de Legato'
    : /Edg\//.test(ua)
      ? 'Edge'
      : /OPR\/|Opera/.test(ua)
        ? 'Opera'
        : /Firefox\/|FxiOS/.test(ua)
          ? 'Firefox'
          : /SamsungBrowser/.test(ua)
            ? 'Samsung Internet'
            : /Chrome\/|CriOS/.test(ua)
              ? 'Chrome'
              : /Safari\//.test(ua)
                ? 'Safari'
                : null
  if (browser && os) return `${browser} en ${os}`
  return browser ?? os ?? 'Dispositivo desconocido'
}
