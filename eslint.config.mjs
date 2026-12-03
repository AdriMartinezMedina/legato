// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  { ignores: ['mobile/**', 'data/**', 'public/sw.js'] },
  {
    rules: {
      'vue/multi-word-component-names': 'off',
      // El formato lo decide Prettier
      'vue/html-self-closing': 'off',
      // Borrar claves de objetos reactivos (posiciones, campos vacíos) es intencionado
      '@typescript-eslint/no-dynamic-delete': 'off',
      // Deuda técnica conocida: tipar las respuestas de la API (ver docs/ROADMAP.md)
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
)
