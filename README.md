# Monetts — versão 0.7

Aplicativo web responsivo para controle financeiro pessoal.

## Executar localmente

1. Instale Node.js 20 ou superior.
2. No terminal, entre na pasta `monetts`.
3. Execute `npm install`.
4. Execute `npm run dev`.
5. Abra o endereço local indicado pelo Vite.

## O que já funciona

- Dashboard com saldo, receitas, despesas e visão mensal.
- Cadastro de cartões com nome e limite.
- Registro de receitas e despesas.
- Seleção de cartão ao lançar uma despesa.
- Compras parceladas distribuídas em meses futuros.
- Registro de pagamentos integrais e parciais por fatura mensal.
- Histórico de movimentações e pagamentos.
- Calendário mensal interativo com indicadores de entradas, despesas e pagamentos de faturas.
- Seleção de um dia para consultar todos os lançamentos daquela data.
- Inclusão de receitas ou despesas diretamente pelo calendário, com a data selecionada preenchida automaticamente.
- Alternância entre tema claro e escuro.
- Exportação e restauração de backup JSON.
- Sincronização na nuvem para usuário único (Supabase + API na Vercel), com `localStorage` como cache e modo local quando a API não está disponível.

## Importante sobre esta versão

O Monetts é de usuário único: sem cadastro de outras pessoas. Os dados ficam num único documento no Supabase, acessado só pelas funções serverless da Vercel. Você entra com uma senha única; o agente (Muse) usa uma chave de API separada para lançar e ler os mesmos dados. Não armazene informações bancárias sensíveis (número de cartão, CVV, senhas de banco).

## Próximas etapas

- Implementar ciclo de fechamento/vencimento das faturas por cartão.
- Tratar saldo rotativo e transferências de forma contábil completa.
- Implementar investimentos, reservas, metas, contas fixas, dívidas e relatórios.
- Adicionar testes automatizados das regras financeiras.


Use a área Backup e dados para exportar ou restaurar um arquivo JSON.

## Publicar com nuvem + API do agente (usuário único)

Pré-requisitos: conta gratuita no [Supabase](https://supabase.com) e o projeto já publicado na Vercel.

1. **Supabase:** crie um projeto chamado `Monetts`. No **SQL Editor**, cole e rode o conteúdo de [`supabase/schema.sql`](supabase/schema.sql). Depois, em **Settings → API**, copie a **Project URL** e a chave **service_role** (secreta).
2. **Gere os segredos no seu computador** (nunca cole valores secretos em chat, issue ou commit):
   - Escolha uma senha forte para abrir o app e uma chave longa e aleatória para o agente.
   - Rode `node scripts/hash.mjs "sua-senha"` e `node scripts/hash.mjs "sua-chave-do-agente"`; guarde os dois hashes impressos.
   - Gere também um `SESSION_SECRET` aleatório longo (ex.: `openssl rand -hex 32`).
3. **Vercel:** em **Settings → Environment Variables** do projeto, cadastre (veja [`.env.example`](.env.example)):
   - `SUPABASE_URL` — Project URL do Supabase
   - `SUPABASE_SERVICE_ROLE_KEY` — chave service_role do Supabase
   - `MONETTS_PASSWORD_HASH` — hash da sua senha do app
   - `AGENT_API_KEY_HASH` — hash da chave do agente
   - `SESSION_SECRET` — segredo aleatório da sessão
4. **Publique** (push para o GitHub / redeploy na Vercel). Abra o site: ele pede a senha única. Na primeira entrada, se a nuvem estiver vazia e houver dados neste dispositivo, eles são migrados automaticamente.
5. **Conecte o agente:** no Muse, conecte a chave do agente (o valor original, não o hash) pelo fluxo seguro de credenciais, apontando para o domínio do site, com o header `X-API-Key`. A partir daí o Muse usa:
   - `GET /api/agent/summary?month=YYYY-MM`
   - `GET /api/agent/transactions?from=&to=&category=&type=`
   - `POST /api/agent/transactions` (aceita `Idempotency-Key`)
   - `PATCH` / `DELETE /api/agent/transactions?id=...`
   - `GET /api/agent/cards`

Para trocar a senha ou revogar o agente, gere um novo valor/hash e atualize a variável correspondente na Vercel — um não afeta o outro. Rodando só `npm run dev` (sem as funções `api/`), o app entra em modo local, como antes. Testes da lógica: `npm test`.
