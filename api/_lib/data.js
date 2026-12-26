// Lógica pura do documento do Monetts (sem rede), espelhando as regras do src/App.jsx.
// Documento: { balance, theme, cards[], transactions[], payments[], _agentKeys? }

export const MAIN_ACCOUNT_ID = 'conta-principal';
export const emptyDoc = () => ({ balance: 0, accounts: [{ id: MAIN_ACCOUNT_ID, name: 'Conta principal', initialBalance: 0 }], cards: [], transactions: [], payments: [], recurringBills: [], goals: [], goalMovements: [], investments: [], investmentMovements: [], theme: 'dark' });

export const roundMoney = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function validateDoc(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return 'Documento inválido.';
  for (const field of ['cards', 'transactions', 'payments']) {
    if (!Array.isArray(doc[field])) return `Campo "${field}" deve ser uma lista.`;
  }
  return null;
}

// Normaliza para o formato conhecido, preservando o campo interno _agentKeys.
export function normalizeDoc(doc) {
  const base = { ...emptyDoc(), ...(doc && typeof doc === 'object' ? doc : {}) };
  return {
    balance: Number(base.balance) || 0,
    theme: base.theme === 'light' ? 'light' : 'dark',
    cards: Array.isArray(base.cards) ? base.cards : [],
    transactions: Array.isArray(base.transactions) ? base.transactions : [],
    payments: Array.isArray(base.payments) ? base.payments : [],
    recurringBills: Array.isArray(base.recurringBills) ? base.recurringBills : [],
    goals: Array.isArray(base.goals) ? base.goals : [],
    goalMovements: Array.isArray(base.goalMovements) ? base.goalMovements : [],
    investments: Array.isArray(base.investments) ? base.investments : [],
    investmentMovements: Array.isArray(base.investmentMovements) ? base.investmentMovements : [],
    accounts: Array.isArray(base.accounts) && base.accounts.length
      ? base.accounts.map((a) => (a.id === MAIN_ACCOUNT_ID && !a.initialBalance && base.balance
        ? { ...a, initialBalance: Number(base.balance) || 0 }
        : a))
      : [{ id: MAIN_ACCOUNT_ID, name: 'Conta principal', initialBalance: Number(base.balance) || 0 }],
    ...(Array.isArray(base._agentKeys) ? { _agentKeys: base._agentKeys } : {}),
  };
}

// Versão pública do documento (sem campos internos), para o front/backup.
export function publicDoc(doc) {
  const { _agentKeys, ...rest } = normalizeDoc(doc);
  return rest;
}

export function docIsEmpty(doc) {
  const d = normalizeDoc(doc);
  return d.cards.length === 0 && d.transactions.length === 0 && d.payments.length === 0 && d.recurringBills.length === 0 && d.goals.length === 0 && d.investments.length === 0;
}

// Mesmo cálculo de addMonths do App.jsx.
export function addMonths(date, n) {
  const d = new Date(`${date}T12:00:00`);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

const todayStr = () => new Date().toISOString().slice(0, 10);


// Fatura de uma compra: o mês da fatura é o mês do VENCIMENTO.
// Compra depois do dia de fechamento cai na fatura seguinte; se o vencimento
// é em dia menor/igual ao fechamento (ex.: fecha 25, vence 5), vence no mês
// seguinte ao fechamento. Sem fechamento/vencimento cadastrados, vale o mês
// da própria compra (comportamento antigo).
export function invoiceOf(card, date) {
  const month = String(date).slice(0, 7);
  if (!card?.closingDay || !card?.dueDay) return { month, closingDate: null, dueDate: card?.dueDay ? dueDateForMonth(month, card.dueDay) : null };
  const day = Number(String(date).slice(8, 10));
  const closingMonth = day > card.closingDay ? shiftMonth(month, 1) : month;
  const invoiceMonth = card.dueDay > card.closingDay ? closingMonth : shiftMonth(closingMonth, 1);
  return {
    month: invoiceMonth,
    closingDate: dueDateForMonth(closingMonth, card.closingDay),
    dueDate: dueDateForMonth(invoiceMonth, card.dueDay),
  };
}

// Valida e normaliza o payload de criação de movimentação.
// Retorna { value } ou { error }.
export function validateTransactionInput(input, cards = [], accounts = []) {
  if (!input || typeof input !== 'object') return { error: 'Payload inválido.' };
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (!description) return { error: 'Informe a descrição.' };
  if (description.length > 200) return { error: 'Descrição muito longa (máx. 200 caracteres).' };

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Informe um valor válido maior que zero.' };

  const type = input.type === 'income' ? 'income' : input.type === 'expense' ? 'expense' : null;
  if (!type) return { error: 'Tipo deve ser "income" ou "expense".' };

  const category = typeof input.category === 'string' && input.category.trim() ? input.category.trim() : 'Outros';
  const date = input.date || todayStr();
  if (!isValidDateString(date)) return { error: 'Data deve estar no formato YYYY-MM-DD.' };

  // Receita na conta, ou recarga de cartão benefício (paymentMethod 'card' + cardId).
  const paymentMethod = input.paymentMethod === 'card' ? 'card' : 'account';

  let cardId;
  let installments = 1;
  if (paymentMethod === 'card') {
    const card = cards.find((c) => c.id === input.cardId);
    if (!card) return { error: 'Cartão não encontrado. Informe um cardId válido.' };
    if (type === 'income' && card.type !== 'benefit') {
      return { error: 'Receita em cartão só como recarga de cartão benefício.' };
    }
    cardId = card.id;
    installments = card.type === 'benefit' || type === 'income' ? 1 : Number(input.installments || 1);
    if (!Number.isInteger(installments) || installments < 1 || installments > 24) {
      return { error: 'Parcelas devem ser um inteiro entre 1 e 24.' };
    }
  }

  let accountId;
  if (paymentMethod === 'account') {
    accountId = input.accountId || accounts.find((a) => a.id === MAIN_ACCOUNT_ID)?.id || accounts[0]?.id || MAIN_ACCOUNT_ID;
    if (accounts.length && !accounts.some((a) => a.id === accountId)) return { error: 'Conta não encontrada. Informe um accountId válido.' };
  }
  return {
    value: {
      description,
      amount: roundMoney(amount),
      type,
      category,
      date,
      paymentMethod,
      ...(cardId ? { cardId, installments } : {}),
      ...(accountId ? { accountId } : {}),
    },
  };
}

// Monta as movimentações (1 ou N parcelas), espelhando addTransaction do App.jsx:
// total em centavos, base = floor, resto distribuído nas primeiras parcelas.
export function buildTransactions(value, idGen = () => crypto.randomUUID()) {
  const { description, amount, type, category, date, paymentMethod, cardId, accountId, installments = 1 } = value;
  if (type === 'expense' && paymentMethod === 'card') {
    const parentId = idGen();
    const cents = Math.round(amount * 100);
    const base = Math.floor(cents / installments);
    const remainder = cents - base * installments;
    return Array.from({ length: installments }, (_, i) => ({
      id: idGen(),
      parentId,
      description: installments > 1 ? `${description} (${i + 1}/${installments})` : description,
      amount: (base + (i < remainder ? 1 : 0)) / 100,
      type: 'expense',
      category,
      date: addMonths(date, i),
      paymentMethod: 'card',
      cardId,
      installment: i + 1,
      installments,
    }));
  }
  if (type === 'income' && paymentMethod === 'card') {
    // Recarga de cartão benefício: entra no saldo do vale, não na conta.
    return [{ id: idGen(), description, amount, type, category, date, paymentMethod: 'card', cardId }];
  }
  return [{ id: idGen(), description, amount, type, category, date, paymentMethod: 'account', ...(accountId ? { accountId } : {}) }];
}

const MAX_AGENT_KEYS = 100;

// Aplica a criação ao documento, com idempotência opcional.
// Retorna { doc, created, duplicate } ou { error }.
export function applyCreateTransaction(doc, input, { idempotencyKey, idGen } = {}) {
  const current = normalizeDoc(doc);
  if (idempotencyKey) {
    const seen = (current._agentKeys || []).find((k) => k.key === idempotencyKey);
    if (seen) {
      const created = current.transactions.filter((t) => seen.ids.includes(t.id));
      return { doc: current, created, duplicate: true };
    }
  }
  const { value, error } = validateTransactionInput(input, current.cards, current.accounts);
  if (error) return { error };
  const created = buildTransactions(value, idGen);
  const next = { ...current, transactions: [...current.transactions, ...created] };
  if (idempotencyKey) {
    next._agentKeys = [
      ...(current._agentKeys || []),
      { key: idempotencyKey, ids: created.map((t) => t.id), at: new Date().toISOString() },
    ].slice(-MAX_AGENT_KEYS);
  }
  return { doc: next, created, duplicate: false };
}

export function applyPatchTransaction(doc, id, patch) {
  const current = normalizeDoc(doc);
  const index = current.transactions.findIndex((t) => t.id === id);
  if (index === -1) return { error: 'Movimentação não encontrada.', status: 404 };
  if (!patch || typeof patch !== 'object') return { error: 'Payload inválido.' };

  const merged = { ...current.transactions[index] };
  for (const field of ['description', 'amount', 'type', 'category', 'date', 'paymentMethod', 'cardId']) {
    if (patch[field] !== undefined) merged[field] = patch[field];
  }
  // Revalida o resultado como se fosse um lançamento novo (sem re-parcelar).
  const { value, error } = validateTransactionInput({ ...merged, installments: 1 }, current.cards);
  if (error) return { error };

  const updated = { ...merged, ...value };
  delete updated.installments;
  if (value.paymentMethod === 'account') {
    delete updated.cardId;
    delete updated.installment;
    delete updated.parentId;
  } else if (merged.installments > 1) {
    updated.installments = merged.installments;
  }
  const transactions = [...current.transactions];
  transactions[index] = updated;
  return { doc: { ...current, transactions }, updated };
}

export function applyDeleteTransaction(doc, id) {
  const current = normalizeDoc(doc);
  const removed = current.transactions.find((t) => t.id === id);
  if (!removed) return { error: 'Movimentação não encontrada.', status: 404 };
  return {
    doc: { ...current, transactions: current.transactions.filter((t) => t.id !== id) },
    removed,
  };
}

function validDay(value) {
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
}

// Cria um cartão { id, name, limit, closingDay?, dueDay? } no formato do app.
// Se já existir cartão com o mesmo nome, devolve o existente sem duplicar.
export function applyCreateCard(doc, input, { idGen = () => crypto.randomUUID() } = {}) {
  const current = normalizeDoc(doc);
  const name = String(input?.name || '').trim();
  const limit = roundMoney(input?.limit);
  if (!name) return { error: 'Informe o nome do cartão.' };
  if (!(limit > 0)) return { error: 'Informe um limite válido maior que zero.' };
  const cardType = input?.type === 'benefit' ? 'benefit' : 'credit';
  const closingDay = input?.closingDay === undefined ? undefined : validDay(input.closingDay);
  const dueDay = input?.dueDay === undefined ? undefined : validDay(input.dueDay);
  if (closingDay === null || dueDay === null) {
    return { error: 'Dia de fechamento/vencimento deve ser um inteiro entre 1 e 31.' };
  }
  const existing = current.cards.find(
    (c) => String(c.name).trim().toLowerCase() === name.toLowerCase(),
  );
  if (existing) return { doc: current, card: existing, duplicate: true };
  const card = {
    id: idGen(), name, limit,
    ...(cardType === 'benefit' ? { type: 'benefit' } : {}),
    ...(closingDay ? { closingDay } : {}),
    ...(dueDay ? { dueDay } : {}),
    ...(input?.rechargeAmount !== undefined ? { rechargeAmount: roundMoney(input.rechargeAmount) } : {}),
    ...(input?.rechargeDay !== undefined && validDay(input.rechargeDay) ? { rechargeDay: validDay(input.rechargeDay) } : {}),
    ...(input?.balance !== undefined ? { balance: roundMoney(input.balance) } : {}),
    ...(input?.accountId && current.accounts.some((a) => a.id === input.accountId) ? { accountId: input.accountId } : {}),
  };
  return { doc: { ...current, cards: [...current.cards, card] }, card, duplicate: false };
}

export function applyPatchCard(doc, id, patch) {
  const current = normalizeDoc(doc);
  const index = current.cards.findIndex((c) => c.id === id);
  if (index === -1) return { error: 'Cartão não encontrado.', status: 404 };
  if (!patch || typeof patch !== 'object') return { error: 'Payload inválido.' };
  const updated = { ...current.cards[index] };
  if (patch.name !== undefined) {
    updated.name = String(patch.name).trim();
    if (!updated.name) return { error: 'Informe o nome do cartão.' };
    const clash = current.cards.find(
      (c) => c.id !== id && String(c.name).trim().toLowerCase() === updated.name.toLowerCase(),
    );
    if (clash) return { error: 'Já existe um cartão com esse nome.' };
  }
  if (patch.limit !== undefined) {
    updated.limit = roundMoney(patch.limit);
    if (!(updated.limit > 0)) return { error: 'Informe um limite válido maior que zero.' };
  }
  if (patch.type !== undefined) {
    if (patch.type === 'benefit') updated.type = 'benefit';
    else if (patch.type === 'credit') delete updated.type;
    else return { error: 'Tipo de cartão deve ser "credit" ou "benefit".' };
  }
  for (const field of ['rechargeAmount', 'balance']) {
    if (patch[field] !== undefined) {
      if (patch[field] === null) { delete updated[field]; continue; }
      const value = Number(patch[field]);
      if (!Number.isFinite(value) || value < 0) return { error: `Valor inválido para ${field}.` };
      updated[field] = roundMoney(value);
    }
  }
  if (patch.rechargeDay !== undefined) {
    if (patch.rechargeDay === null) delete updated.rechargeDay;
    else {
      const day = validDay(patch.rechargeDay);
      if (day === null) return { error: 'Dia de recarga deve ser um inteiro entre 1 e 31.' };
      updated.rechargeDay = day;
    }
  }
  for (const field of ['closingDay', 'dueDay']) {
    if (patch[field] !== undefined) {
      if (patch[field] === null) { delete updated[field]; continue; }
      const day = validDay(patch[field]);
      if (day === null) return { error: 'Dia de fechamento/vencimento deve ser um inteiro entre 1 e 31.' };
      updated[field] = day;
    }
  }
  if (patch.accountId !== undefined) {
    if (patch.accountId === null || patch.accountId === '') delete updated.accountId;
    else if (current.accounts.some((a) => a.id === patch.accountId)) updated.accountId = patch.accountId;
    else return { error: 'Conta não encontrada para vincular o cartão.', status: 404 };
  }
  const cards = [...current.cards];
  cards[index] = updated;
  return { doc: { ...current, cards }, card: updated };
}

// Exclui o cartão mantendo compras e pagamentos no histórico (igual ao app).
export function applyDeleteCard(doc, id) {
  const current = normalizeDoc(doc);
  const removed = current.cards.find((c) => c.id === id);
  if (!removed) return { error: 'Cartão não encontrado.', status: 404 };
  return { doc: { ...current, cards: current.cards.filter((c) => c.id !== id) }, removed };
}

// Registra pagamento de fatura no formato do app:
// { id, cardId, invoiceMonth: 'YYYY-MM', amount, date }
export function applyCreatePayment(doc, input, { idGen = () => crypto.randomUUID() } = {}) {
  const current = normalizeDoc(doc);
  const card = current.cards.find((c) => c.id === input?.cardId);
  if (!card) return { error: 'Cartão não encontrado.', status: 404 };
  const amount = roundMoney(input?.amount);
  if (!(amount > 0)) return { error: 'Informe um valor de pagamento válido.' };
  const date = input?.date || todayStr();
  if (!isValidDateString(date)) return { error: 'Data inválida (use YYYY-MM-DD).' };
  const invoiceMonth = input?.invoiceMonth || date.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(invoiceMonth)) return { error: 'invoiceMonth inválido (use YYYY-MM).' };
  const gross = current.transactions
    .filter((t) => t.cardId === card.id && t.type === 'expense' && invoiceOf(card, t.date).month === invoiceMonth)
    .reduce((sum, t) => sum + t.amount, 0);
  const paid = current.payments
    .filter((p) => p.cardId === card.id && p.invoiceMonth === invoiceMonth)
    .reduce((sum, p) => sum + p.amount, 0);
  const due = roundMoney(Math.max(0, gross - paid));
  if (amount > due + 0.001) {
    return { error: `O pagamento (R$ ${amount.toFixed(2)}) supera o saldo devedor da fatura ${invoiceMonth} (R$ ${due.toFixed(2)}).` };
  }
  const accountId = input?.accountId || card.accountId || defaultAccountId(current);
  if (!current.accounts.some((a) => a.id === accountId)) return { error: 'Conta de origem não encontrada.', status: 404 };
  const payment = { id: idGen(), cardId: card.id, invoiceMonth, amount, date, accountId };
  return {
    doc: { ...current, payments: [...current.payments, payment] },
    payment,
    dueAfter: roundMoney(due - amount),
  };
}

export function listPayments(doc, { cardId } = {}) {
  const { payments } = normalizeDoc(doc);
  return payments
    .filter((p) => !cardId || p.cardId === cardId)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// Define o saldo inicial da conta (campo balance do documento).
export function applySetBalance(doc, input) {
  const current = normalizeDoc(doc);
  const balance = Number(input?.balance);
  if (!Number.isFinite(balance)) return { error: 'Informe um saldo válido.' };
  const accountId = input?.accountId || defaultAccountId(current);
  if (!current.accounts.some((a) => a.id === accountId)) return { error: 'Conta não encontrada.', status: 404 };
  const next = {
    ...current,
    balance: roundMoney(balance),
    accounts: current.accounts.map((a) => (a.id === accountId ? { ...a, initialBalance: roundMoney(balance) } : a)),
  };
  return { doc: next, balance: next.balance };
}

export function listTransactions(doc, { from, to, category, type } = {}) {
  const { transactions } = normalizeDoc(doc);
  return transactions
    .filter((t) => (!from || t.date >= from) && (!to || t.date <= to))
    .filter((t) => (!category || t.category === category) && (!type || t.type === type))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export function cardsSummary(doc) {
  const { cards, transactions, payments } = normalizeDoc(doc);
  return cards.map((card) => {
    if (card.type === 'benefit') {
      const recharged = transactions
        .filter((t) => t.cardId === card.id && t.type === 'income')
        .reduce((sum, t) => sum + t.amount, 0);
      const spent = transactions
        .filter((t) => t.cardId === card.id && t.type === 'expense')
        .reduce((sum, t) => sum + t.amount, 0);
      const balance = roundMoney((Number(card.balance) || 0) + recharged - spent);
      return {
        id: card.id, name: card.name, type: 'benefit', limit: roundMoney(card.limit),
        ...(card.accountId ? { accountId: card.accountId } : {}),
        balance, open: 0, available: balance,
        ...(card.rechargeAmount !== undefined ? { rechargeAmount: card.rechargeAmount } : {}),
        ...(card.rechargeDay ? { rechargeDay: card.rechargeDay } : {}),
      };
    }
    const gross = transactions.filter((t) => t.cardId === card.id && t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const paid = payments.filter((p) => p.cardId === card.id).reduce((s, p) => s + p.amount, 0);
    const open = Math.max(0, gross - paid);
    const used = Math.min(card.limit, open);
    return {
      id: card.id,
      name: card.name,
      ...(card.accountId ? { accountId: card.accountId } : {}),
      limit: roundMoney(card.limit),
      open: roundMoney(open),
      available: roundMoney(Math.max(0, card.limit - used)),
      ...(card.closingDay ? { closingDay: card.closingDay } : {}),
      ...(card.dueDay ? { dueDay: card.dueDay } : {}),
    };
  });
}

// Resumo espelhando as fórmulas do dashboard do App.jsx.
export function summarize(doc, month = todayStr().slice(0, 7), today = todayStr()) {
  const { accounts, cards, transactions: tx, payments, goalMovements, investmentMovements } = normalizeDoc(doc);
  const upcomingBills = listUpcomingBills(doc, today);
  const monthTx = tx.filter((t) => t.date?.slice(0, 7) === month);
  const income = monthTx.filter((t) => t.type === 'income' && t.paymentMethod !== 'card').reduce((s, t) => s + t.amount, 0);
  const expenses = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const accountBalance =
    accounts.reduce((s, a) => s + (Number(a.initialBalance) || 0), 0) +
    tx
      .filter((t) => t.date <= today)
      .reduce((s, t) => s + (t.type === 'income' && t.paymentMethod !== 'card' ? t.amount : t.type === 'expense' && t.paymentMethod === 'account' ? -t.amount : 0), 0) -
    payments.filter((p) => p.date <= today).reduce((s, p) => s + p.amount, 0) -
    goalMovements.filter((m) => m.date <= today).reduce((s, m) => s + m.amount, 0) -
    investmentMovements.filter((m) => m.date <= today).reduce((s, m) => s + (m.type === 'buy' ? m.quantity * m.price : -m.quantity * m.price), 0);
  const horizon = addDays(today, 31);
  const projectedBalance =
    accountBalance -
    tx.filter((t) => t.type === 'expense' && t.paymentMethod === 'account' && t.date > today).reduce((s, t) => s + t.amount, 0) -
    upcomingBills
      .filter((b) => b.paymentMethod === 'account' && b.dueDate <= horizon)
      .reduce((s, b) => s + b.amount, 0) -
    goalMovements.filter((m) => m.date > today).reduce((s, m) => s + m.amount, 0) -
    investmentMovements.filter((m) => m.date > today).reduce((s, m) => s + (m.type === 'buy' ? m.quantity * m.price : -m.quantity * m.price), 0);
  const totalDebt = cards
    .filter((c) => c.type !== 'benefit')
    .reduce(
    (s, c) =>
      s +
      tx.filter((t) => t.cardId === c.id && t.type === 'expense').reduce((a, t) => a + t.amount, 0) -
      payments.filter((p) => p.cardId === c.id).reduce((a, p) => a + p.amount, 0),
    0,
  );
  return {
    month,
    accountBalance: roundMoney(accountBalance),
    projectedBalance: roundMoney(projectedBalance),
    income: roundMoney(income),
    expenses: roundMoney(expenses),
    result: roundMoney(income - expenses),
    totalDebt: roundMoney(totalDebt),
    cards: cardsSummary(doc),
    upcomingBills,
    commitments: listCommitments(doc, today, 90),
    debts: listDebts(doc, today),
    report: buildReport(doc, month, today),
    goals: listGoals(doc, today),
    investments: listInvestments(doc),
    wealth: buildWealth(doc, today, accountBalance),
    accounts: listAccounts(doc, today),
  };
}

// ---------- Contas fixas (gastos futuros recorrentes) ----------
// Conta fixa: { id, description, amount, category, dueDay, paymentMethod, cardId?, active }
// Marcar como paga cria uma despesa com recurringBillId + recurringMonth ('YYYY-MM'),
// o que impede pagar o mesmo mês duas vezes e alimenta o cálculo de próximo vencimento.

export function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function dueDateForMonth(month, dueDay) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(dueDay, last)).padStart(2, '0')}`;
}

function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

function validateRecurringInput(input, cards, partial = false) {
  const value = {};
  if (!partial || input.description !== undefined) {
    const description = typeof input?.description === 'string' ? input.description.trim() : '';
    if (!description) return { error: 'Informe a descrição da conta fixa.' };
    value.description = description.slice(0, 200);
  }
  if (!partial || input.amount !== undefined) {
    const amount = Number(input?.amount);
    if (!Number.isFinite(amount) || amount <= 0) return { error: 'Informe um valor válido maior que zero.' };
    value.amount = roundMoney(amount);
  }
  const frequency = input?.frequency === undefined ? (partial ? undefined : 'monthly') : input.frequency;
  if (frequency !== undefined) {
    if (!['monthly', 'yearly', 'once'].includes(frequency)) return { error: 'Frequência deve ser monthly, yearly ou once.' };
    value.frequency = frequency;
  }
  if (input?.dueMonth !== undefined) {
    const dueMonth = Number(input.dueMonth);
    if (!Number.isInteger(dueMonth) || dueMonth < 1 || dueMonth > 12) return { error: 'Mês de vencimento deve ser um inteiro entre 1 e 12.' };
    value.dueMonth = dueMonth;
  } else if (!partial && frequency === 'yearly') {
    return { error: 'Informe o mês de vencimento do compromisso anual.' };
  }
  if (input?.dueDate !== undefined) {
    if (!isValidDateString(input.dueDate)) return { error: 'Data de vencimento deve estar no formato YYYY-MM-DD.' };
    value.dueDate = input.dueDate;
  } else if (!partial && frequency === 'once') {
    return { error: 'Informe a data do compromisso único.' };
  }
  if (!partial || input.dueDay !== undefined) {
    if (frequency === 'once' && value.dueDate) {
      value.dueDay = Number(value.dueDate.slice(8, 10));
    } else if (!partial || input.dueDay !== undefined) {
      const dueDay = validDay(input?.dueDay);
      if (dueDay === null) return { error: 'Dia de vencimento deve ser um inteiro entre 1 e 31.' };
      value.dueDay = dueDay;
    }
  }
  if (input?.accountId !== undefined) value.accountId = input.accountId || null;
  if (input?.variable !== undefined) value.variable = Boolean(input.variable);
  else if (!partial) value.variable = false;
  if (input?.kind !== undefined) {
    if (!['bill', 'debt'].includes(input.kind)) return { error: 'Tipo deve ser bill ou debt.' };
    value.kind = input.kind;
  }
  if (input?.totalInstallments !== undefined) {
    if (input.totalInstallments === null || input.totalInstallments === '') value.totalInstallments = null;
    else {
      const total = Number(input.totalInstallments);
      if (!Number.isInteger(total) || total < 1 || total > 600) return { error: 'Quantidade de parcelas deve ser um inteiro entre 1 e 600.' };
      value.totalInstallments = total;
    }
  }
  if (input?.category !== undefined) {
    value.category = typeof input.category === 'string' && input.category.trim() ? input.category.trim() : 'Outros';
  } else if (!partial) value.category = 'Outros';
  if (!partial || input.paymentMethod !== undefined || input.cardId !== undefined) {
    value.paymentMethod = input?.paymentMethod === 'card' ? 'card' : 'account';
    if (value.paymentMethod === 'card') {
      const card = cards.find((c) => c.id === input.cardId);
      if (!card) return { error: 'Cartão não encontrado. Informe um cardId válido.' };
      value.cardId = card.id;
    }
  }
  if (input?.active !== undefined) value.active = Boolean(input.active);
  if (input?.startMonth !== undefined) {
    if (input.startMonth === null || input.startMonth === '') value.startMonth = null;
    else if (/^\d{4}-\d{2}$/.test(input.startMonth)) value.startMonth = input.startMonth;
    else return { error: 'Mês de início deve estar no formato YYYY-MM.' };
  }
  if (input?.endMonth !== undefined) {
    if (input.endMonth === null || input.endMonth === '') value.endMonth = null;
    else if (/^\d{4}-\d{2}$/.test(input.endMonth)) value.endMonth = input.endMonth;
    else return { error: 'Último mês deve estar no formato YYYY-MM.' };
  }
  return { value };
}

export function applyCreateRecurringBill(doc, input, { idGen = () => crypto.randomUUID() } = {}) {
  const current = normalizeDoc(doc);
  const { value, error } = validateRecurringInput(input, current.cards);
  if (error) return { error };
  const duplicate = current.recurringBills.find((b) => {
    if (b.description.toLowerCase() !== value.description.toLowerCase()) return false;
    const frequency = b.frequency || 'monthly';
    if (frequency !== value.frequency) return false;
    return frequency === 'once'
      ? b.dueDate === value.dueDate
      : b.dueDay === value.dueDay && (frequency !== 'yearly' || Number(b.dueMonth) === value.dueMonth);
  });
  if (duplicate) return { doc: current, bill: duplicate, duplicate: true };
  const bill = { id: idGen(), active: true, ...value };
  if (!bill.endMonth) delete bill.endMonth;
  if (!bill.startMonth) delete bill.startMonth;
  if (!bill.totalInstallments) delete bill.totalInstallments;
  return { doc: { ...current, recurringBills: [...current.recurringBills, bill] }, bill, duplicate: false };
}

export function applyPatchRecurringBill(doc, id, patch) {
  const current = normalizeDoc(doc);
  const bill = current.recurringBills.find((b) => b.id === id);
  if (!bill) return { error: 'Conta fixa não encontrada.', status: 404 };
  const { value, error } = validateRecurringInput(patch || {}, current.cards, true);
  if (error) return { error };
  const updated = { ...bill, ...value };
  if ((updated.frequency || 'monthly') === 'once' && !isValidDateString(updated.dueDate)) {
    return { error: 'Informe a data do compromisso único.' };
  }
  if ((updated.frequency || 'monthly') === 'yearly' && !(Number(updated.dueMonth) >= 1 && Number(updated.dueMonth) <= 12)) {
    return { error: 'Informe o mês de vencimento do compromisso anual.' };
  }
  if (updated.paymentMethod === 'account') delete updated.cardId;
  if (!updated.endMonth) delete updated.endMonth;
  if (!updated.startMonth) delete updated.startMonth;
  if (!updated.totalInstallments) delete updated.totalInstallments;
  return {
    doc: { ...current, recurringBills: current.recurringBills.map((b) => (b.id === id ? updated : b)) },
    bill: updated,
  };
}

export function applyDeleteRecurringBill(doc, id) {
  const current = normalizeDoc(doc);
  const bill = current.recurringBills.find((b) => b.id === id);
  if (!bill) return { error: 'Conta fixa não encontrada.', status: 404 };
  return {
    doc: { ...current, recurringBills: current.recurringBills.filter((b) => b.id !== id) },
    removed: bill,
  };
}

function recurringOccurrences(bill, transactions, today, horizon) {
  if (bill.active === false) return [];
  const paidMonths = new Set(
    transactions.filter((t) => t.recurringBillId === bill.id).map((t) => t.recurringMonth),
  );
  const frequency = ['monthly', 'yearly', 'once'].includes(bill.frequency) ? bill.frequency : 'monthly';
  const months = [];
  if (frequency === 'once') {
    if (isValidDateString(bill.dueDate)) months.push(bill.dueDate.slice(0, 7));
  } else if (frequency === 'yearly') {
    const dueMonth = Number(bill.dueMonth);
    if (dueMonth >= 1 && dueMonth <= 12) {
      const firstYear = Number(today.slice(0, 4));
      const lastYear = Number(horizon.slice(0, 4));
      for (let year = firstYear; year <= lastYear; year += 1) {
        months.push(`${year}-${String(dueMonth).padStart(2, '0')}`);
      }
    }
  } else {
    let month = bill.startMonth && bill.startMonth > today.slice(0, 7) ? bill.startMonth : today.slice(0, 7);
    for (let i = 0; i < 240 && month <= horizon.slice(0, 7); i += 1) {
      months.push(month);
      month = shiftMonth(month, 1);
    }
  }
  const occurrences = months
    .filter((month) => (!bill.startMonth || month >= bill.startMonth) && (!bill.endMonth || month <= bill.endMonth))
    // Anual criado depois do mês de vencimento não nasce "atrasado" desde janeiro:
    // só mostra ocorrência passada se ela é do mês corrente ou há início explícito.
    .filter((month) => frequency !== 'yearly' || month >= today.slice(0, 7) || (bill.startMonth && bill.startMonth <= month))
    .map((month) => {
      const dueDate = frequency === 'once' ? bill.dueDate : dueDateForMonth(month, bill.dueDay);
      return {
        id: bill.id,
        commitmentId: `recurring:${bill.id}:${month}`,
        source: 'recurring',
        description: bill.description,
        amount: roundMoney(bill.amount),
        category: bill.category || 'Outros',
        frequency,
        variable: Boolean(bill.variable),
        dueDay: bill.dueDay,
        ...(bill.dueMonth ? { dueMonth: Number(bill.dueMonth) } : {}),
        dueDate,
        month,
        overdue: dueDate < today,
        paymentMethod: bill.paymentMethod === 'card' ? 'card' : 'account',
        ...(bill.paymentMethod !== 'card' ? { accountId: bill.accountId || MAIN_ACCOUNT_ID } : {}),
        ...(bill.cardId ? { cardId: bill.cardId } : {}),
        ...(bill.endMonth ? { endMonth: bill.endMonth } : {}),
      };
    })
    .filter((item) => item.dueDate <= horizon && !paidMonths.has(item.month));
  const lastOverdue = occurrences.map((item) => item.overdue).lastIndexOf(true);
  return occurrences.filter((item, index) => !item.overdue || index === lastOverdue);
}

// Próximo vencimento não pago de cada compromisso ativo, ordenado por data.
// Se o período corrente já foi pago, mostra o seguinte; se venceu e não pagou, mostra atrasado.
export function listUpcomingBills(doc, today = todayStr()) {
  const { recurringBills, transactions } = normalizeDoc(doc);
  return recurringBills
    .map((bill) => recurringOccurrences(bill, transactions, today, addDays(today, 370))[0])
    .filter(Boolean)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

// Agenda de compromissos: ocorrências recorrentes/únicas, faturas em aberto e
// despesas futuras da conta. Compras futuras no cartão não entram soltas porque
// já estão somadas na fatura correspondente (sem duplicar).
export function listCommitments(doc, today = todayStr(), days = 90) {
  const { cards, transactions, payments, recurringBills } = normalizeDoc(doc);
  const horizon = addDays(today, Math.max(1, Number(days) || 90));
  const items = recurringBills.flatMap((bill) => recurringOccurrences(bill, transactions, today, horizon));

  for (const card of cards.filter((c) => c.type !== 'benefit')) {
    const invoices = new Map();
    const get = (month) => {
      if (!invoices.has(month)) invoices.set(month, { month, total: 0, paid: 0 });
      return invoices.get(month);
    };
    transactions.filter((t) => t.cardId === card.id).forEach((t) => {
      const invoice = get(invoiceOf(card, t.date).month);
      invoice.total += t.type === 'income' ? -t.amount : t.amount;
    });
    payments.filter((p) => p.cardId === card.id).forEach((p) => { get(p.invoiceMonth).paid += p.amount; });
    for (const invoice of invoices.values()) {
      const remaining = roundMoney(invoice.total - invoice.paid);
      if (remaining <= 0.005) continue;
      const dueDate = dueDateForMonth(invoice.month, card.dueDay || 31);
      if (dueDate > horizon) continue;
      items.push({
        id: `invoice:${card.id}:${invoice.month}`,
        commitmentId: `invoice:${card.id}:${invoice.month}`,
        source: 'invoice',
        description: `Fatura ${card.name}`,
        amount: remaining,
        total: roundMoney(invoice.total),
        paid: roundMoney(invoice.paid),
        category: 'Cartão de crédito',
        frequency: 'monthly',
        variable: false,
        dueDate,
        month: invoice.month,
        invoiceMonth: invoice.month,
        overdue: dueDate < today,
        paymentMethod: 'account',
        cardId: card.id,
      });
    }
  }

  transactions
    .filter((t) => t.type === 'expense' && t.paymentMethod === 'account' && t.date > today && t.date <= horizon && !t.recurringBillId)
    .forEach((t) => items.push({
      id: t.id,
      commitmentId: `transaction:${t.id}`,
      source: 'transaction',
      description: t.description,
      amount: roundMoney(t.amount),
      category: t.category || 'Outros',
      frequency: 'once',
      variable: false,
      dueDate: t.date,
      month: t.date.slice(0, 7),
      overdue: false,
      paymentMethod: 'account',
    }));

  return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || b.amount - a.amount);
}

function monthsInclusive(fromMonth, toMonth) {
  const [fy, fm] = fromMonth.split('-').map(Number);
  const [ty, tm] = toMonth.split('-').map(Number);
  return Math.max(0, (ty - fy) * 12 + (tm - fm) + 1);
}

// Dívidas consolidadas: cartões (saldo em aberto + próxima fatura) e
// empréstimos (compromissos kind:'debt' ou categoria Empréstimos, como Neiva
// e habilitação já cadastrados). Restante do empréstimo = parcela x parcelas
// que faltam até o endMonth (ou totalInstallments menos as pagas no app).
export function listDebts(doc, today = todayStr()) {
  const { cards, transactions, payments, recurringBills } = normalizeDoc(doc);
  const agenda = listCommitments(doc, today, 370);
  const items = [];

  for (const card of cards.filter((c) => c.type !== 'benefit')) {
    const gross = transactions.filter((t) => t.cardId === card.id && t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);
    const paid = payments.filter((pay) => pay.cardId === card.id).reduce((sum, pay) => sum + pay.amount, 0);
    const open = Math.max(0, roundMoney(gross - paid));
    if (open <= 0.005) continue;
    const nextInvoice = agenda.find((i) => i.source === 'invoice' && i.cardId === card.id);
    items.push({
      id: `card:${card.id}`, source: 'card', name: card.name,
      remaining: open, limit: roundMoney(card.limit),
      available: roundMoney(Math.max(0, card.limit - Math.min(card.limit, open))),
      nextDueDate: nextInvoice?.dueDate || null,
      nextAmount: nextInvoice?.amount ?? null,
      invoiceMonth: nextInvoice?.invoiceMonth || null,
      overdue: Boolean(nextInvoice?.overdue),
      monthlyAmount: nextInvoice?.amount ?? null,
    });
  }

  const isLoan = (bill) => bill.kind === 'debt' || /empr[eé]stimo/i.test(bill.category || '');
  for (const bill of recurringBills.filter(isLoan)) {
    const paidTx = transactions.filter((t) => t.recurringBillId === bill.id);
    const paidMonths = new Set(paidTx.map((t) => t.recurringMonth));
    let nextMonth = bill.startMonth && bill.startMonth > today.slice(0, 7) ? bill.startMonth : today.slice(0, 7);
    while (paidMonths.has(nextMonth)) nextMonth = shiftMonth(nextMonth, 1);
    if (bill.endMonth && nextMonth > bill.endMonth) continue; // quitado
    let remainingInstallments = null;
    if (bill.endMonth) remainingInstallments = monthsInclusive(nextMonth, bill.endMonth);
    else if (bill.totalInstallments) remainingInstallments = Math.max(0, bill.totalInstallments - paidTx.length);
    if (remainingInstallments === 0) continue;
    const nextDueDate = dueDateForMonth(nextMonth, bill.dueDay);
    items.push({
      id: `loan:${bill.id}`, source: 'loan', billId: bill.id, name: bill.description,
      remaining: remainingInstallments === null ? null : roundMoney(bill.amount * remainingInstallments),
      installmentAmount: roundMoney(bill.amount),
      remainingInstallments,
      paidInstallments: paidTx.length,
      paidAmount: roundMoney(paidTx.reduce((sum, t) => sum + t.amount, 0)),
      nextDueDate, nextAmount: roundMoney(bill.amount), nextMonth,
      endMonth: bill.endMonth || null,
      overdue: nextDueDate < today,
      paused: bill.active === false,
      monthlyAmount: roundMoney(bill.amount),
      paymentMethod: bill.paymentMethod === 'card' ? 'card' : 'account',
      ...(bill.cardId ? { cardId: bill.cardId } : {}),
    });
  }

  items.sort((a, b) => String(a.nextDueDate || '9999').localeCompare(String(b.nextDueDate || '9999')) || (b.remaining || 0) - (a.remaining || 0));
  const cardsTotal = roundMoney(items.filter((i) => i.source === 'card').reduce((sum, i) => sum + i.remaining, 0));
  const loansTotalKnown = roundMoney(items.filter((i) => i.source === 'loan' && i.remaining !== null).reduce((sum, i) => sum + i.remaining, 0));
  return {
    items,
    cardsTotal,
    loansTotalKnown,
    totalKnown: roundMoney(cardsTotal + loansTotalKnown),
    monthlyLoans: roundMoney(items.filter((i) => i.source === 'loan' && !i.paused).reduce((sum, i) => sum + i.installmentAmount, 0)),
    nextDue: items.find((i) => i.nextDueDate) || null,
  };
}

// Relatório mensal: leitura pura sobre movimentações/pagamentos do mês.
// Despesa é consumo (conta, cartão e vale); pagamento de fatura é saída de
// caixa separada e nunca soma de novo como despesa.
export function buildReport(doc, month = todayStr().slice(0, 7), today = todayStr()) {
  const { cards, transactions, payments } = normalizeDoc(doc);
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const inMonth = (t) => t.date?.slice(0, 7) === month;
  const monthTx = transactions.filter(inMonth);
  const incomeTx = monthTx.filter((t) => t.type === 'income' && t.paymentMethod !== 'card');
  const expenseTx = monthTx.filter((t) => t.type === 'expense');
  const income = roundMoney(incomeTx.reduce((sum, t) => sum + t.amount, 0));
  const expenses = roundMoney(expenseTx.reduce((sum, t) => sum + t.amount, 0));
  const invoicePayments = roundMoney(payments.filter((pay) => pay.date?.slice(0, 7) === month).reduce((sum, pay) => sum + pay.amount, 0));

  const prevMonth = shiftMonth(month, -1);
  const prevTx = transactions.filter((t) => t.date?.slice(0, 7) === prevMonth);
  const prevIncome = roundMoney(prevTx.filter((t) => t.type === 'income' && t.paymentMethod !== 'card').reduce((sum, t) => sum + t.amount, 0));
  const prevExpenses = roundMoney(prevTx.filter((t) => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0));
  const delta = (current, previous) => ({
    current, previous, difference: roundMoney(current - previous),
    percent: previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : null,
  });

  const groupSum = (items, keyOf) => {
    const map = new Map();
    items.forEach((t) => map.set(keyOf(t), roundMoney((map.get(keyOf(t)) || 0) + t.amount)));
    return [...map.entries()]
      .map(([name, amount]) => ({ name, amount, share: expenses > 0 ? Math.round((amount / expenses) * 1000) / 10 : 0 }))
      .sort((a, b) => b.amount - a.amount);
  };
  const paymentName = (t) => {
    if (t.paymentMethod !== 'card') return 'Conta';
    const card = cardById.get(t.cardId);
    return card?.type === 'benefit' ? `Vale (${card.name})` : `Cartão ${card?.name || 'removido'}`;
  };
  const bucketOf = (t) => t.recurringBillId ? 'Compromissos recorrentes' : (t.installments > 1 ? 'Parcelas de cartão' : 'Avulsos e variáveis');

  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const daily = Array.from({ length: daysInMonth }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    return { date, day: i + 1, amount: roundMoney(expenseTx.filter((t) => t.date === date).reduce((sum, t) => sum + t.amount, 0)) };
  });
  const elapsedDays = month === today.slice(0, 7) ? Number(today.slice(8, 10)) : daysInMonth;

  const committedByMonth = new Map();
  listCommitments(doc, today, 90).forEach((item) => {
    const key = item.dueDate.slice(0, 7);
    committedByMonth.set(key, roundMoney((committedByMonth.get(key) || 0) + item.amount));
  });

  return {
    month,
    income,
    expenses,
    result: roundMoney(income - expenses),
    invoicePayments,
    transactionCount: monthTx.length,
    averageDailyExpense: elapsedDays > 0 ? roundMoney(expenses / elapsedDays) : 0,
    comparison: {
      previousMonth: prevMonth,
      income: delta(income, prevIncome),
      expenses: delta(expenses, prevExpenses),
      result: delta(roundMoney(income - expenses), roundMoney(prevIncome - prevExpenses)),
    },
    byCategory: groupSum(expenseTx, (t) => t.category || 'Outros').map((category) => ({
      ...category,
      transactions: expenseTx
        .filter((t) => (t.category || 'Outros') === category.name)
        .sort((a, b) => b.amount - a.amount)
        .map((t) => ({ id: t.id, description: t.description, amount: roundMoney(t.amount), date: t.date, payment: paymentName(t) })),
    })),
    byPayment: groupSum(expenseTx, paymentName),
    byBucket: groupSum(expenseTx, bucketOf),
    topExpenses: [...expenseTx].sort((a, b) => b.amount - a.amount).slice(0, 5)
      .map((t) => ({ id: t.id, description: t.description, amount: roundMoney(t.amount), date: t.date, category: t.category || 'Outros', payment: paymentName(t) })),
    daily,
    committedNextMonths: [...committedByMonth.entries()].sort().map(([key, amount]) => ({ month: key, amount })),
  };
}

// ---------- Metas financeiras ----------
// Meta: { id, name, targetAmount, deadline? (YYYY-MM-DD), color?, createdAt }
// Movimento: { id, goalId, amount (+ guardar / - resgatar), date, note? }
// Guardar sai do saldo livre da conta, mas NÃO é despesa de consumo: fica fora
// de receitas/despesas/relatório e aparece como reserva da meta.

function validateGoalInput(input, partial = false) {
  const value = {};
  if (!partial || input?.name !== undefined) {
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name) return { error: 'Informe o nome da meta.' };
    value.name = name.slice(0, 120);
  }
  if (!partial || input?.targetAmount !== undefined) {
    const target = Number(input?.targetAmount);
    if (!Number.isFinite(target) || target <= 0) return { error: 'Informe um valor alvo válido maior que zero.' };
    value.targetAmount = roundMoney(target);
  }
  if (input?.deadline !== undefined) {
    if (input.deadline === null || input.deadline === '') value.deadline = null;
    else if (isValidDateString(input.deadline)) value.deadline = input.deadline;
    else return { error: 'Prazo deve estar no formato YYYY-MM-DD.' };
  }
  if (input?.color !== undefined) {
    value.color = typeof input.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : null;
  }
  return { value };
}

export function applyCreateGoal(doc, input, { idGen = () => crypto.randomUUID(), today = todayStr() } = {}) {
  const current = normalizeDoc(doc);
  const { value, error } = validateGoalInput(input || {});
  if (error) return { error };
  const goal = { id: idGen(), createdAt: today, ...value };
  if (!goal.deadline) delete goal.deadline;
  if (!goal.color) delete goal.color;
  return { doc: { ...current, goals: [...current.goals, goal] }, goal };
}

export function applyPatchGoal(doc, id, patch) {
  const current = normalizeDoc(doc);
  const goal = current.goals.find((g) => g.id === id);
  if (!goal) return { error: 'Meta não encontrada.', status: 404 };
  const { value, error } = validateGoalInput(patch || {}, true);
  if (error) return { error };
  const updated = { ...goal, ...value };
  if (!updated.deadline) delete updated.deadline;
  if (!updated.color) delete updated.color;
  return { doc: { ...current, goals: current.goals.map((g) => (g.id === id ? updated : g)) }, goal: updated };
}

export function applyDeleteGoal(doc, id) {
  const current = normalizeDoc(doc);
  const goal = current.goals.find((g) => g.id === id);
  if (!goal) return { error: 'Meta não encontrada.', status: 404 };
  // Excluir a meta apaga os movimentos dela: o valor guardado volta ao saldo livre.
  return {
    doc: {
      ...current,
      goals: current.goals.filter((g) => g.id !== id),
      goalMovements: current.goalMovements.filter((m) => m.goalId !== id),
    },
    removed: goal,
  };
}

export function goalSaved(doc, goalId) {
  return roundMoney(normalizeDoc(doc).goalMovements.filter((m) => m.goalId === goalId).reduce((s, m) => s + m.amount, 0));
}

export function applyGoalMovement(doc, input, { idGen = () => crypto.randomUUID(), today = todayStr() } = {}) {
  const current = normalizeDoc(doc);
  const goal = current.goals.find((g) => g.id === input?.goalId);
  if (!goal) return { error: 'Meta não encontrada.', status: 404 };
  const amount = roundMoney(input?.amount);
  if (!amount) return { error: 'Informe um valor diferente de zero (positivo guarda, negativo resgata).' };
  const date = input?.date || today;
  if (!isValidDateString(date)) return { error: 'Data inválida (use YYYY-MM-DD).' };
  if (amount < 0 && Math.abs(amount) > goalSaved(current, goal.id) + 0.005) {
    return { error: 'Resgate maior que o valor guardado nesta meta.' };
  }
  const accountId = input?.accountId || defaultAccountId(current);
  if (!current.accounts.some((a) => a.id === accountId)) return { error: 'Conta não encontrada.', status: 404 };
  const movement = {
    id: idGen(), goalId: goal.id, amount, date, accountId,
    ...(typeof input?.note === 'string' && input.note.trim() ? { note: input.note.trim().slice(0, 200) } : {}),
  };
  return { doc: { ...current, goalMovements: [...current.goalMovements, movement] }, movement };
}

export function listGoals(doc, today = todayStr()) {
  const { goals, goalMovements } = normalizeDoc(doc);
  const items = goals.map((goal) => {
    const movements = goalMovements.filter((m) => m.goalId === goal.id).sort((a, b) => b.date.localeCompare(a.date));
    const saved = roundMoney(movements.reduce((s, m) => s + m.amount, 0));
    const remaining = Math.max(0, roundMoney(goal.targetAmount - saved));
    let monthsLeft = null;
    let monthlyNeeded = null;
    if (goal.deadline && remaining > 0) {
      const [ty, tm] = today.slice(0, 7).split('-').map(Number);
      const [dy, dm] = goal.deadline.slice(0, 7).split('-').map(Number);
      monthsLeft = Math.max(1, (dy - ty) * 12 + (dm - tm) + (goal.deadline >= today ? 1 : 0));
      monthlyNeeded = roundMoney(remaining / monthsLeft);
    }
    return {
      ...goal,
      saved,
      remaining,
      percent: goal.targetAmount > 0 ? Math.min(100, Math.round((saved / goal.targetAmount) * 1000) / 10) : 0,
      completed: remaining <= 0.005,
      overdue: Boolean(goal.deadline && goal.deadline < today && remaining > 0.005),
      monthsLeft,
      monthlyNeeded,
      movements,
    };
  }).sort((a, b) => a.completed - b.completed || String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')));
  return {
    items,
    totalSaved: roundMoney(items.reduce((s, g) => s + g.saved, 0)),
    totalTarget: roundMoney(items.reduce((s, g) => s + g.targetAmount, 0)),
    totalRemaining: roundMoney(items.reduce((s, g) => s + g.remaining, 0)),
  };
}

// ---------- Investimentos e patrimônio ----------
// Investimento: { id, symbol, name, type, quantity, totalCost, currentPrice, createdAt }
// Operação: { id, investmentId, type: 'buy'|'sell', quantity, price, date }
// Comprar sai do saldo livre e vira ativo; vender volta pra conta. Não é
// despesa/receita de consumo. O preço atual é manual (atualizado pelo usuário).

const investmentTypes = ['Ação', 'FII', 'ETF', 'Cripto', 'Renda fixa', 'Outro'];

function validateInvestmentInput(input, partial = false) {
  const value = {};
  if (!partial || input?.symbol !== undefined) {
    const symbol = typeof input?.symbol === 'string' ? input.symbol.trim().toUpperCase() : '';
    if (!symbol) return { error: 'Informe o código do ativo (ex.: PETR4).' };
    value.symbol = symbol.slice(0, 20);
  }
  if (input?.name !== undefined) value.name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '';
  if (input?.type !== undefined) value.type = investmentTypes.includes(input.type) ? input.type : 'Outro';
  if (input?.currentPrice !== undefined) {
    const price = Number(input.currentPrice);
    if (!Number.isFinite(price) || price < 0) return { error: 'Preço atual inválido.' };
    value.currentPrice = roundMoney(price);
  }
  return { value };
}

export function applyCreateInvestment(doc, input, { idGen = () => crypto.randomUUID(), today = todayStr() } = {}) {
  const current = normalizeDoc(doc);
  const { value, error } = validateInvestmentInput(input || {});
  if (error) return { error };
  if (current.investments.some((i) => i.symbol === value.symbol && i.quantity > 0)) {
    return { error: `Você já tem ${value.symbol} na carteira. Use comprar mais nele.` };
  }
  const quantity = Number(input?.quantity || 0);
  const price = Number(input?.price || 0);
  if ((quantity > 0) !== (price > 0)) return { error: 'Para registrar a compra inicial, informe quantidade e preço.' };
  const date = input?.date || today;
  if (!isValidDateString(date)) return { error: 'Data inválida (use YYYY-MM-DD).' };
  const investment = {
    id: idGen(), type: 'Ação', name: '', createdAt: today,
    quantity, totalCost: roundMoney(quantity * price),
    currentPrice: value.currentPrice ?? roundMoney(price),
    ...value,
  };
  const movements = quantity > 0
    ? [...current.investmentMovements, { id: idGen(), investmentId: investment.id, type: 'buy', quantity, price: roundMoney(price), date }]
    : current.investmentMovements;
  return { doc: { ...current, investments: [...current.investments, investment], investmentMovements: movements }, investment };
}

export function applyPatchInvestment(doc, id, patch) {
  const current = normalizeDoc(doc);
  const investment = current.investments.find((i) => i.id === id);
  if (!investment) return { error: 'Investimento não encontrado.', status: 404 };
  const { value, error } = validateInvestmentInput(patch || {}, true);
  if (error) return { error };
  const updated = { ...investment, ...value };
  return { doc: { ...current, investments: current.investments.map((i) => (i.id === id ? updated : i)) }, investment: updated };
}

export function applyDeleteInvestment(doc, id) {
  const current = normalizeDoc(doc);
  const investment = current.investments.find((i) => i.id === id);
  if (!investment) return { error: 'Investimento não encontrado.', status: 404 };
  // Excluir apaga as operações: o dinheiro aplicado volta ao saldo livre.
  return {
    doc: {
      ...current,
      investments: current.investments.filter((i) => i.id !== id),
      investmentMovements: current.investmentMovements.filter((m) => m.investmentId !== id),
    },
    removed: investment,
  };
}

export function applyInvestmentOperation(doc, input, { idGen = () => crypto.randomUUID(), today = todayStr() } = {}) {
  const current = normalizeDoc(doc);
  const investment = current.investments.find((i) => i.id === input?.investmentId);
  if (!investment) return { error: 'Investimento não encontrado.', status: 404 };
  const type = input?.type;
  if (type !== 'buy' && type !== 'sell') return { error: 'Operação deve ser buy (comprar) ou sell (vender).' };
  const quantity = Number(input?.quantity);
  const price = Number(input?.price);
  if (!Number.isFinite(quantity) || quantity <= 0) return { error: 'Informe uma quantidade válida.' };
  if (!Number.isFinite(price) || price <= 0) return { error: 'Informe um preço válido.' };
  const date = input?.date || today;
  if (!isValidDateString(date)) return { error: 'Data inválida (use YYYY-MM-DD).' };
  if (type === 'sell' && quantity > investment.quantity + 1e-9) {
    return { error: `Você tem ${investment.quantity} de ${investment.symbol}; não dá pra vender ${quantity}.` };
  }
  const averageCost = investment.quantity > 0 ? investment.totalCost / investment.quantity : 0;
  const updated = type === 'buy'
    ? { ...investment, quantity: investment.quantity + quantity, totalCost: roundMoney(investment.totalCost + quantity * price), currentPrice: roundMoney(price) }
    : {
        ...investment,
        quantity: Math.max(0, investment.quantity - quantity),
        totalCost: Math.max(0, roundMoney(investment.totalCost - averageCost * quantity)),
        currentPrice: roundMoney(price),
      };
  const accountId = input?.accountId || defaultAccountId(current);
  if (!current.accounts.some((a) => a.id === accountId)) return { error: 'Conta não encontrada.', status: 404 };
  const movement = { id: idGen(), investmentId: investment.id, type, quantity, price: roundMoney(price), date, accountId };
  return {
    doc: {
      ...current,
      investments: current.investments.map((i) => (i.id === investment.id ? updated : i)),
      investmentMovements: [...current.investmentMovements, movement],
    },
    movement,
    investment: updated,
  };
}

export function listInvestments(doc) {
  const { investments, investmentMovements } = normalizeDoc(doc);
  const items = investments.map((investment) => {
    const currentValue = roundMoney(investment.quantity * investment.currentPrice);
    const profit = roundMoney(currentValue - investment.totalCost);
    return {
      ...investment,
      averagePrice: investment.quantity > 0 ? roundMoney(investment.totalCost / investment.quantity) : 0,
      currentValue,
      profit,
      profitPercent: investment.totalCost > 0 ? Math.round((profit / investment.totalCost) * 1000) / 10 : 0,
      movements: investmentMovements.filter((m) => m.investmentId === investment.id).sort((a, b) => b.date.localeCompare(a.date)),
    };
  }).sort((a, b) => b.currentValue - a.currentValue);
  const totalCost = roundMoney(items.reduce((s, i) => s + i.totalCost, 0));
  const totalValue = roundMoney(items.reduce((s, i) => s + i.currentValue, 0));
  return {
    items,
    totalCost,
    totalValue,
    totalProfit: roundMoney(totalValue - totalCost),
    totalProfitPercent: totalCost > 0 ? Math.round(((totalValue - totalCost) / totalCost) * 1000) / 10 : 0,
  };
}

// Patrimônio líquido: o que tem (conta livre + vale + metas + investimentos)
// menos o que deve (cartões + empréstimos restantes).
export function buildWealth(doc, today = todayStr(), accountBalance = null) {
  const summary = accountBalance === null ? summarize(doc, today.slice(0, 7), today) : null;
  const account = roundMoney(accountBalance ?? summary.accountBalance);
  const benefit = summary ? summary.benefitBalance : benefitBalanceOf(doc);
  const goals = listGoals(doc, today);
  const investments = listInvestments(doc);
  const debts = listDebts(doc, today);
  const assets = {
    account,
    benefit: roundMoney(benefit),
    goals: goals.totalSaved,
    investments: investments.totalValue,
  };
  const liabilities = { cards: debts.cardsTotal, loans: debts.loansTotalKnown };
  const totalAssets = roundMoney(assets.account + assets.benefit + assets.goals + assets.investments);
  const totalLiabilities = roundMoney(liabilities.cards + liabilities.loans);
  return { assets, liabilities, totalAssets, totalLiabilities, netWorth: roundMoney(totalAssets - totalLiabilities) };
}

function benefitBalanceOf(doc) {
  const { cards, transactions } = normalizeDoc(doc);
  return cards.filter((c) => c.type === 'benefit').reduce((sum, card) => {
    const recharges = transactions.filter((t) => t.type === 'income' && t.cardId === card.id).reduce((s, t) => s + t.amount, 0);
    const expenses = transactions.filter((t) => t.type === 'expense' && t.cardId === card.id).reduce((s, t) => s + t.amount, 0);
    return sum + (Number(card.balance) || 0) + recharges - expenses;
  }, 0);
}

// ---------- Contas pessoais (estilo open finance, manual) ----------
// Conta: { id, name, color?, initialBalance, createdAt? }
// Cartão de crédito pode ter accountId (ex.: cartão Nubank dentro da conta
// Nubank). Movimentação de débito/Pix, pagamento de fatura, compromisso,
// meta e investimento podem ter accountId; sem ele, vale a conta principal
// (compatível com tudo que foi lançado antes das contas existirem).

export function defaultAccountId(doc) {
  const { accounts } = normalizeDoc(doc);
  return accounts.find((a) => a.id === MAIN_ACCOUNT_ID)?.id || accounts[0]?.id || MAIN_ACCOUNT_ID;
}

export function accountBalanceOf(doc, accountId, today = todayStr()) {
  const { accounts, transactions, payments, goalMovements, investmentMovements } = normalizeDoc(doc);
  const account = accounts.find((a) => a.id === accountId);
  if (!account) return 0;
  const fallback = defaultAccountId(doc);
  const mine = (item) => (item.accountId || fallback) === accountId;
  const txFlow = transactions.filter((t) => t.date <= today && mine(t))
    .reduce((s, t) => s + (t.type === 'income' && t.paymentMethod !== 'card' ? t.amount : t.type === 'expense' && t.paymentMethod === 'account' ? -t.amount : 0), 0);
  const paid = payments.filter((pay) => pay.date <= today && mine(pay)).reduce((s, pay) => s + pay.amount, 0);
  const goals = goalMovements.filter((m) => m.date <= today && mine(m)).reduce((s, m) => s + m.amount, 0);
  const investments = investmentMovements.filter((m) => m.date <= today && mine(m))
    .reduce((s, m) => s + (m.type === 'buy' ? m.quantity * m.price : -m.quantity * m.price), 0);
  return roundMoney((Number(account.initialBalance) || 0) + txFlow - paid - goals - investments);
}

export function listAccounts(doc, today = todayStr()) {
  const { accounts, cards } = normalizeDoc(doc);
  const summary = cardsSummary(doc);
  return accounts.map((account) => {
    const linked = summary.filter((c) => c.accountId === account.id);
    return {
      ...account,
      balance: accountBalanceOf(doc, account.id, today),
      cards: linked,
      creditOpen: roundMoney(linked.filter((c) => c.type !== 'benefit').reduce((s, c) => s + c.open, 0)),
      creditLimit: roundMoney(linked.filter((c) => c.type !== 'benefit').reduce((s, c) => s + c.limit, 0)),
    };
  });
}

function validateAccountInput(input, partial = false) {
  const value = {};
  if (!partial || input?.name !== undefined) {
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name) return { error: 'Informe o nome da conta (ex.: Nubank).' };
    value.name = name.slice(0, 80);
  }
  if (input?.initialBalance !== undefined) {
    const initial = Number(input.initialBalance);
    if (!Number.isFinite(initial)) return { error: 'Saldo inicial inválido.' };
    value.initialBalance = roundMoney(initial);
  }
  if (input?.color !== undefined) {
    value.color = typeof input.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : null;
  }
  return { value };
}

export function applyCreateAccount(doc, input, { idGen = () => crypto.randomUUID(), today = todayStr() } = {}) {
  const current = normalizeDoc(doc);
  const { value, error } = validateAccountInput(input || {});
  if (error) return { error };
  if (current.accounts.some((a) => a.name.toLowerCase() === value.name.toLowerCase())) {
    return { error: `Já existe uma conta chamada ${value.name}.` };
  }
  const account = { id: idGen(), initialBalance: 0, createdAt: today, ...value };
  if (!account.color) delete account.color;
  return { doc: { ...current, accounts: [...current.accounts, account] }, account };
}

export function applyPatchAccount(doc, id, patch) {
  const current = normalizeDoc(doc);
  const account = current.accounts.find((a) => a.id === id);
  if (!account) return { error: 'Conta não encontrada.', status: 404 };
  const { value, error } = validateAccountInput(patch || {}, true);
  if (error) return { error };
  const updated = { ...account, ...value };
  if (!updated.color) delete updated.color;
  return {
    doc: {
      ...current,
      ...(id === MAIN_ACCOUNT_ID && value.initialBalance !== undefined ? { balance: value.initialBalance } : {}),
      accounts: current.accounts.map((a) => (a.id === id ? updated : a)),
    },
    account: updated,
  };
}

export function applyDeleteAccount(doc, id, targetId) {
  const current = normalizeDoc(doc);
  const account = current.accounts.find((a) => a.id === id);
  if (!account) return { error: 'Conta não encontrada.', status: 404 };
  if (current.accounts.length <= 1) return { error: 'Precisa sobrar pelo menos uma conta.' };
  const target = current.accounts.find((a) => a.id === targetId && a.id !== id)
    || current.accounts.find((a) => a.id !== id);
  const move = (items) => items.map((item) => ((item.accountId || defaultAccountId(current)) === id ? { ...item, accountId: target.id } : item));
  return {
    doc: {
      ...current,
      accounts: current.accounts
        .filter((a) => a.id !== id)
        .map((a) => (a.id === target.id
          ? { ...a, initialBalance: roundMoney((Number(a.initialBalance) || 0) + (Number(account.initialBalance) || 0)) }
          : a)),
      transactions: move(current.transactions),
      payments: move(current.payments),
      goalMovements: move(current.goalMovements),
      investmentMovements: move(current.investmentMovements),
      recurringBills: current.recurringBills.map((b) => (b.accountId === id ? { ...b, accountId: target.id } : b)),
      cards: current.cards.map((c) => {
        if (c.accountId !== id) return c;
        const { accountId, ...rest } = c;
        return rest;
      }),
    },
    removed: account,
    movedTo: target,
  };
}

// Marca a conta fixa como paga num mês: cria a despesa correspondente (sem duplicar).
export function applyPayRecurringBill(doc, input, { idGen = () => crypto.randomUUID(), today = todayStr() } = {}) {
  const current = normalizeDoc(doc);
  const bill = current.recurringBills.find((b) => b.id === input?.id);
  if (!bill) return { error: 'Conta fixa não encontrada.', status: 404 };
  const month = input?.month || listUpcomingBills(current, today).find((b) => b.id === bill.id)?.month || today.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: 'Mês inválido (use YYYY-MM).' };
  const existing = current.transactions.find(
    (t) => t.recurringBillId === bill.id && t.recurringMonth === month,
  );
  if (existing) return { doc: current, transaction: existing, duplicate: true };
  const amount = input?.amount !== undefined ? roundMoney(input.amount) : roundMoney(bill.amount);
  if (!(amount > 0)) return { error: 'Informe um valor válido maior que zero.' };
  const date = input?.date || today;
  if (!isValidDateString(date)) return { error: 'Data inválida (use YYYY-MM-DD).' };
  const accountId = bill.paymentMethod === 'card' ? null : (input?.accountId || bill.accountId || defaultAccountId(current));
  if (accountId && !current.accounts.some((a) => a.id === accountId)) return { error: 'Conta não encontrada. Informe um accountId válido.' };
  const transaction = {
    id: idGen(),
    description: bill.description,
    amount,
    type: 'expense',
    category: bill.category || 'Outros',
    date,
    paymentMethod: bill.paymentMethod === 'card' ? 'card' : 'account',
    ...(bill.paymentMethod === 'card' && bill.cardId ? { cardId: bill.cardId } : accountId ? { accountId } : {}),
    recurringBillId: bill.id,
    recurringMonth: month,
  };
  return {
    doc: { ...current, transactions: [...current.transactions, transaction] },
    transaction,
    duplicate: false,
  };
}
