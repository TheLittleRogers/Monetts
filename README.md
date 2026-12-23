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
- Persistência local no navegador (`localStorage`).

## Importante sobre esta versão

Esta é uma primeira versão funcional de interface e regras, ainda sem Supabase, autenticação ou sincronização entre dispositivos. Os dados ficam no navegador/dispositivo em que foram cadastrados. Não use como único registro financeiro nem armazene informações bancárias sensíveis. Antes de uso cotidiano e sincronização entre celular e computador, a próxima etapa é integrar um banco de dados privado com autenticação e políticas de acesso.

## Próximas etapas

- Integrar Supabase com autenticação e Row Level Security.
- Implementar ciclo de fechamento/vencimento das faturas por cartão.
- Tratar saldo rotativo e transferências de forma contábil completa.
- Implementar investimentos, reservas, metas, contas fixas, dívidas e relatórios.
- Adicionar testes automatizados das regras financeiras.


Esta versão não inclui assistente de IA nem integração com APIs externas. Os dados são armazenados localmente no navegador deste dispositivo. Use a área Backup e dados para exportar ou restaurar um arquivo JSON.
