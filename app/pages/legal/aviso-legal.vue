<template>
  <div class="stack">
    <h1>Aviso legal</h1>
    <p class="muted">Versión {{ info?.version }}</p>

    <h2>1. Titular del servicio</h2>
    <p>
      En cumplimiento del artículo 10 de la Ley 34/2002, de servicios de la sociedad de la
      información y de comercio electrónico (LSSI), estos son los datos de quien presta el servicio
      Legato en este sitio web:
    </p>
    <LegalOperator :info="info" />

    <h2>2. Objeto</h2>
    <p>
      Legato es una aplicación para gestionar bandas, coros, orquestas y sociedades musicales:
      ensayos y actuaciones, asistencia, repertorio y partituras, comunicados, pagos, inventario y
      socios. El uso del servicio se rige por los
      <NuxtLink to="/legal/terminos">términos de uso</NuxtLink>, y el tratamiento de datos, por la
      <NuxtLink to="/legal/privacidad">política de privacidad</NuxtLink>.
    </p>

    <h2>3. Propiedad intelectual</h2>
    <p>
      El software de Legato se distribuye con licencia MIT. Los contenidos que suben las
      agrupaciones (partituras, documentos, textos) pertenecen a sus autores o a quien tenga sus
      derechos; Legato solo los aloja para prestar el servicio. Si crees que algún contenido
      infringe tus derechos, escríbenos a la dirección de contacto y lo retiraremos en cuanto lo
      comprobemos.
    </p>

    <h2>4. Responsabilidad</h2>
    <p>
      Trabajamos para que el servicio esté disponible y funcione correctamente, pero no podemos
      garantizar que no haya interrupciones o errores. No respondemos de los contenidos que publican
      las agrupaciones ni de los enlaces a sitios de terceros.
    </p>

    <h2>5. Legislación aplicable</h2>
    <p>
      Este aviso se rige por la legislación española. Si eres consumidor, podrás acudir a los
      juzgados de tu domicilio.
    </p>
  </div>
</template>

<script setup lang="ts">
useHead({ title: 'Aviso legal · Legato' })
const info = await useLegal()
</script>
