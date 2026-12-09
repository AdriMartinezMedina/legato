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
      // En el servidor quedan `any` en el acceso a SQLite (filas sin esquema): solo aviso
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    // La app y los tipos compartidos ya están tipados contra shared/types/api.ts: sin `any`
    files: ['app/**', 'shared/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'error' },
  },
)
