<template>
  <div class="stack">
    <h1>Política de privacidad</h1>
    <p class="muted">Versión {{ info?.version }}</p>

    <h2>1. Quién trata tus datos</h2>
    <p>En Legato hay dos papeles distintos, según el dato:</p>
    <ul>
      <li>
        <strong>Tu cuenta</strong> (nombre, email, contraseña, preferencias y seguridad): el
        responsable es el titular del servicio.
      </li>
      <li>
        <strong>Lo que tu agrupación gestiona sobre ti</strong> (asistencia, pagos, ficha de socio,
        cuotas, mandato SEPA): el responsable es <strong>la agrupación</strong>, y el titular de
        Legato actúa como encargado del tratamiento según el
        <NuxtLink to="/legal/dpa">contrato de encargo</NuxtLink>. Para ejercer tus derechos sobre
        esos datos dirígete a tu agrupación; te ayudaremos si nos escribes.
      </li>
    </ul>
    <LegalOperator :info="info" />

    <h2>2. Qué datos tratamos</h2>
    <ul>
      <li><strong>Cuenta</strong>: nombre, email y contraseña (guardamos solo su hash).</li>
      <li>
        <strong>Seguridad</strong>: sesiones abiertas con el navegador y sistema, la IP y el
        navegador con que aceptaste los textos legales, y un registro de los cambios que haces en
        pagos, sociedad y permisos de tus agrupaciones.
      </li>
      <li>
        <strong>Tus agrupaciones</strong>: instrumento, rol, asistencia y respuestas a
        convocatorias, votos en encuestas, pagos, material prestado, avisos recibidos.
      </li>
      <li>
        <strong>Sociedad</strong> (si eres socio): nombre, email, teléfono, NIF, dirección, cuota,
        cobros y, si domicilias, el IBAN y el mandato SEPA. El IBAN se guarda cifrado.
      </li>
      <li>
        <strong>Menores de {{ info?.consentAge }} años</strong>: además, nombre y email de su madre,
        padre o tutor, y la fecha de su autorización.
      </li>
    </ul>

    <h2>3. Para qué y con qué base legal</h2>
    <ul>
      <li>
        Prestarte el servicio: tu cuenta, tus agrupaciones y sus avisos (ejecución del contrato,
        art. 6.1.b RGPD).
      </li>
      <li>
        Proteger las cuentas y poder demostrar quién hizo cada cambio (interés legítimo, art.
        6.1.f).
      </li>
      <li>
        Cuentas de menores de {{ info?.consentAge }} años: autorización de su madre, padre o tutor
        (art. 6.1.a RGPD y art. 7 de la LOPDGDD).
      </li>
      <li v-if="info?.payments">
        Facturar las suscripciones de las agrupaciones (obligación legal, art. 6.1.c).
      </li>
    </ul>
    <p>No usamos tus datos para publicidad ni los vendemos. No tomamos decisiones automatizadas.</p>

    <h2>4. Cuánto tiempo los guardamos</h2>
    <ul>
      <li>Tu cuenta: hasta que la borres.</li>
      <li>Sesiones: {{ info?.retention.sessionDays }} días desde que entras.</li>
      <li>Avisos de la app: {{ info?.retention.notificationsDays }} días.</li>
      <li>
        Registro de envíos de email: {{ info?.retention.emailLogDays }} días; de notificaciones
        push: {{ info?.retention.pushLogDays }} días.
      </li>
      <li>Registro de actividad de las agrupaciones: {{ info?.retention.auditDays }} días.</li>
      <li>
        Al borrar tu cuenta, el historial de tus agrupaciones (asistencia, pagos) se conserva sin
        datos que te identifiquen. Las fichas de socio las conserva la sociedad según sus
        obligaciones contables.
      </li>
    </ul>

    <h2>5. Con quién los compartimos</h2>
    <p>
      Con los miembros de tus agrupaciones, según los permisos que la agrupación configure, y con
      los proveedores que nos ayudan a prestar el servicio, que solo los tratan siguiendo nuestras
      instrucciones:
    </p>
    <LegalSubprocessors :info="info" />
    <p>
      Las notificaciones push del navegador pasan por el servicio de tu navegador (Google, Mozilla o
      Apple) cifradas de extremo a extremo: no pueden leer su contenido. Solo cederemos datos a
      autoridades cuando una ley lo exija.
    </p>

    <h2>6. Tus derechos</h2>
    <p>
      Puedes acceder a tus datos, rectificarlos, suprimirlos, oponerte a su tratamiento, limitarlo y
      llevártelos a otro servicio:
    </p>
    <ul>
      <li>
        <strong>Descargar todos tus datos</strong> y <strong>borrar tu cuenta</strong>, en
        <NuxtLink to="/account">Mi cuenta → Tus datos</NuxtLink>.
      </li>
      <li>Cambiar tu nombre, email o contraseña, y qué avisos recibes, en Mi cuenta.</li>
      <li>
        Para todo lo demás, escribe a
        <a v-if="info?.operator.email" :href="`mailto:${info.operator.email}`">{{
          info.operator.email
        }}</a><span v-else>la dirección de contacto del titular</span>. Respondemos en un mes como
        máximo.
      </li>
    </ul>
    <p>
      Si no estás de acuerdo con nuestra respuesta, puedes reclamar ante la Agencia Española de
      Protección de Datos (<a href="https://www.aepd.es" rel="noopener" target="_blank"
        >www.aepd.es</a
      >).
    </p>

    <h2>7. Seguridad</h2>
    <p>
      Conexiones cifradas (HTTPS), contraseñas guardadas con un hash lento, IBAN y remesas cifrados
      con AES-256-GCM, política de seguridad de contenidos estricta, límites de intentos de acceso y
      un registro de los cambios sensibles en cada agrupación.
    </p>

    <h2>8. Cambios</h2>
    <p>
      Si cambiamos esta política de forma relevante te avisaremos y subiremos su versión; cada
      aceptación queda registrada con la versión vigente.
    </p>
  </div>
</template>

<script setup lang="ts">
useHead({ title: 'Privacidad · Legato' })
const info = await useLegal()
</script>
