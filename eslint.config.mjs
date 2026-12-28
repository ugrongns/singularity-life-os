import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { FlatCompat } from '@eslint/eslintrc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: [
      '.next/**',
      'out/**',
      'build/**',
      'node_modules/**',
      'backups/**',
      'Yedek/**',
      'scratch/**',
      'public/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // Mevcut kod tabanında yaygın legacy any kullanımları kademeli tip sıkılaştırma ile azaltılmaktadır (src/lib sıkılaştırıldı).
      '@typescript-eslint/no-explicit-any': 'off',
      // Rest destructuring ile hassas/geçici alan çıkarma desenlerine izin ver (örn. sanitizeUser).
      '@typescript-eslint/no-unused-vars': ['warn', { ignoreRestSiblings: true }],
      // Türkçe UI metinlerindeki kesme/tırnak işaretlerinde gereksiz uyarı üretmesini önler.
      'react/no-unescaped-entities': 'off',
    },
  },
  {
    files: ['src/lib/**/*.ts', 'src/lib/**/*.tsx', 'src/app/api/**/*.ts', 'src/app/api/**/*.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
];

export default eslintConfig;
