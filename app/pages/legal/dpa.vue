<template>
  <div class="stack">
    <h1>Contrato de encargo del tratamiento</h1>
    <p class="muted">
      Versión {{ info?.version }} · Artículo 28 del Reglamento General de Protección de Datos
    </p>
    <p>
      Este contrato se aplica a cada agrupación que usa Legato. Lo acepta quien crea la agrupación,
      en su nombre, y queda registrado con la fecha y la versión.
    </p>

    <h2>1. Partes</h2>
    <ul>
      <li>
        <strong>Responsable del tratamiento</strong>: la agrupación (banda, coro, orquesta o
        sociedad musical), que decide qué datos de sus músicos y socios guarda y para qué.
      </li>
      <li>
        <strong>Encargado del tratamiento</strong>: el titular de Legato, que trata esos datos solo
        para prestarle el servicio.
      </li>
    </ul>
    <LegalOperator :info="info" />

    <h2>2. Objeto, duración y finalidad</h2>
    <p>
      El encargado aloja y trata los datos que la agrupación introduce en Legato para organizar su
      actividad: convocatorias y asistencia, repertorio, comunicados, pagos, inventario, socios,
      cuotas y remesas SEPA. El encargo dura mientras la agrupación use el servicio.
    </p>

    <h2>3. Datos y personas afectadas</h2>
    <ul>
      <li>
        <strong>Personas</strong>: músicos, socios, miembros de la junta y, en su caso, menores y
        sus tutores.
      </li>
      <li>
        <strong>Datos</strong>: identificativos y de contacto (nombre, email, teléfono, NIF,
        dirección), instrumento y rol, asistencia y respuestas, pagos y cuotas, datos bancarios
        (IBAN y mandato SEPA) y los campos personalizados que la agrupación defina.
      </li>
      <li>
        La agrupación no debe guardar categorías especiales de datos (salud, por ejemplo) en los
        campos personalizados ni en los comentarios.
      </li>
    </ul>

    <h2>4. Obligaciones del encargado</h2>
    <ul>
      <li>
        Tratar los datos solo siguiendo las instrucciones de la agrupación, que son el uso que hace
        de Legato.
      </li>
      <li>Garantizar que quien acceda a ellos está obligado a guardar confidencialidad.</li>
      <li>
        Aplicar medidas de seguridad adecuadas (art. 32): cifrado en tránsito (HTTPS), IBAN y
        remesas cifrados en reposo (AES-256-GCM), contraseñas con hash, control de acceso por
        permisos, límites de intentos, registro de actividad de pagos, sociedad, permisos y
        borrados, y copias de seguridad.
      </li>
      <li>
        Recurrir solo a los subencargados listados abajo. Avisaremos de cualquier cambio con
        antelación para que la agrupación pueda oponerse; si lo hace, podrá dejar el servicio.
      </li>
      <li>
        Ayudar a la agrupación a atender los derechos de las personas: Legato permite exportar y
        corregir los datos de músicos y socios, y cada persona puede descargar y borrar su cuenta.
      </li>
      <li>
        Notificar a la agrupación cualquier brecha de seguridad que afecte a sus datos sin dilación
        indebida y, en todo caso, en un plazo máximo de 48 horas desde que la conozca, con la
        información disponible para que pueda notificarla a la autoridad si procede.
      </li>
      <li>
        Al terminar el servicio, permitir que la agrupación exporte sus datos y suprimirlos después,
        salvo lo que una ley obligue a conservar.
      </li>
      <li>
        Poner a disposición de la agrupación la información necesaria para demostrar el cumplimiento
        de este contrato y permitir auditorías razonables.
      </li>
    </ul>

    <h2>5. Obligaciones de la agrupación</h2>
    <ul>
      <li>Tener una base legal para tratar los datos y informar a sus músicos y socios.</li>
      <li>
        Recabar la autorización de los tutores de los menores de {{ info?.consentAge }} años cuando
        sea necesaria, y conservar los mandatos SEPA firmados.
      </li>
      <li>
        Dar permisos de administración solo a quien los necesite y retirarlos cuando deje su cargo.
      </li>
    </ul>

    <h2>6. Subencargados</h2>
    <LegalSubprocessors :info="info" />
  </div>
</template>

<script setup lang="ts">
useHead({ title: 'Encargo del tratamiento · Legato' })
const info = await useLegal()
</script>
