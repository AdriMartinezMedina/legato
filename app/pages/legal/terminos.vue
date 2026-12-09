<template>
  <div class="stack">
    <h1>Términos de uso</h1>
    <p class="muted">Versión {{ info?.version }}</p>

    <h2>1. El servicio</h2>
    <p>
      Legato permite a bandas, coros, orquestas y sociedades musicales organizar sus ensayos y
      actuaciones, sus músicos, su repertorio, sus comunicados, sus pagos y sus socios. Lo presta el
      titular indicado en el <NuxtLink to="/legal/aviso-legal">aviso legal</NuxtLink>. Al
      registrarte aceptas estos términos y la
      <NuxtLink to="/legal/privacidad">política de privacidad</NuxtLink>.
    </p>

    <h2>2. Tu cuenta</h2>
    <ul>
      <li>Usa datos reales y un email al que tengas acceso. La cuenta es personal.</li>
      <li>
        Si tienes menos de {{ info?.consentAge }} años, necesitas la autorización de tu madre, padre
        o tutor; hasta entonces no podrás unirte a ninguna agrupación.
      </li>
      <li>
        Guarda tu contraseña. Si crees que alguien ha entrado en tu cuenta, cámbiala y cierra las
        demás sesiones en Mi cuenta.
      </li>
    </ul>

    <h2>3. Agrupaciones</h2>
    <ul>
      <li>
        Quien crea una agrupación es su propietario y responde de lo que la agrupación publica y de
        los datos de sus músicos y socios. Al crearla acepta el
        <NuxtLink to="/legal/dpa">contrato de encargo del tratamiento</NuxtLink>, en el que Legato
        actúa como encargado.
      </li>
      <li>
        Sube solo contenidos que tengas derecho a usar (por ejemplo, partituras con licencia para tu
        agrupación). Nos das permiso para alojarlos y mostrarlos a quien la agrupación decida, solo
        para prestar el servicio.
      </li>
      <li>
        No uses Legato para enviar spam, acosar, suplantar a nadie ni intentar acceder a datos de
        otros. Podemos suspender cuentas o agrupaciones que lo hagan.
      </li>
    </ul>

    <h2 v-if="info?.payments">4. Planes y pagos</h2>
    <p v-if="info?.payments">
      Las agrupaciones pequeñas usan Legato gratis; las demás pagan una suscripción según su número
      de miembros (ver <NuxtLink to="/pricing">precios</NuxtLink>). Se renueva automáticamente y
      puedes cancelarla en cualquier momento desde «Plan»; seguirá activa hasta el final del periodo
      pagado.
    </p>

    <h2>{{ info?.payments ? 5 : 4 }}. Disponibilidad y responsabilidad</h2>
    <p>
      Hacemos copias de seguridad y trabajamos para que el servicio esté disponible, pero puede
      haber interrupciones. Salvo dolo o culpa grave, nuestra responsabilidad se limita a lo que la
      agrupación haya pagado en los últimos doce meses. Nada de esto limita tus derechos como
      consumidor.
    </p>

    <h2>{{ info?.payments ? 6 : 5 }}. Baja</h2>
    <p>
      Puedes descargar tus datos y borrar tu cuenta cuando quieras desde Mi cuenta. Una agrupación
      puede exportar sus datos (músicos, pagos, socios) antes de dejar el servicio.
    </p>

    <h2>{{ info?.payments ? 7 : 6 }}. Cambios en estos términos</h2>
    <p>
      Si los cambiamos de forma relevante te avisaremos con antelación y subiremos su versión. Si no
      estás de acuerdo, puedes darte de baja.
    </p>

    <h2>{{ info?.payments ? 8 : 7 }}. Ley aplicable</h2>
    <p>
      Se rigen por la legislación española. Si eres consumidor, podrás reclamar en los juzgados de
      tu domicilio.
    </p>
  </div>
</template>

<script setup lang="ts">
useHead({ title: 'Términos de uso · Legato' })
const info = await useLegal()
</script>
