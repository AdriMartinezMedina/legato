<template>
  <div class="stack">
    <h1>Cookies y almacenamiento local</h1>
    <p class="muted">Versión {{ info?.version }}</p>
    <p>
      Legato <strong>no usa cookies de analítica, publicidad ni de terceros</strong>. Solo guarda lo
      imprescindible para que funcione, por lo que no necesita tu consentimiento (artículo 22.2 de
      la LSSI) y no verás un banner de cookies.
    </p>

    <h2>Cookie</h2>
    <div class="table-wrap">
      <table class="rtable">
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Para qué</th>
            <th>Duración</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="primary-cell"><code>legato_session</code></td>
            <td data-label="Para qué">
              Mantener tu sesión abierta. No es accesible desde JavaScript.
            </td>
            <td data-label="Duración">{{ info?.retention.sessionDays }} días o hasta que salgas</td>
          </tr>
        </tbody>
      </table>
    </div>

    <h2>Almacenamiento en tu dispositivo</h2>
    <div class="table-wrap">
      <table class="rtable">
        <thead>
          <tr>
            <th>Dato</th>
            <th>Para qué</th>
            <th>Duración</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="primary-cell">
              <code>legato.pushEnabled</code>, <code>legato.pushToken</code>
            </td>
            <td data-label="Para qué">
              Recordar si activaste las notificaciones en este dispositivo
            </td>
            <td data-label="Duración">Hasta que las desactives o salgas</td>
          </tr>
          <tr>
            <td class="primary-cell"><code>legato-guide-…</code></td>
            <td data-label="Para qué">Recordar que cerraste la guía de primeros pasos</td>
            <td data-label="Duración">Hasta que borres los datos del navegador</td>
          </tr>
          <tr>
            <td class="primary-cell">Caché sin conexión</td>
            <td data-label="Para qué">
              Ver el calendario, el repertorio y las partituras ya abiertas sin conexión
            </td>
            <td data-label="Duración">Se vacía al salir de la cuenta</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>Puedes borrar todo esto desde los ajustes de tu navegador; tendrás que volver a entrar.</p>
  </div>
</template>

<script setup lang="ts">
useHead({ title: 'Cookies · Legato' })
const info = await useLegal()
</script>
