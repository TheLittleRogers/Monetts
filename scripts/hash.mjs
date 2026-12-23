#!/usr/bin/env node
// Gera o hash sha256 (hex) da senha do app ou da chave do agente,
// para cadastrar em MONETTS_PASSWORD_HASH / AGENT_API_KEY_HASH na Vercel.
//
// Uso: node scripts/hash.mjs "minha-senha-ou-chave"
// Imprime SOMENTE o hash. Rode no seu computador; não compartilhe o valor
// original nem cole segredos em chat/git.
import { createHash } from 'node:crypto';

const value = process.argv[2];
if (!value) {
  console.error('Uso: node scripts/hash.mjs "valor"');
  process.exit(1);
}
console.log(createHash('sha256').update(value, 'utf8').digest('hex'));
