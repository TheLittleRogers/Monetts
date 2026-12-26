import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createSessionToken,
  sha256Hex,
  verifySecret,
  verifySessionToken,
} from '../api/_lib/auth.js';
import {
  applyCreateCard,
  applySetBalance,
  applyPatchCard,
  applyDeleteCard,
  applyCreatePayment,
  applyCreateTransaction,
  applyCreateRecurringBill,
  applyPayRecurringBill,
  listCommitments,
  accountBalanceOf,
  applyCreateAccount,
  applyDeleteAccount,
  applyCreateGoal,
  applyCreateInvestment,
  applyInvestmentOperation,
  applyPatchInvestment,
  buildWealth,
  applyDeleteGoal,
  applyGoalMovement,
  buildReport,
  listGoals,
  listDebts,
  listUpcomingBills,
  applyDeleteTransaction,
  applyPatchTransaction,
  emptyDoc,
  listTransactions,
  summarize,
  publicDoc,
  validateDoc,
  validateTransactionInput,
  invoiceOf,
} from '../api/_lib/data.js';

const sampleDoc = () => ({
  balance: 0,
  theme: 'dark',
  cards: [{ id: 'card1', name: 'Nubank', limit: 1000 }],
  transactions: [
    { id: 't1', description: 'Salário', amount: 5000, type: 'income', category: 'Salário', date: '2026-12-05', paymentMethod: 'account' },
    { id: 't2', description: 'Mercado', amount: 300, type: 'expense', category: 'Alimentação', date: '2026-12-10', paymentMethod: 'account' },
    { id: 't3', description: 'TV (1/3)', amount: 100, type: 'expense', category: 'Compras', date: '2026-12-15', paymentMethod: 'card', cardId: 'card1', installment: 1, installments: 3 },
    { id: 't4', description: 'TV (2/3)', amount: 100, type: 'expense', category: 'Compras', date: '2027-01-15', paymentMethod: 'card', cardId: 'card1', installment: 2, installments: 3 },
    { id: 't5', description: 'Aluguel futuro', amount: 1500, type: 'expense', category: 'Moradia', date: '2027-01-10', paymentMethod: 'account' },
  ],
  payments: [{ id: 'p1', cardId: 'card1', invoiceMonth: '2026-12', amount: 40, date: '2026-12-20' }],
});

test('verifySecret aceita o valor certo e rejeita o errado', () => {
  const hash = sha256Hex('senha-de-teste');
  assert.equal(verifySecret('senha-de-teste', hash), true);
  assert.equal(verifySecret('outra-senha', hash), false);
  assert.equal(verifySecret('', hash), false);
  assert.equal(verifySecret('senha-de-teste', ''), false);
  assert.equal(verifySecret('senha-de-teste', 'hash-invalido'), false);
});

test('sessão válida, expirada e adulterada', () => {
  const secret = 'segredo-de-teste';
  const now = 1_700_000_000;
  const token = createSessionToken(secret, now, 3600);
  assert.equal(verifySessionToken(token, secret, now + 10), true);
  assert.equal(verifySessionToken(token, secret, now + 3601), false); // expirada
  assert.equal(verifySessionToken(token, 'outro-segredo', now + 10), false);
  assert.equal(verifySessionToken(`${token}x`, secret, now + 10), false);
  assert.equal(verifySessionToken('lixo', secret, now), false);
  assert.equal(verifySessionToken('', secret, now), false);
});

test('summary espelha as fórmulas do dashboard', () => {
  const s = summarize(sampleDoc(), '2026-12', '2026-12-23');
  assert.equal(s.income, 5000);
  assert.equal(s.expenses, 400); // 300 conta + 100 cartão (parcela de dez)
  assert.equal(s.result, 4600);
  assert.equal(s.accountBalance, 5000 - 300 - 40); // receita - despesa conta - pagamento fatura
  assert.equal(s.projectedBalance, 4660 - 1500); // menos despesa futura da conta
  assert.equal(s.totalDebt, 200 - 40); // parcelas lançadas - pagamentos
  assert.deepEqual(s.cards, [{ id: 'card1', name: 'Nubank', limit: 1000, open: 160, available: 840 }]);
});

test('parcelas: 300 em 3x no cartão, meses futuros e soma exata', () => {
  let n = 0;
  const { doc, created, duplicate } = applyCreateTransaction(
    sampleDoc(),
    { description: 'Geladeira', amount: 300, type: 'expense', category: 'Compras', date: '2026-12-31', paymentMethod: 'card', cardId: 'card1', installments: 3 },
    { idGen: () => `id-${++n}` },
  );
  assert.equal(duplicate, false);
  assert.equal(created.length, 3);
  assert.deepEqual(created.map((t) => t.amount), [100, 100, 100]);
  assert.deepEqual(created.map((t) => t.date), ['2026-12-31', '2027-01-31', '2027-02-28']);
  assert.deepEqual(created.map((t) => t.description), ['Geladeira (1/3)', 'Geladeira (2/3)', 'Geladeira (3/3)']);
  assert.equal(doc.transactions.length, sampleDoc().transactions.length + 3);
});

test('parcelas com resto em centavos somam o total', () => {
  const { created } = applyCreateTransaction(sampleDoc(), {
    description: 'Item', amount: 100, type: 'expense', category: 'Compras',
    date: '2026-12-01', paymentMethod: 'card', cardId: 'card1', installments: 3,
  });
  assert.deepEqual(created.map((t) => t.amount), [33.34, 33.33, 33.33]);
  assert.equal(Math.round(created.reduce((s, t) => s + t.amount, 0) * 100), 10000);
});

test('idempotência: mesma chave não duplica o lançamento', () => {
  const input = { description: 'Mercado', amount: 80, type: 'expense', category: 'Alimentação', date: '2026-12-23', paymentMethod: 'account' };
  const first = applyCreateTransaction(emptyDoc(), input, { idempotencyKey: 'chave-1' });
  assert.equal(first.duplicate, false);
  const second = applyCreateTransaction(first.doc, input, { idempotencyKey: 'chave-1' });
  assert.equal(second.duplicate, true);
  assert.equal(second.doc.transactions.length, 1);
  assert.equal(second.created[0].id, first.created[0].id);
  // _agentKeys é interno: não aparece na versão pública
  assert.equal('_agentKeys' in publicDoc(second.doc), false);
});

test('validação de payload rejeita entradas inválidas', () => {
  const cards = sampleDoc().cards;
  assert.ok(validateTransactionInput({ description: '', amount: 10, type: 'expense' }, cards).error);
  assert.ok(validateTransactionInput({ description: 'X', amount: 0, type: 'expense' }, cards).error);
  assert.ok(validateTransactionInput({ description: 'X', amount: -5, type: 'expense' }, cards).error);
  assert.ok(validateTransactionInput({ description: 'X', amount: 10, type: 'outro' }, cards).error);
  assert.ok(validateTransactionInput({ description: 'X', amount: 10, type: 'expense', date: '23/12/2026' }, cards).error);
  assert.ok(validateTransactionInput({ description: 'X', amount: 10, type: 'expense', date: '2026-02-30' }, cards).error);
  assert.ok(validateTransactionInput({ description: 'X', amount: 10, type: 'expense', paymentMethod: 'card', cardId: 'nao-existe' }, cards).error);
  assert.ok(validateTransactionInput({ description: 'X', amount: 10, type: 'expense', paymentMethod: 'card', cardId: 'card1', installments: 25 }, cards).error);
  // receita em cartão de crédito é rejeitada (só recarga de benefício)
  const income = validateTransactionInput({ description: 'Salário', amount: 100, type: 'income', paymentMethod: 'card', cardId: 'card1' }, cards);
  assert.ok(income.error);
});

test('validateDoc exige as três listas', () => {
  assert.equal(validateDoc(emptyDoc()), null);
  assert.ok(validateDoc(null));
  assert.ok(validateDoc({ cards: [], transactions: [] }));
  assert.ok(validateDoc({ cards: {}, transactions: [], payments: [] }));
});

test('patch e delete de movimentação', () => {
  const doc = sampleDoc();
  const patched = applyPatchTransaction(doc, 't2', { amount: 350.5, category: 'Mercado' });
  assert.equal(patched.updated.amount, 350.5);
  assert.equal(patched.updated.category, 'Mercado');
  assert.equal(patched.doc.transactions.find((t) => t.id === 't2').amount, 350.5);

  assert.equal(applyPatchTransaction(doc, 'nao-existe', { amount: 1 }).status, 404);
  assert.ok(applyPatchTransaction(doc, 't2', { amount: -1 }).error);

  const deleted = applyDeleteTransaction(doc, 't2');
  assert.equal(deleted.removed.id, 't2');
  assert.equal(deleted.doc.transactions.length, doc.transactions.length - 1);
  assert.equal(applyDeleteTransaction(doc, 'nao-existe').status, 404);
});

test('listTransactions filtra e ordena desc', () => {
  const doc = sampleDoc();
  assert.deepEqual(listTransactions(doc, {}).map((t) => t.id), ['t4', 't5', 't3', 't2', 't1']);
  assert.deepEqual(listTransactions(doc, { type: 'income' }).map((t) => t.id), ['t1']);
  assert.deepEqual(listTransactions(doc, { from: '2026-12-01', to: '2026-12-31' }).map((t) => t.id), ['t3', 't2', 't1']);
  assert.deepEqual(listTransactions(doc, { category: 'Compras' }).map((t) => t.id), ['t4', 't3']);
});

test('applyCreateCard cria cartão e não duplica pelo nome', () => {
  const doc = emptyDoc();
  const created = applyCreateCard(doc, { name: 'V.A', limit: 380 }, { idGen: () => 'c1' });
  assert.deepEqual(created.card, { id: 'c1', name: 'V.A', limit: 380 });
  assert.equal(created.duplicate, false);
  const again = applyCreateCard(created.doc, { name: 'v.a', limit: 500 });
  assert.equal(again.duplicate, true);
  assert.equal(again.doc.cards.length, 1);
  assert.ok(applyCreateCard(doc, { name: '', limit: 10 }).error);
  assert.ok(applyCreateCard(doc, { name: 'X', limit: 0 }).error);
});

test('cartão: editar, excluir mantendo histórico, pagamento de fatura e saldo', () => {
  let doc = emptyDoc();
  doc = applyCreateCard(doc, { name: 'V.A', limit: 380 }, { idGen: () => 'c1' }).doc;
  doc = applyCreateTransaction(doc, {
    description: 'Mercado', amount: 100, type: 'expense', category: 'Alimentação',
    date: '2026-12-10', paymentMethod: 'card', cardId: 'c1',
  }, { idGen: () => 't1' }).doc;

  const patched = applyPatchCard(doc, 'c1', { limit: 500 });
  assert.equal(patched.card.limit, 500);
  assert.equal(applyPatchCard(doc, 'nada', { limit: 1 }).status, 404);
  doc = patched.doc;

  assert.ok(applyCreatePayment(doc, { cardId: 'c1', amount: 150, date: '2026-12-20' }).error);
  const pay = applyCreatePayment(doc, { cardId: 'c1', amount: 40, date: '2026-12-20' }, { idGen: () => 'p1' });
  assert.equal(pay.payment.invoiceMonth, '2026-12');
  assert.equal(pay.dueAfter, 60);
  doc = pay.doc;

  const bal = applySetBalance(doc, { balance: 1234.567 });
  assert.equal(bal.balance, 1234.57);
  assert.ok(applySetBalance(doc, { balance: 'abc' }).error);

  const removed = applyDeleteCard(doc, 'c1');
  assert.equal(removed.doc.cards.length, 0);
  assert.equal(removed.doc.transactions.length, 1);
  assert.equal(removed.doc.payments.length, 1);
});

test('summarize inclui o saldo inicial no saldo em conta', () => {
  const doc = { ...emptyDoc(), balance: 110 };
  const summary = summarize(doc, '2026-12', '2026-12-23');
  assert.equal(summary.accountBalance, 110);
  assert.equal(summary.projectedBalance, 110);
});

test('cartão guarda dia de fechamento e vencimento', () => {
  let doc = emptyDoc();
  doc = applyCreateCard(doc, { name: 'Nubank', limit: 800, closingDay: 21, dueDay: 28 }, { idGen: () => 'c9' }).doc;
  assert.equal(doc.cards[0].closingDay, 21);
  assert.equal(doc.cards[0].dueDay, 28);
  const patched = applyPatchCard(doc, 'c9', { closingDay: 4, dueDay: 11 });
  assert.equal(patched.card.closingDay, 4);
  assert.ok(applyPatchCard(doc, 'c9', { closingDay: 32 }).error);
  assert.ok(applyCreateCard(doc, { name: 'X', limit: 10, dueDay: 0 }).error);
});

test('cartão benefício: saldo acumula, recarga não vira receita da conta nem dívida', () => {
  let doc = { ...emptyDoc(), balance: 110 };
  doc = applyCreateCard(doc, {
    name: 'V.A', limit: 380, type: 'benefit', rechargeAmount: 380, rechargeDay: 1, balance: 380,
  }, { idGen: () => 'va' }).doc;
  doc = applyCreateTransaction(doc, {
    description: 'Mercado', amount: 100, type: 'expense', category: 'Alimentação',
    date: '2026-12-10', paymentMethod: 'card', cardId: 'va', installments: 3,
  }, { idGen: () => 't9' }).doc;
  assert.equal(doc.transactions.length, 1); // benefício não parcela
  doc = applyCreateTransaction(doc, {
    description: 'Recarga V.A', amount: 380, type: 'income', category: 'Benefício',
    date: '2027-01-01', paymentMethod: 'card', cardId: 'va',
  }, { idGen: () => 't10' }).doc;
  const summary = summarize(doc, '2026-12', '2026-12-23');
  assert.equal(summary.accountBalance, 110);
  assert.equal(summary.income, 0);
  assert.equal(summary.expenses, 100);
  assert.equal(summary.totalDebt, 0);
  const va = summary.cards.find((c) => c.id === 'va');
  assert.equal(va.balance, 660); // 380 - 100 + 380 de recarga, acumulando
});

test('contas fixas: próximo vencimento, pagar sem duplicar e projetado', () => {
  let doc = { ...emptyDoc(), balance: 2000 };
  doc = applyCreateRecurringBill(doc, {
    description: 'Aluguel', amount: 1200, category: 'Moradia', dueDay: 10, paymentMethod: 'account',
  }, { idGen: () => 'rent' }).doc;
  doc = applyCreateRecurringBill(doc, {
    description: 'Internet', amount: 100, category: 'Moradia', dueDay: 31, paymentMethod: 'account',
  }, { idGen: () => 'net' }).doc;
  assert.equal(applyCreateRecurringBill(doc, { description: 'Aluguel', amount: 1, dueDay: 10 }).duplicate, true);
  let upcoming = listUpcomingBills(doc, '2026-12-23');
  assert.deepEqual(upcoming.map((b) => [b.description, b.dueDate, b.overdue]), [
    ['Aluguel', '2026-12-10', true],
    ['Internet', '2026-12-31', false],
  ]);
  const summary = summarize(doc, '2026-12', '2026-12-23');
  assert.equal(summary.projectedBalance, 700); // 2000 - 1200 - 100
  const paid = applyPayRecurringBill(doc, { id: 'rent' }, { idGen: () => 'p1', today: '2026-12-23' });
  assert.equal(paid.transaction.recurringMonth, '2026-12');
  doc = paid.doc;
  assert.equal(applyPayRecurringBill(doc, { id: 'rent', month: '2026-12' }).duplicate, true);
  upcoming = listUpcomingBills(doc, '2026-12-23');
  assert.equal(upcoming.find((b) => b.id === 'rent').dueDate, '2027-01-10');
  assert.equal(summarize(doc, '2026-12', '2026-12-23').accountBalance, 800);
});

test('conta fixa com último mês some dos vencimentos depois dele', () => {
  let doc = emptyDoc();
  doc = applyCreateRecurringBill(doc, {
    description: 'Empréstimo habilitação', amount: 460, dueDay: 15, endMonth: '2027-02',
  }, { idGen: () => 'hab' }).doc;
  assert.equal(listUpcomingBills(doc, '2027-02-01')[0].dueDate, '2027-02-15');
  doc = applyPayRecurringBill(doc, { id: 'hab', month: '2027-02' }, { today: '2027-02-15' }).doc;
  assert.equal(listUpcomingBills(doc, '2027-02-16').length, 0);
});

test('fatura: mês é o do vencimento, respeitando fechamento (parcelas futuras incluídas)', () => {
  const nubank = { closingDay: 21, dueDay: 28 };
  assert.equal(invoiceOf(nubank, '2026-12-20').month, '2026-12'); // antes de fechar
  assert.equal(invoiceOf(nubank, '2026-12-23').month, '2027-01'); // depois de fechar -> próxima
  assert.equal(invoiceOf(nubank, '2027-01-23').month, '2027-02'); // parcela 2/2
  assert.equal(invoiceOf(nubank, '2026-12-23').dueDate, '2027-01-28');
  const atacadao = { closingDay: 25, dueDay: 5 }; // vence no mês seguinte ao fechamento
  assert.equal(invoiceOf(atacadao, '2026-11-28').month, '2027-01');
  assert.equal(invoiceOf(atacadao, '2026-12-21').month, '2027-01');
  assert.equal(invoiceOf(atacadao, '2026-12-21').dueDate, '2027-01-05');
  const itau = { closingDay: 4, dueDay: 11 };
  assert.equal(invoiceOf(itau, '2026-12-23').month, '2027-01');
  assert.equal(invoiceOf({}, '2026-12-23').month, '2026-12'); // sem dias cadastrados

  // Pagamento valida contra a fatura certa (mês do vencimento), não o mês da compra.
  let doc = emptyDoc();
  doc = applyCreateCard(doc, { name: 'Nubank', limit: 800, closingDay: 21, dueDay: 28 }, { idGen: () => 'nb' }).doc;
  doc = applyCreateTransaction(doc, {
    description: 'Loja', amount: 305, type: 'expense', category: 'Vestuário',
    date: '2026-12-23', paymentMethod: 'card', cardId: 'nb', installments: 2,
  }).doc;
  assert.ok(applyCreatePayment(doc, { cardId: 'nb', amount: 152.5, invoiceMonth: '2026-12', date: '2026-12-28' }).error);
  const pay = applyCreatePayment(doc, { cardId: 'nb', amount: 152.5, invoiceMonth: '2027-01', date: '2027-01-28' });
  assert.equal(pay.dueAfter, 0);
});


test('compromissos anual, único e variável entram na agenda sem duplicar fatura', () => {
  let doc = { ...emptyDoc(), balance: 5000 };
  doc = applyCreateRecurringBill(doc, {
    description: 'IPVA', amount: 900, category: 'Transporte', frequency: 'yearly', dueMonth: 1, dueDay: 20,
  }, { idGen: () => 'ipva' }).doc;
  doc = applyCreateRecurringBill(doc, {
    description: 'Conserto', amount: 300, category: 'Casa', frequency: 'once', dueDate: '2026-12-28', variable: true,
  }, { idGen: () => 'fix' }).doc;
  doc = applyCreateCard(doc, { name: 'Nubank', limit: 1000, closingDay: 21, dueDay: 28 }, { idGen: () => 'nb2' }).doc;
  doc = applyCreateTransaction(doc, {
    description: 'Compra futura no cartão', amount: 200, type: 'expense', category: 'Compras',
    date: '2027-01-10', paymentMethod: 'card', cardId: 'nb2',
  }).doc;
  doc = applyCreateTransaction(doc, {
    description: 'Boleto futuro', amount: 150, type: 'expense', category: 'Casa',
    date: '2026-12-30', paymentMethod: 'account',
  }).doc;

  const agenda = listCommitments(doc, '2026-12-25', 90);
  assert.deepEqual(agenda.map((i) => [i.description, i.dueDate, i.amount]), [
    ['Conserto', '2026-12-28', 300],
    ['Boleto futuro', '2026-12-30', 150],
    ['IPVA', '2027-01-20', 900],
    ['Fatura Nubank', '2027-01-28', 200],
  ]);
  assert.equal(agenda.find((i) => i.id === 'fix').variable, true);
  assert.equal(listUpcomingBills(doc, '2026-12-25').find((i) => i.id === 'ipva').dueDate, '2027-01-20');

  doc = applyPayRecurringBill(doc, { id: 'fix', amount: 275, date: '2026-12-28' }, { today: '2026-12-28' }).doc;
  assert.equal(listCommitments(doc, '2026-12-28', 90).some((i) => i.id === 'fix'), false);
  assert.equal(doc.transactions.find((t) => t.recurringBillId === 'fix').amount, 275);
});


test('dívidas: cartões + empréstimos com parcelas restantes e pagamento', () => {
  let doc = { ...emptyDoc(), balance: 5000 };
  doc = applyCreateCard(doc, { name: 'Nubank', limit: 800, closingDay: 21, dueDay: 28 }, { idGen: () => 'nb3' }).doc;
  doc = applyCreateTransaction(doc, {
    description: 'Compra', amount: 300, type: 'expense', category: 'Compras',
    date: '2026-12-23', paymentMethod: 'card', cardId: 'nb3',
  }).doc;
  doc = applyCreateRecurringBill(doc, {
    description: 'Empréstimo Neiva', amount: 228, category: 'Empréstimos', dueDay: 30,
    startMonth: '2026-12', endMonth: '2027-12', kind: 'debt', totalInstallments: 13,
  }, { idGen: () => 'neiva' }).doc;
  doc = applyCreateRecurringBill(doc, {
    description: 'Internet', amount: 105, category: 'Moradia', dueDay: 30,
  }, { idGen: () => 'net2' }).doc;

  let debts = listDebts(doc, '2026-12-25');
  assert.equal(debts.cardsTotal, 300);
  assert.equal(debts.loansTotalKnown, 2964); // 13 x 228
  assert.equal(debts.totalKnown, 3264);
  assert.equal(debts.monthlyLoans, 228);
  assert.equal(debts.items.find((i) => i.source === 'loan').remainingInstallments, 13);
  assert.equal(debts.items.some((i) => i.name === 'Internet'), false);

  doc = applyPayRecurringBill(doc, { id: 'neiva', month: '2026-12', date: '2026-12-30' }, { today: '2026-12-30' }).doc;
  debts = listDebts(doc, '2026-12-30');
  const loan = debts.items.find((i) => i.source === 'loan');
  assert.equal(loan.remainingInstallments, 12);
  assert.equal(loan.remaining, 2736);
  assert.equal(loan.paidInstallments, 1);
  assert.equal(loan.nextDueDate, '2027-01-30');
});


test('relatório mensal: categorias, formas, comparação e fatura sem duplicar', () => {
  let doc = { ...emptyDoc(), balance: 1000 };
  doc = applyCreateCard(doc, { name: 'Nubank', limit: 800, closingDay: 21, dueDay: 28 }, { idGen: () => 'nb4' }).doc;
  doc = applyCreateCard(doc, { name: 'V.A', limit: 380, type: 'benefit', rechargeAmount: 380, rechargeDay: 1, balance: 380 }, { idGen: () => 'va2' }).doc;
  const add = (input) => { doc = applyCreateTransaction(doc, input).doc; };
  add({ description: 'Salário', amount: 2000, type: 'income', category: 'Salário', date: '2026-12-05', paymentMethod: 'account' });
  add({ description: 'Mercado', amount: 300, type: 'expense', category: 'Alimentação', date: '2026-12-06', paymentMethod: 'card', cardId: 'va2' });
  add({ description: 'Loja', amount: 400, type: 'expense', category: 'Compras', date: '2026-12-07', paymentMethod: 'card', cardId: 'nb4', installments: 2 });
  add({ description: 'Internet', amount: 100, type: 'expense', category: 'Moradia', date: '2026-12-10', paymentMethod: 'account' });
  add({ description: 'Mercado novembro', amount: 500, type: 'expense', category: 'Alimentação', date: '2026-11-10', paymentMethod: 'account' });
  doc = applyCreatePayment(doc, { cardId: 'nb4', amount: 200, invoiceMonth: '2027-01', date: '2026-12-20' }).doc;

  const report = buildReport(doc, '2026-12', '2026-12-25');
  assert.equal(report.income, 2000);
  assert.equal(report.expenses, 600); // 300 vale + 200 parcela dez + 100 conta; fatura paga não duplica
  assert.equal(report.result, 1400);
  assert.equal(report.invoicePayments, 200);
  assert.equal(report.comparison.expenses.previous, 500);
  assert.equal(report.comparison.expenses.percent, 20);
  assert.deepEqual(report.byCategory.map((c) => [c.name, c.amount]), [['Alimentação', 300], ['Compras', 200], ['Moradia', 100]]);
  assert.equal(report.byPayment.find((p) => p.name === 'Vale (V.A)').amount, 300);
  assert.equal(report.byBucket.find((b) => b.name === 'Parcelas de cartão').amount, 200);
  assert.equal(report.topExpenses[0].description, 'Mercado');
  assert.equal(report.daily.find((d) => d.day === 6).amount, 300);
  assert.ok(report.committedNextMonths.length >= 1);
});


test('metas: guardar sai do saldo livre sem virar despesa, resgatar devolve', () => {
  let doc = { ...emptyDoc(), balance: 2000 };
  doc = applyCreateGoal(doc, { name: 'Carro', targetAmount: 9000, deadline: '2027-06-30' }, { idGen: () => 'car', today: '2026-12-25' }).doc;
  doc = applyGoalMovement(doc, { goalId: 'car', amount: 1500, date: '2026-12-25' }, { idGen: () => 'm1' }).doc;

  let summary = summarize(doc, '2026-12', '2026-12-25');
  assert.equal(summary.accountBalance, 500); // 2000 - 1500 guardado
  assert.equal(summary.expenses, 0); // guardar não é despesa de consumo
  assert.equal(summary.goals.totalSaved, 1500);
  const goal = summary.goals.items[0];
  assert.equal(goal.remaining, 7500);
  assert.equal(goal.percent, 16.7);
  assert.equal(goal.monthlyNeeded, 1071.43); // 7500 em 7 meses (jan-jun + dez)

  assert.ok(applyGoalMovement(doc, { goalId: 'car', amount: -2000 }).error); // resgate maior que o guardado
  doc = applyGoalMovement(doc, { goalId: 'car', amount: -500, date: '2026-12-26' }).doc;
  summary = summarize(doc, '2026-12', '2026-12-26');
  assert.equal(summary.accountBalance, 1000);
  assert.equal(listGoals(doc, '2026-12-26').items[0].saved, 1000);

  doc = applyDeleteGoal(doc, 'car').doc;
  assert.equal(summarize(doc, '2026-12', '2026-12-26').accountBalance, 2000); // excluir devolve o guardado
  assert.equal(listGoals(doc).items.length, 0);
});


test('investimentos e patrimônio: comprar vira ativo, vender volta pra conta', () => {
  let doc = { ...emptyDoc(), balance: 2000 };
  doc = applyCreateInvestment(doc, { symbol: 'petr4', name: 'Petrobras PN', quantity: 10, price: 38.5, date: '2026-12-25' }, { idGen: () => 'petr' }).doc;
  let summary = summarize(doc, '2026-12', '2026-12-25');
  assert.equal(summary.accountBalance, 1615); // 2000 - 385 da compra
  assert.equal(summary.expenses, 0); // comprar ação não é despesa
  assert.equal(summary.investments.totalValue, 385);
  assert.equal(summary.wealth.assets.investments, 385);
  assert.equal(summary.wealth.netWorth, 2000); // conta 1615 + ativo 385

  // preço sobe: patrimônio acompanha sem mexer na conta
  doc = applyPatchInvestment(doc, 'petr', { currentPrice: 42 }).doc;
  summary = summarize(doc, '2026-12', '2026-12-26');
  assert.equal(summary.investments.totalValue, 420);
  assert.equal(summary.investments.totalProfit, 35);
  assert.equal(summary.wealth.netWorth, 2035);

  // vende metade a 42: volta pra conta, custo médio proporcional
  assert.ok(applyInvestmentOperation(doc, { investmentId: 'petr', type: 'sell', quantity: 20, price: 42 }).error);
  doc = applyInvestmentOperation(doc, { investmentId: 'petr', type: 'sell', quantity: 5, price: 42, date: '2026-12-27' }).doc;
  summary = summarize(doc, '2026-12', '2026-12-27');
  assert.equal(summary.accountBalance, 1825); // 1615 + 210 da venda
  assert.equal(summary.investments.items[0].quantity, 5);
  assert.equal(summary.investments.items[0].totalCost, 192.5);
  assert.equal(buildWealth(doc, '2026-12-27').netWorth, 2035);
});


test('contas pessoais: saldos separados, cartão vinculado e total somando', () => {
  let doc = { ...emptyDoc(), accounts: [{ id: 'conta-principal', name: 'Conta principal', initialBalance: 100 }] };
  doc = applyCreateAccount(doc, { name: 'Nubank', initialBalance: 500 }, { idGen: () => 'nu' }).doc;
  doc = applyCreateAccount(doc, { name: 'Itaú', initialBalance: 200 }, { idGen: () => 'it' }).doc;
  doc = applyCreateCard(doc, { name: 'Nubank', limit: 800, closingDay: 21, dueDay: 28, accountId: 'nu' }, { idGen: () => 'nucard' }).doc;
  const add = (input) => { doc = applyCreateTransaction(doc, input).doc; };
  add({ description: 'Pix recebido', amount: 50, type: 'income', category: 'Outros', date: '2026-12-25', paymentMethod: 'account', accountId: 'nu' });
  add({ description: 'Mercado débito', amount: 80, type: 'expense', category: 'Alimentação', date: '2026-12-25', paymentMethod: 'account', accountId: 'it' });
  add({ description: 'Compra crédito', amount: 120, type: 'expense', category: 'Compras', date: '2026-12-25', paymentMethod: 'card', cardId: 'nucard' });
  add({ description: 'Gasto antigo sem conta', amount: 30, type: 'expense', category: 'Outros', date: '2026-12-25', paymentMethod: 'account' });

  assert.equal(accountBalanceOf(doc, 'nu', '2026-12-25'), 550);
  assert.equal(accountBalanceOf(doc, 'it', '2026-12-25'), 120);
  assert.equal(accountBalanceOf(doc, 'conta-principal', '2026-12-25'), 70); // 100 - 30 legado
  const summary = summarize(doc, '2026-12', '2026-12-25');
  assert.equal(summary.accountBalance, 740);
  const nu = summary.accounts.find((a) => a.id === 'nu');
  assert.equal(nu.creditOpen, 120);
  assert.equal(nu.cards[0].name, 'Nubank');

  // pagar fatura sai da conta vinculada ao cartão
  doc = applyCreatePayment(doc, { cardId: 'nucard', amount: 120, invoiceMonth: '2027-01', date: '2026-12-26' }).doc;
  assert.equal(accountBalanceOf(doc, 'nu', '2026-12-26'), 430);

  doc = applyPatchCard(doc, 'nucard', { accountId: null }).doc;
  assert.equal(doc.cards[0].accountId, undefined);
  // excluir conta move as movimentações pra outra e preserva o total
  const before = summarize(doc, '2026-12', '2026-12-26').accountBalance;
  const deleted = applyDeleteAccount(doc, 'nu', 'it');
  assert.equal(deleted.movedTo.id, 'it');
  doc = deleted.doc;
  assert.equal(doc.accounts.some((a) => a.id === 'nu'), false);
  assert.equal(summarize(doc, '2026-12', '2026-12-26').accountBalance, before);
  assert.equal(accountBalanceOf(doc, 'it', '2026-12-26'), 550); // 120 + 430 que estavam no Nubank
});

test('compromisso pago sai da conta escolhida, não da primeira', () => {
  let doc = { ...emptyDoc(), accounts: [
    { id: 'nu', name: 'Nubank', initialBalance: 500 },
    { id: 'it', name: 'Itaú', initialBalance: 500 },
  ] };
  doc = applyCreateRecurringBill(doc, {
    description: 'Internet', amount: 105, category: 'Moradia', dueDay: 30, paymentMethod: 'account', accountId: 'it',
  }, { idGen: () => 'net' }).doc;
  const paid = applyPayRecurringBill(doc, { id: 'net', month: '2026-12', date: '2026-12-30' }, { today: '2026-12-30' });
  assert.equal(paid.transaction.accountId, 'it');
  assert.equal(accountBalanceOf(paid.doc, 'nu', '2026-12-30'), 500);
  assert.equal(accountBalanceOf(paid.doc, 'it', '2026-12-30'), 395);
  // conta inválida não lança
  assert.ok(applyPayRecurringBill(doc, { id: 'net', month: '2026-12', accountId: 'conta-principal' }, { today: '2026-12-30' }).error);
});
