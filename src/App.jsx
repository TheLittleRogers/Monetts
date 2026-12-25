import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, CalendarDays, Car, ChartNoAxesCombined, Check, ChevronDown, Cloud, CloudOff, CreditCard, Gamepad2, Gift, HeartPulse, Home, LayoutDashboard, LayoutGrid, Lock, LogOut, Menu, Moon, Pause, Pencil, Play, Plus, RefreshCw, Repeat, Settings, ShieldCheck, Shirt, ShoppingBasket, Sparkles, Sun, Target, Trash2, UtensilsCrossed, Wallet, X } from 'lucide-react';

const money = n => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(n || 0));
const monthKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
const monthLabel = key => { const [y,m]=key.split('-').map(Number); return new Date(y,m-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'}); };
const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const seed = { balance: 0, cards: [], transactions: [], payments: [], recurringBills: [], theme: 'dark' };

const dueDateForMonth = (month,dueDay) => { const [y,m]=month.split('-').map(Number); const last=new Date(y,m,0).getDate(); return `${month}-${String(Math.min(dueDay,last)).padStart(2,'0')}`; };
const shiftMonthKey = (month,n) => { const [y,m]=month.split('-').map(Number); const d=new Date(y,m-1+n,1); return monthKey(d); };
const addDaysISO = (iso,n) => { const d=new Date(`${iso}T12:00:00`); d.setDate(d.getDate()+n); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const recurringOccurrencesOf = (bill,tx,horizon) => {
  if(bill.active===false) return [];
  const paid=new Set(tx.filter(t=>t.recurringBillId===bill.id).map(t=>t.recurringMonth));
  const frequency=['monthly','yearly','once'].includes(bill.frequency)?bill.frequency:'monthly';
  const months=[];
  if(frequency==='once'){ if(bill.dueDate) months.push(bill.dueDate.slice(0,7)); }
  else if(frequency==='yearly'){
    const dueMonth=Number(bill.dueMonth);
    if(dueMonth>=1&&dueMonth<=12) for(let y=Number(today().slice(0,4));y<=Number(horizon.slice(0,4));y++) months.push(`${y}-${String(dueMonth).padStart(2,'0')}`);
  } else {
    let month=bill.startMonth&&bill.startMonth>today().slice(0,7)?bill.startMonth:today().slice(0,7);
    for(let i=0;i<240&&month<=horizon.slice(0,7);i++){ months.push(month); month=shiftMonthKey(month,1); }
  }
  const occurrences=months
    .filter(month=>(!bill.startMonth||month>=bill.startMonth)&&(!bill.endMonth||month<=bill.endMonth))
    .filter(month=>frequency!=='yearly'||month>=today().slice(0,7)||(bill.startMonth&&bill.startMonth<=month))
    .map(month=>{ const dueDate=frequency==='once'?bill.dueDate:dueDateForMonth(month,bill.dueDay); return {...bill,commitmentId:`recurring:${bill.id}:${month}`,source:'recurring',frequency,variable:Boolean(bill.variable),month,dueDate,overdue:dueDate<today()}; })
    .filter(item=>item.dueDate<=horizon&&!paid.has(item.month));
  const lastOverdue=occurrences.map(item=>item.overdue).lastIndexOf(true);
  return occurrences.filter((item,index)=>!item.overdue||index===lastOverdue);
};
const upcomingBillsOf = (bills,tx) => (bills||[]).map(bill=>recurringOccurrencesOf(bill,tx,addDaysISO(today(),370))[0]).filter(Boolean).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
const fmtDate = iso => iso.split('-').reverse().join('/');
const sortTxDesc = items => items.map((t,i)=>[t,i]).sort((a,b)=>(b[0].date||'').localeCompare(a[0].date||'')||b[1]-a[1]).map(([t])=>t);
const dateGroupLabel = iso => { if(iso===today()) return `Hoje · ${fmtDate(iso)}`; if(iso>today()) return `Futura · ${fmtDate(iso)}`; const y=new Date(); y.setDate(y.getDate()-1); if(iso===y.toISOString().slice(0,10)) return `Ontem · ${fmtDate(iso)}`; return fmtDate(iso); };
const monthShort = key => { const [y,m]=key.split('-').map(Number); return `${new Date(y,m-1,1).toLocaleDateString('pt-BR',{month:'short'}).replace('.','')}/${y}`; };
// Fatura: o mês da fatura é o mês do vencimento. Compra depois do fechamento
// cai na fatura seguinte; fecha 25/vence 5 vence no mês seguinte ao fechamento.
const invoiceDates = (card,month) => { if(!card?.closingDay||!card?.dueDay) return {closingDate:null,dueDate:card?.dueDay?dueDateForMonth(month,card.dueDay):null}; const closingMonth=card.dueDay>card.closingDay?month:shiftMonthKey(month,-1); return {closingDate:dueDateForMonth(closingMonth,card.closingDay),dueDate:dueDateForMonth(month,card.dueDay)}; };
const invoiceOf = (card,date) => { const month=date.slice(0,7); if(!card?.closingDay||!card?.dueDay) return {month,...invoiceDates(card||{},month)}; const closingMonth=Number(date.slice(8,10))>card.closingDay?shiftMonthKey(month,1):month; const invoiceMonth=card.dueDay>card.closingDay?closingMonth:shiftMonthKey(closingMonth,1); return {month:invoiceMonth,...invoiceDates(card,invoiceMonth)}; };
const invoicesOf = (card,transactions,payments) => { const map=new Map(); const get=month=>{ if(!map.has(month)) map.set(month,{month,items:[],total:0,paid:0,...invoiceDates(card,month)}); return map.get(month); }; transactions.filter(t=>t.cardId===card.id).forEach(t=>{ const inv=get(invoiceOf(card,t.date).month); inv.items.push(t); inv.total+=t.type==='income'?-t.amount:t.amount; }); payments.filter(p=>p.cardId===card.id).forEach(p=>{ get(p.invoiceMonth).paid+=p.amount; }); return [...map.values()].sort((a,b)=>a.month.localeCompare(b.month)).map(i=>({...i,items:sortTxDesc(i.items),remaining:i.total-i.paid})); };
const commitmentsOf = (data,days=90) => {
  const horizon=addDaysISO(today(),days);
  const items=(data.recurringBills||[]).flatMap(bill=>recurringOccurrencesOf(bill,data.transactions,horizon));
  (data.cards||[]).filter(card=>card.type!=='benefit').forEach(card=>{
    invoicesOf(card,data.transactions,data.payments).forEach(invoice=>{
      if(invoice.remaining<=0.005) return;
      const dueDate=invoice.dueDate||dueDateForMonth(invoice.month,31);
      if(dueDate>horizon) return;
      items.push({id:`invoice:${card.id}:${invoice.month}`,commitmentId:`invoice:${card.id}:${invoice.month}`,source:'invoice',description:`Fatura ${card.name}`,amount:invoice.remaining,total:invoice.total,paid:invoice.paid,category:'Cartão de crédito',frequency:'monthly',variable:false,dueDate,month:invoice.month,invoiceMonth:invoice.month,overdue:dueDate<today(),paymentMethod:'account',cardId:card.id});
    });
  });
  data.transactions.filter(t=>t.type==='expense'&&t.paymentMethod==='account'&&t.date>today()&&t.date<=horizon&&!t.recurringBillId)
    .forEach(t=>items.push({id:t.id,commitmentId:`transaction:${t.id}`,source:'transaction',description:t.description,amount:t.amount,category:t.category||'Outros',frequency:'once',variable:false,dueDate:t.date,month:t.date.slice(0,7),overdue:false,paymentMethod:'account'}));
  return items.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||b.amount-a.amount);
};
const monthsInclusive = (from,to) => { const [fy,fm]=from.split('-').map(Number); const [ty,tm]=to.split('-').map(Number); return Math.max(0,(ty-fy)*12+(tm-fm)+1); };
const debtsOf = data => {
  const agenda=commitmentsOf(data,370);
  const items=[];
  (data.cards||[]).filter(card=>card.type!=='benefit').forEach(card=>{
    const gross=data.transactions.filter(t=>t.cardId===card.id&&t.type==='expense').reduce((sum,t)=>sum+t.amount,0);
    const paid=data.payments.filter(pay=>pay.cardId===card.id).reduce((sum,pay)=>sum+pay.amount,0);
    const open=Math.max(0,gross-paid);
    if(open<=0.005) return;
    const nextInvoice=agenda.find(i=>i.source==='invoice'&&i.cardId===card.id);
    items.push({id:`card:${card.id}`,source:'card',card,name:card.name,remaining:open,limit:card.limit,available:Math.max(0,card.limit-Math.min(card.limit,open)),nextDueDate:nextInvoice?.dueDate||null,nextAmount:nextInvoice?.amount??null,invoiceMonth:nextInvoice?.invoiceMonth||null,overdue:Boolean(nextInvoice?.overdue),monthlyAmount:nextInvoice?.amount??null,nextInvoice});
  });
  (data.recurringBills||[]).filter(bill=>bill.kind==='debt'||/empr[eé]stimo/i.test(bill.category||'')).forEach(bill=>{
    const paidTx=data.transactions.filter(t=>t.recurringBillId===bill.id);
    const paidMonths=new Set(paidTx.map(t=>t.recurringMonth));
    let nextMonth=bill.startMonth&&bill.startMonth>today().slice(0,7)?bill.startMonth:today().slice(0,7);
    while(paidMonths.has(nextMonth)) nextMonth=shiftMonthKey(nextMonth,1);
    if(bill.endMonth&&nextMonth>bill.endMonth) return;
    let remainingInstallments=null;
    if(bill.endMonth) remainingInstallments=monthsInclusive(nextMonth,bill.endMonth);
    else if(bill.totalInstallments) remainingInstallments=Math.max(0,bill.totalInstallments-paidTx.length);
    if(remainingInstallments===0) return;
    const nextDueDate=dueDateForMonth(nextMonth,bill.dueDay);
    items.push({id:`loan:${bill.id}`,source:'loan',bill,name:bill.description,remaining:remainingInstallments===null?null:bill.amount*remainingInstallments,installmentAmount:Number(bill.amount),remainingInstallments,paidInstallments:paidTx.length,paidAmount:paidTx.reduce((sum,t)=>sum+t.amount,0),nextDueDate,nextAmount:Number(bill.amount),nextMonth,endMonth:bill.endMonth||null,overdue:nextDueDate<today(),paused:bill.active===false,monthlyAmount:Number(bill.amount),occurrence:{...bill,month:nextMonth,dueDate:nextDueDate,overdue:nextDueDate<today()}});
  });
  items.sort((a,b)=>String(a.nextDueDate||'9999').localeCompare(String(b.nextDueDate||'9999'))||(b.remaining||0)-(a.remaining||0));
  const cardsTotal=items.filter(i=>i.source==='card').reduce((sum,i)=>sum+i.remaining,0);
  const loansTotalKnown=items.filter(i=>i.source==='loan'&&i.remaining!==null).reduce((sum,i)=>sum+i.remaining,0);
  return {items,cardsTotal,loansTotalKnown,totalKnown:cardsTotal+loansTotalKnown,monthlyLoans:items.filter(i=>i.source==='loan'&&!i.paused).reduce((sum,i)=>sum+i.installmentAmount,0),nextDue:items.find(i=>i.nextDueDate)||null};
};
const reportOf = (data,month) => {
  const cardById=new Map((data.cards||[]).map(c=>[c.id,c]));
  const monthTx=data.transactions.filter(t=>t.date?.slice(0,7)===month);
  const incomeTx=monthTx.filter(t=>t.type==='income'&&t.paymentMethod!=='card');
  const expenseTx=monthTx.filter(t=>t.type==='expense');
  const income=incomeTx.reduce((sum,t)=>sum+t.amount,0);
  const expenses=expenseTx.reduce((sum,t)=>sum+t.amount,0);
  const invoicePayments=data.payments.filter(pay=>pay.date?.slice(0,7)===month).reduce((sum,pay)=>sum+pay.amount,0);
  const prevMonth=shiftMonthKey(month,-1);
  const prevTx=data.transactions.filter(t=>t.date?.slice(0,7)===prevMonth);
  const prevIncome=prevTx.filter(t=>t.type==='income'&&t.paymentMethod!=='card').reduce((sum,t)=>sum+t.amount,0);
  const prevExpenses=prevTx.filter(t=>t.type==='expense').reduce((sum,t)=>sum+t.amount,0);
  const delta=(current,previous)=>({current,previous,difference:current-previous,percent:previous>0?Math.round(((current-previous)/previous)*1000)/10:null});
  const groupSum=keyOf=>{ const map=new Map(); expenseTx.forEach(t=>map.set(keyOf(t),(map.get(keyOf(t))||0)+t.amount)); return [...map.entries()].map(([name,amount])=>({name,amount,share:expenses>0?Math.round(amount/expenses*1000)/10:0})).sort((a,b)=>b.amount-a.amount); };
  const paymentName=t=>{ if(t.paymentMethod!=='card') return 'Conta'; const card=cardById.get(t.cardId); return card?.type==='benefit'?`Vale (${card.name})`:`Cartão ${card?.name||'removido'}`; };
  const [year,monthNumber]=month.split('-').map(Number);
  const daysInMonth=new Date(year,monthNumber,0).getDate();
  const daily=Array.from({length:daysInMonth},(_,i)=>{ const date=`${month}-${String(i+1).padStart(2,'0')}`; return {date,day:i+1,amount:expenseTx.filter(t=>t.date===date).reduce((sum,t)=>sum+t.amount,0)}; });
  const elapsedDays=month===today().slice(0,7)?Number(today().slice(8,10)):daysInMonth;
  const committed=new Map();
  commitmentsOf(data,90).forEach(item=>{ const key=item.dueDate.slice(0,7); committed.set(key,(committed.get(key)||0)+item.amount); });
  return {month,income,expenses,result:income-expenses,invoicePayments,transactionCount:monthTx.length,averageDailyExpense:elapsedDays>0?expenses/elapsedDays:0,
    comparison:{previousMonth:prevMonth,income:delta(income,prevIncome),expenses:delta(expenses,prevExpenses),result:delta(income-expenses,prevIncome-prevExpenses)},
    byCategory:groupSum(t=>t.category||'Outros').map(category=>({...category,transactions:expenseTx.filter(t=>(t.category||'Outros')===category.name).sort((a,b)=>b.amount-a.amount).map(t=>({...t,payment:paymentName(t)}))})),byPayment:groupSum(paymentName),
    byBucket:groupSum(t=>t.recurringBillId?'Compromissos recorrentes':t.installments>1?'Parcelas de cartão':'Avulsos e variáveis'),
    topExpenses:[...expenseTx].sort((a,b)=>b.amount-a.amount).slice(0,5).map(t=>({...t,payment:paymentName(t)})),
    daily,committedNextMonths:[...committed.entries()].sort().map(([key,amount])=>({month:key,amount}))};
};
function loadData(){ try { return { ...seed, ...JSON.parse(localStorage.getItem('monetts-v1') || '{}') }; } catch { return seed; } }
const hasItems = d => (d.cards?.length || 0) + (d.transactions?.length || 0) + (d.payments?.length || 0) > 0;
const stripInternal = d => { const { _agentKeys, ...rest } = d || {}; return rest; };

export default function App(){
  const [data,setData] = useState(loadData);
  const [page,setPageRaw] = useState('dashboard');
  const [drawerOpen,setDrawerOpen] = useState(false);
  const [modal,setModal] = useState('');
  const pageHistory = useRef([]);
  const currentPage = useRef(page);
  const currentModal = useRef(modal);
  const currentDrawer = useRef(drawerOpen);
  currentPage.current = page; currentModal.current = modal; currentDrawer.current = drawerOpen;
  const setPage = next => { if(next===page)return; pageHistory.current.push(page); setPageRaw(next); setDrawerOpen(false); window.history.pushState({monetts:true},'','#'+next); };
  const [selectedCard,setSelectedCard] = useState('');
  const [cardTxFilter,setCardTxFilter] = useState('');
  const [txTab,setTxTab] = useState('current');
  const [editingBill,setEditingBill] = useState(null);
  const [payingBill,setPayingBill] = useState(null);
  const [paymentInvoice,setPaymentInvoice] = useState('');
  const [commitmentDays,setCommitmentDays] = useState(90);
  const [commitmentFilter,setCommitmentFilter] = useState('all');
  const [month,setMonth] = useState(monthKey(new Date()));
  const [selectedDate,setSelectedDate] = useState(today());
  const [toast,setToast] = useState('');
  // authState: 'checking' | 'login' | 'cloud' | 'local' (API indisponível, ex.: só Vite)
  const [authState,setAuthState] = useState('checking');
  // syncState: 'synced' | 'saving' | 'offline' | 'local'
  const [syncState,setSyncState] = useState('local');
  const [password,setPassword] = useState('');
  const [loginError,setLoginError] = useState('');
  const [loggingIn,setLoggingIn] = useState(false);
  const lastSyncedRef = useRef(null);
  const putData = async doc => {
    setSyncState('saving');
    try {
      const res = await fetch('/api/data',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:stripInternal(doc)})});
      if(res.status===401){ setAuthState('login'); setSyncState('offline'); return false; }
      if(!res.ok) throw new Error('put');
      lastSyncedRef.current = JSON.stringify(stripInternal(doc));
      setSyncState('synced');
      return true;
    } catch { setSyncState('offline'); return false; }
  };
  const loadCloud = async () => {
    try {
      const res = await fetch('/api/data',{headers:{Accept:'application/json'}});
      if(res.status===401){ setAuthState('login'); return; }
      if(!res.ok) throw new Error('get');
      const payload = await res.json();
      if(!payload || !payload.data) throw new Error('payload');
      const cloud = { ...seed, ...payload.data };
      const local = loadData();
      setAuthState('cloud');
      if(!hasItems(cloud) && hasItems(local)){
        // Migração: nuvem vazia e dados neste dispositivo sobem para a nuvem.
        setData(local);
        if(await putData(local)) notify('Dados deste dispositivo migrados para a nuvem.');
      } else {
        lastSyncedRef.current = JSON.stringify(stripInternal(cloud));
        setData(cloud);
        setSyncState('synced');
      }
    } catch { setAuthState('local'); setSyncState('local'); }
  };
  useEffect(()=>{ loadCloud(); },[]);
  useEffect(()=>{
    localStorage.setItem('monetts-v1',JSON.stringify(stripInternal(data)));
    if(authState!=='cloud') return;
    if(JSON.stringify(stripInternal(data))===lastSyncedRef.current) return;
    const timer = setTimeout(()=>putData(data),800);
    return ()=>clearTimeout(timer);
  },[data,authState]);
  useEffect(()=>{ document.documentElement.dataset.theme=data.theme; },[data.theme]);
  useEffect(()=>{
    window.history.pushState({monetts:true},'','#dashboard');
    const handleBack = () => {
      if(currentModal.current){ setModal(''); window.history.pushState({monetts:true},'','#'+currentPage.current); return; }
      if(currentDrawer.current){ setDrawerOpen(false); window.history.pushState({monetts:true},'','#'+currentPage.current); return; }
      const previous = pageHistory.current.pop() || 'dashboard';
      setPageRaw(previous);
      window.history.pushState({monetts:true},'','#'+previous);
    };
    window.addEventListener('popstate',handleBack);
    return ()=>window.removeEventListener('popstate',handleBack);
  },[]);
  const notify = msg => { setToast(msg); setTimeout(()=>setToast(''),2600); };
  const update = patch => setData(d=>({...d,...patch}));
  const submitLogin = async e => {
    e.preventDefault(); setLoggingIn(true); setLoginError('');
    try {
      const res = await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
      if(res.status===401){ setLoginError('Senha incorreta.'); return; }
      if(!res.ok){ setLoginError('Servidor não configurado ainda. Confira as variáveis na Vercel.'); return; }
      setPassword('');
      await loadCloud();
    } catch { setLoginError('Não foi possível conectar. Tente de novo.'); }
    finally { setLoggingIn(false); }
  };
  const logout = async () => {
    try { await fetch('/api/logout',{method:'POST'}); } catch {}
    lastSyncedRef.current = null;
    setSyncState('local');
    setAuthState('login');
    setDrawerOpen(false);
  };
  const syncLabel = authState==='local' ? 'Modo local — dados neste dispositivo'
    : syncState==='saving' ? 'Salvando na nuvem…'
    : syncState==='offline' ? 'Sem conexão — alterações neste dispositivo'
    : 'Sincronizado com a nuvem';
  const SyncIcon = authState==='local' || syncState==='offline' ? CloudOff : syncState==='saving' ? RefreshCw : Cloud;
  const cards = data.cards;
  const tx = data.transactions;
  const monthTx = tx.filter(t=>t.date?.slice(0,7)===month);
  const income = monthTx.filter(t=>t.type==='income'&&t.paymentMethod!=='card').reduce((s,t)=>s+t.amount,0);
  const expenses = monthTx.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const accountBalance = (Number(data.balance)||0) + tx.filter(t=>t.date<=today()).reduce((s,t)=>s+(t.type==='income'&&t.paymentMethod!=='card'?t.amount:t.type==='expense'&&t.paymentMethod==='account'?-t.amount:0),0) - data.payments.filter(p=>p.date<=today()).reduce((s,p)=>s+p.amount,0);
  const totalDebt = cards.filter(c=>c.type!=='benefit').reduce((s,c)=>s+tx.filter(t=>t.cardId===c.id&&t.type==='expense').reduce((a,t)=>a+t.amount,0)-data.payments.filter(p=>p.cardId===c.id).reduce((a,p)=>a+p.amount,0),0);
  const upcomingBills = upcomingBillsOf(data.recurringBills,tx);
  const projected = accountBalance - tx.filter(t=>t.type==='expense'&&t.paymentMethod==='account'&&t.date>today()).reduce((s,t)=>s+t.amount,0) - upcomingBills.filter(b=>b.paymentMethod!=='card'&&b.dueDate<=new Date(Date.now()+31*864e5).toISOString().slice(0,10)).reduce((s,b)=>s+Number(b.amount||0),0);
  const filterCard = cards.find(c=>c.id===cardTxFilter);
  const baseTx = filterCard ? tx.filter(t=>t.cardId===filterCard.id) : tx;
  const currentTx = sortTxDesc(baseTx.filter(t=>t.date<=today()));
  const futureTx = baseTx.map((t,i)=>[t,i]).filter(([t])=>t.date>today()).sort((a,b)=>a[0].date.localeCompare(b[0].date)||b[1]-a[1]).map(([t])=>t);
  const visibleSpent = baseTx.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const visibleIncome = baseTx.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const futureSpent = futureTx.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const futureIncome = futureTx.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const openNewBill = () => { setEditingBill(null); setModal('recurring'); };
  const openEditBill = bill => { setEditingBill(bill); setModal('recurring'); };
  const saveRecurringBill = form => {
    const frequency=form.frequency||'monthly';
    if(!form.description.trim()||!(Number(form.amount)>0)){notify('Preencha nome e valor válido.');return;}
    if(frequency!=='once'&&!(Number(form.dueDay)>=1&&Number(form.dueDay)<=31)){notify('Informe o dia de vencimento (1 a 31).');return;}
    if(frequency==='yearly'&&!(Number(form.dueMonth)>=1&&Number(form.dueMonth)<=12)){notify('Informe o mês de vencimento.');return;}
    if(frequency==='once'&&!form.dueDate){notify('Informe a data do compromisso.');return;}
    if(form.paymentMethod==='card'&&!form.cardId){notify('Selecione um cartão.');return;}
    const bill={
      id:editingBill?.id||crypto.randomUUID(),
      description:form.description.trim(), amount:Number(form.amount), category:form.category||'Outros',
      frequency, variable:Boolean(form.variable),
      dueDay:frequency==='once'?Number(form.dueDate.slice(8,10)):Number(form.dueDay),
      ...(frequency==='yearly'?{dueMonth:Number(form.dueMonth)}:{}),
      ...(frequency==='once'?{dueDate:form.dueDate}:{}),
      paymentMethod:form.paymentMethod,
      ...(form.paymentMethod==='card'?{cardId:form.cardId}:{}),
      ...(editingBill?.startMonth?{startMonth:editingBill.startMonth}:{}),
      ...(editingBill?.kind&&frequency==='monthly'?{kind:editingBill.kind}:{}),
      ...(editingBill?.totalInstallments&&frequency==='monthly'?{totalInstallments:editingBill.totalInstallments}:{}),
      ...(frequency!=='once'&&form.endMonth?{endMonth:form.endMonth}:{}),
      active:editingBill?editingBill.active!==false:true,
    };
    update({recurringBills:editingBill?(data.recurringBills||[]).map(b=>b.id===bill.id?bill:b):[...(data.recurringBills||[]),bill]});
    setModal(''); setEditingBill(null);
    notify(editingBill?'Compromisso atualizado.':'Compromisso cadastrado.');
  };
  const payRecurringBill = (bill,amount=Number(bill.amount),date=today()) => {
    if(tx.some(t=>t.recurringBillId===bill.id&&t.recurringMonth===bill.month)){notify('Esse compromisso já está marcado como pago neste período.');return;}
    if(!(Number(amount)>0)){notify('Informe um valor válido.');return;}
    update({transactions:[...tx,{id:crypto.randomUUID(),description:bill.description,amount:Number(amount),type:'expense',category:bill.category||'Outros',date,paymentMethod:bill.paymentMethod==='card'?'card':'account',...(bill.paymentMethod==='card'&&bill.cardId?{cardId:bill.cardId}:{}),recurringBillId:bill.id,recurringMonth:bill.month}]});
    setPayingBill(null);
    notify(`${bill.description} marcado como pago.`);
  };
  const toggleRecurringBill = bill => { update({recurringBills:(data.recurringBills||[]).map(b=>b.id===bill.id?{...b,active:b.active===false}:b)}); notify(bill.active===false?`${bill.description} reativado.`:`${bill.description} pausado.`); };
  const deleteRecurringBill = bill => { if(!confirm(`Excluir o compromisso ${bill.description}? Os pagamentos já lançados ficam no histórico.`)) return; update({recurringBills:(data.recurringBills||[]).filter(b=>b.id!==bill.id)}); notify('Compromisso removido. Os pagamentos já lançados ficam no histórico.'); };
  const addDebt = form => {
    const installments=Math.max(1,Number(form.installments)||0);
    if(!form.description.trim()||!(Number(form.amount)>0)||!installments||!(Number(form.dueDay)>=1&&Number(form.dueDay)<=31)||!form.startMonth){notify('Preencha nome, parcela, quantidade, dia e primeiro vencimento.');return;}
    if(form.paymentMethod==='card'&&!form.cardId){notify('Selecione um cartão.');return;}
    const bill={id:crypto.randomUUID(),description:form.description.trim(),amount:Number(form.amount),category:'Empréstimos',kind:'debt',frequency:'monthly',variable:false,totalInstallments:installments,dueDay:Number(form.dueDay),startMonth:form.startMonth,endMonth:shiftMonthKey(form.startMonth,installments-1),paymentMethod:form.paymentMethod,...(form.paymentMethod==='card'?{cardId:form.cardId}:{}),active:true};
    update({recurringBills:[...(data.recurringBills||[]),bill]});
    setModal('');
    notify('Dívida cadastrada. Ela também entra na agenda de compromissos.');
  };
  const addTransaction = form => {
    const amount=Number(form.amount); if(!form.description.trim()||!amount||amount<=0){notify('Preencha descrição e valor válido.');return;}
    const id=crypto.randomUUID(); const date=form.date||today();
    if(form.type==='expense'&&form.paymentMethod==='card'){
      const card=cards.find(c=>c.id===form.cardId); if(!card){notify('Selecione um cartão.');return;}
      const count=Math.max(1,Number(form.installments||1));
      const cents=Math.round(amount*100); const base=Math.floor(cents/count); const remainder=cents-base*count;
      const entries=Array.from({length:count},(_,i)=>({id:crypto.randomUUID(),parentId:id,description:count>1?`${form.description} (${i+1}/${count})`:form.description,amount:(base+(i<remainder?1:0))/100,type:'expense',category:form.category,date:addMonths(date,i),paymentMethod:'card',cardId:card.id,installment:i+1,installments:count}));
      update({transactions:[...tx,...entries]});
    } else {
      update({transactions:[...tx,{id,description:form.description,amount,type:form.type,category:form.category,date,paymentMethod:'account'}]});
    }
    setModal(''); notify('Movimentação adicionada.');
  };
  const addMonths=(date,n)=>{const d=new Date(`${date}T12:00:00`);const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));return d.toISOString().slice(0,10);};
  const addCard = form => { if(!form.name.trim()||Number(form.limit)<=0){notify('Informe nome e limite válido.');return;} update({cards:[...cards,{id:crypto.randomUUID(),name:form.name.trim(),limit:Number(form.limit),...(Number(form.closingDay)>=1&&Number(form.closingDay)<=31?{closingDay:Number(form.closingDay)}:{}),...(Number(form.dueDay)>=1&&Number(form.dueDay)<=31?{dueDay:Number(form.dueDay)}:{})}]});setModal('');notify('Cartão cadastrado.'); };
  const payInvoice = form => { const amount=Number(form.amount);const card=cards.find(c=>c.id===form.cardId);if(!card||amount<=0){notify('Informe um pagamento válido.');return;} const due=tx.filter(t=>t.cardId===card.id).reduce((s,t)=>s+t.amount,0)-data.payments.filter(p=>p.cardId===card.id).reduce((s,p)=>s+p.amount,0);if(amount>due+0.001){notify('O pagamento não pode superar a dívida registrada.');return;} update({payments:[...data.payments,{id:crypto.randomUUID(),cardId:card.id,invoiceMonth:form.invoiceMonth,amount,date:form.date||today()}]});setModal('');notify(amount>=due-0.001?'Fatura quitada!':'Pagamento parcial registrado.'); };
  const nav=[['dashboard','Início',LayoutDashboard],['transactions','Movimentações',ArrowLeftRight],['calendar','Calendário',CalendarDays],['cards','Cartões',CreditCard],['wealth','Patrimônio',ChartNoAxesCombined],['more','Mais',Menu]];
  if(authState==='checking') return <div className="login-shell"><div className="login-card"><div className="brand-mark">M</div><p className="muted">Carregando o Monetts…</p></div></div>;
  if(authState==='login') return <div className="login-shell"><form className="login-card" onSubmit={submitLogin}><div className="brand-mark">M</div><h1>Monetts</h1><p className="muted">Digite sua senha para acessar seus dados.</p><label className="field">Senha<input type="password" autoFocus autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Sua senha"/></label>{loginError&&<p className="login-error">{loginError}</p>}<button className="primary-btn full" type="submit" disabled={loggingIn||!password}><Lock size={16}/> {loggingIn?'Entrando…':'Entrar'}</button></form></div>;
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark">M</div><div><b>Monetts</b><small>FINANCEIRO PESSOAL</small></div></div><nav>{nav.map(([id,label,Icon])=><button key={id} className={page===id?'nav-item active':'nav-item'} onClick={()=>{if(id==='transactions'){setCardTxFilter('');setTxTab('current');}setPage(id);}}><Icon size={18}/>{label}</button>)}</nav><div className="sidebar-bottom"><button className="nav-item" onClick={()=>update({theme:data.theme==='dark'?'light':'dark'})}>{data.theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}Alternar aparência</button>{authState==='cloud'&&<button className="nav-item" onClick={logout}><LogOut size={18}/>Sair</button>}<div className="private-note"><SyncIcon size={13}/> {syncLabel}</div></div></aside>
    {drawerOpen&&<div className="mobile-drawer-backdrop" onClick={()=>setDrawerOpen(false)}><aside className="mobile-drawer" onClick={e=>e.stopPropagation()}><div className="brand"><div className="brand-mark">M</div><div><b>Monetts</b><small>FINANCEIRO PESSOAL</small></div><button className="icon-btn" onClick={()=>setDrawerOpen(false)} aria-label="Fechar menu"><X size={18}/></button></div><nav>{nav.map(([id,label,Icon])=><button key={id} className={page===id?'nav-item active':'nav-item'} onClick={()=>{if(id==='transactions'){setCardTxFilter('');setTxTab('current');}setPage(id);}}><Icon size={18}/>{label}</button>)}</nav>{authState==='cloud'&&<button className="nav-item" onClick={logout}><LogOut size={18}/>Sair</button>}<div className="private-note"><SyncIcon size={13}/> {syncLabel}</div></aside></div>}
    <main className="main"><header className="topbar"><div className="mobile-heading"><button className="icon-btn mobile-menu-btn" onClick={()=>setDrawerOpen(true)} aria-label="Abrir menu de navegação"><Menu size={20}/></button><div><span className="eyebrow">CONTROLE FINANCEIRO</span><h1>{pageTitle(page)}</h1></div></div><div className="top-actions"><button className="icon-btn" title="Alternar tema" onClick={()=>update({theme:data.theme==='dark'?'light':'dark'})}>{data.theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button><button className="primary-btn" onClick={()=>setModal('transaction')}><Plus size={18}/> Nova movimentação</button></div></header>
    {page==='dashboard'&&<><section className="hero-grid"><div className="balance-card"><div className="card-top"><span>Saldo atual da conta principal</span><Wallet size={19}/></div><strong>{money(accountBalance)}</strong><div className="balance-bottom"><span>Saldo projetado</span><b>{money(projected)}</b></div><small>O saldo considera receitas, despesas da conta e pagamentos de faturas registrados.</small></div><div className="stat-card"><span>Receitas do mês</span><strong className="positive">{money(income)}</strong><small><ArrowDownLeft size={14}/> Entradas registradas</small></div><div className="stat-card"><span>Despesas do mês</span><strong className="negative">{money(expenses)}</strong><small><ArrowUpRight size={14}/> Compras e gastos registrados</small></div></section>
    <div className="section-row"><h2>Visão mensal</h2><input type="month" value={month} onChange={e=>setMonth(e.target.value)} /></div><section className="panel-grid"><div className="panel"><div className="panel-heading"><div><h3>Resumo do mês</h3><p>Entradas e saídas registradas</p></div><Activity size={18}/></div><div className="summary-bars"><div><div className="bar-label"><span>Receitas</span><b>{money(income)}</b></div><div className="track"><i className="income-bar" style={{width:`${Math.min(100,income/Math.max(income,expenses,1)*100)}%`}}/></div></div><div><div className="bar-label"><span>Despesas</span><b>{money(expenses)}</b></div><div className="track"><i className="expense-bar" style={{width:`${Math.min(100,expenses/Math.max(income,expenses,1)*100)}%`}}/></div></div></div><div className="net-line"><span>Resultado do mês</span><b className={income-expenses>=0?'positive':'negative'}>{money(income-expenses)}</b></div></div><div className="panel"><div className="panel-heading"><div><h3>Cartões de crédito</h3><p>Saldo em aberto registrado</p></div><CreditCard size={18}/></div><div className="big-number">{money(totalDebt)}</div><p className="muted">Dívida total dos cartões, considerando pagamentos realizados.</p><button className="text-btn" onClick={()=>setPage('cards')}>Ver cartões <ChevronDown size={15}/></button></div></section>
    <section className="panel"><div className="panel-heading"><div><h3>Contas e compromissos</h3><p>Próximos vencimentos (internet, aluguel e outras)</p></div><div className="panel-actions"><button className="secondary-btn" onClick={()=>setPage('commitments')}>Ver agenda</button><button className="primary-btn" onClick={openNewBill}><Plus size={17}/> Novo compromisso</button></div></div>{upcomingBills.length===0?<p className="muted">Nenhum compromisso cadastrado. Cadastre internet, aluguel e outras contas para ver os próximos vencimentos e o saldo projetado já descontando elas.</p>:<div>{upcomingBills.map(bill=><div key={bill.id} className="net-line"><span>{bill.description} <small className="muted">· vence {fmtDate(bill.dueDate)}{bill.overdue?' (atrasada)':''} · {bill.paymentMethod==='card'?(cards.find(c=>c.id===bill.cardId)?.name||'cartão'):'conta'}</small></span><span><b className="negative">{money(bill.amount)}</b> <button className="text-btn" onClick={()=>setPayingBill(bill)}>Marcar paga</button></span></div>)}</div>}</section>
    <section className="panel transactions-panel"><div className="panel-heading"><div><h3>Movimentações recentes</h3><p>Últimos lançamentos</p></div><button className="text-btn" onClick={()=>{setCardTxFilter('');setTxTab('current');setPage('transactions');}}>Ver todas</button></div><TransactionList items={sortTxDesc(tx.filter(t=>t.date<=today())).slice(0,5)} cards={cards}/></section></>}
    {page==='transactions'&&<section className="panel"><div className="panel-heading"><div><h3>{filterCard?`Movimentações · ${filterCard.name}`:'Histórico de movimentações'}</h3><p>{filterCard?(filterCard.type==='benefit'?'Só deste cartão: até hoje numa aba, futuras na outra':'Próximas e anteriores, pelo fechamento e vencimento do cartão'):'Até hoje numa aba, futuras na outra, sem misturar'}</p></div><div className="panel-actions">{filterCard&&<button className="secondary-btn" onClick={()=>{setCardTxFilter('');setTxTab('current');}}>Ver todas</button>}<button className="primary-btn" onClick={()=>setModal('transaction')}><Plus size={17}/> Adicionar</button></div></div>{filterCard&&filterCard.type!=='benefit'?<CardInvoices key={filterCard.id} card={filterCard} transactions={tx} payments={data.payments} cards={cards}/>:<>{filterCard&&<div className="card-filter-summary"><span>Total gasto neste cartão <b className="negative">{money(visibleSpent)}</b></span>{visibleIncome>0&&<span>Recargas/entradas <b className="positive">{money(visibleIncome)}</b></span>}<span>{baseTx.length} lançamento{baseTx.length===1?'':'s'}</span></div>}<div className="segmented invoice-tabs"><button type="button" className={txTab==='current'?'selected':''} onClick={()=>setTxTab('current')}>Até hoje</button><button type="button" className={txTab==='future'?'selected':''} onClick={()=>setTxTab('future')}>Futuras{futureTx.length?` (${futureTx.length})`:''}</button></div>{txTab==='future'&&futureTx.length>0&&<div className="card-filter-summary"><span>Total programado <b className="negative">{money(futureSpent)}</b></span>{futureIncome>0&&<span>Entradas programadas <b className="positive">{money(futureIncome)}</b></span>}<span>o mais próximo primeiro</span></div>}<TransactionList grouped items={txTab==='future'?futureTx:currentTx} cards={cards} empty={txTab==='future'?'Nenhum lançamento futuro programado.':filterCard?'Nenhum gasto lançado neste cartão ainda.':'Nenhuma movimentação cadastrada.'}/></>}</section>}
    {page==='calendar'&&<CalendarPage month={month} setMonth={setMonth} selectedDate={selectedDate} setSelectedDate={setSelectedDate} transactions={tx} payments={data.payments} cards={cards} onAdd={()=>setModal('transaction')}/>}
    {page==='cards'&&<><div className="section-row"><div><h2>Meus cartões</h2><p className="muted">Cadastre apenas o nome e o limite de cada cartão.</p></div><button className="primary-btn" onClick={()=>setModal('card')}><Plus size={17}/> Novo cartão</button></div>{cards.length===0?<Empty title="Nenhum cartão cadastrado" text="Adicione seu primeiro cartão para começar a controlar compras e faturas." action={()=>setModal('card')}/>:<div className="cards-grid">{cards.map(card=>{const isBenefit=card.type==='benefit';const gross=tx.filter(t=>t.cardId===card.id&&t.type==='expense').reduce((s,t)=>s+t.amount,0);const paid=data.payments.filter(p=>p.cardId===card.id).reduce((s,p)=>s+p.amount,0);const recharged=tx.filter(t=>t.cardId===card.id&&t.type==='income').reduce((s,t)=>s+t.amount,0);const benefitBalance=(Number(card.balance)||0)+recharged-gross;const debt=isBenefit?benefitBalance:Math.max(0,gross-paid);const used=isBenefit?Math.max(0,Math.min(card.limit,card.limit-benefitBalance)):Math.min(card.limit,debt);return <div className="credit-card panel" key={card.id} title={`Ver movimentações do ${card.name}`} onClick={()=>{setCardTxFilter(card.id);setTxTab('current');setPage('transactions');}}><div className="credit-card-head"><div className="card-chip"><CreditCard size={20}/></div><button className="icon-btn subtle" onClick={e=>{e.stopPropagation();if(confirm(`Excluir o cartão ${card.name}? As compras já lançadas serão mantidas no histórico, mas deixarão de aparecer vinculadas ao cartão.`))update({cards:cards.filter(c=>c.id!==card.id)});}}><Trash2 size={16}/></button></div><h3>{card.name}</h3><strong className="card-debt">{money(debt)}</strong><span className="muted">{isBenefit?`Saldo do vale${card.rechargeAmount?` · recarga de ${money(card.rechargeAmount)} todo dia ${card.rechargeDay||1}`:''}`:'Em aberto registrado'}</span><div className="track"><i className="card-bar" style={{width:`${Math.min(100,used/Math.max(card.limit,1)*100)}%`}}/></div>{(card.closingDay||card.dueDay)&&<span className="muted">{card.closingDay?`Fecha dia ${card.closingDay}`:''}{card.closingDay&&card.dueDay?' · ':''}{card.dueDay?`Vence dia ${card.dueDay}`:''}</span>}<div className="card-limits"><span>Limite {money(card.limit)}</span><b>Disponível {money(Math.max(0,card.limit-used))}</b></div><div className="card-actions"><button className="secondary-btn" onClick={e=>{e.stopPropagation();setSelectedCard(card.id);setPaymentInvoice('');setModal('payment');}}>Registrar pagamento</button><button className="text-btn" onClick={e=>{e.stopPropagation();setCardTxFilter(card.id);setTxTab('current');setPage('transactions');}}>Movimentações</button></div></div>})}</div>}</>}
    {page==='commitments'&&<CommitmentsPage data={data} cards={cards} days={commitmentDays} setDays={setCommitmentDays} filter={commitmentFilter} setFilter={setCommitmentFilter} onNew={openNewBill} onEdit={openEditBill} onToggle={toggleRecurringBill} onDelete={deleteRecurringBill} onPayBill={setPayingBill} onPayInvoice={item=>{setSelectedCard(item.cardId);setPaymentInvoice(item.invoiceMonth);setModal('payment');}} onViewCard={item=>{setCardTxFilter(item.cardId);setTxTab('current');setPage('transactions');}}/>}
    {page==='debts'&&<DebtsPage data={data} cards={cards} onNew={()=>setModal('debt')} onEdit={openEditBill} onPayBill={setPayingBill} onPayInvoice={item=>{setSelectedCard(item.cardId);setPaymentInvoice(item.invoiceMonth);setModal('payment');}} onViewCard={item=>{setCardTxFilter(item.cardId);setTxTab('current');setPage('transactions');}} onAgenda={()=>setPage('commitments')}/>}
    {page==='reports'&&<ReportsPage data={data} cards={cards} month={month} setMonth={setMonth}/>}
    {page==='wealth'&&<section className="panel empty-panel"><ChartNoAxesCombined size={32}/><h3>Patrimônio e investimentos</h3><p>Esta área será construída na próxima etapa, com reservas, aplicações, aportes e rendimentos.</p></section>}
    {page==='more'&&<section className="panel"><h3>Mais ferramentas</h3><div className="more-grid"><button onClick={()=>setPage('commitments')}><CalendarDays/>Contas e compromissos</button><button onClick={()=>setPage('debts')}><Banknote/>Dívidas e empréstimos</button><button onClick={()=>notify('Módulo de metas será implementado na próxima etapa.')}><Target/>Metas financeiras</button><button onClick={()=>setPage('reports')}><ChartNoAxesCombined/>Relatórios</button><button onClick={()=>setModal('export')}><Settings/>Backup e dados</button>{authState==='cloud'&&<button onClick={logout}><LogOut/>Sair ({syncLabel})</button>}</div></section>}
    <footer>Monetts <span>•</span> Versão 0.10.1 <span>•</span> Valores em reais (BRL)</footer></main>
    <button className="fab" aria-label="Adicionar movimentação" onClick={()=>setModal('transaction')}><Plus/></button>
    {modal==='transaction'&&<TransactionModal cards={cards} initialDate={page==='calendar'?selectedDate:today()} onClose={()=>setModal('')} onSave={addTransaction}/>}
    {modal==='recurring'&&<RecurringBillModal cards={cards} initial={editingBill} onClose={()=>{setModal('');setEditingBill(null);}} onSave={saveRecurringBill}/>}
    {payingBill&&<PayCommitmentModal bill={payingBill} onClose={()=>setPayingBill(null)} onSave={(amount,date)=>payRecurringBill(payingBill,amount,date)}/>}
    {modal==='debt'&&<DebtModal cards={cards} onClose={()=>setModal('')} onSave={addDebt}/>}
    {modal==='card'&&<CardModal onClose={()=>setModal('')} onSave={addCard}/>}
    {modal==='payment'&&<PaymentModal cards={cards} transactions={tx} payments={data.payments} initialCard={selectedCard} initialInvoice={paymentInvoice} onClose={()=>setModal('')} onSave={payInvoice}/>}
    {modal==='export'&&<div className="overlay"><div className="modal"><div className="modal-head"><h2>Backup dos dados</h2><button className="icon-btn" onClick={()=>setModal('')}><X/></button></div><p className="muted">Exporte uma cópia JSON dos seus dados. Guarde o arquivo em local seguro.</p><button className="primary-btn full" onClick={()=>{const blob=new Blob([JSON.stringify(stripInternal(data),null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='monetts-backup.json';a.click();URL.revokeObjectURL(a.href);setModal('');notify('Backup exportado.');}}>Exportar backup</button><label className="field">Restaurar backup<input type="file" accept="application/json" onChange={async e=>{try{const parsed=JSON.parse(await e.target.files[0].text());if(!parsed||!Array.isArray(parsed.cards)||!Array.isArray(parsed.transactions)||!Array.isArray(parsed.payments))throw Error();if(confirm('Substituir os dados atuais pelo backup selecionado?')){setData({...seed,...stripInternal(parsed)});setModal('');notify('Backup restaurado.');}}catch{notify('Arquivo de backup inválido.');}}}/></label></div></div>}
    {toast&&<div className="toast"><Check size={16}/>{toast}</div>}
  </div>;
}
function pageTitle(p){return ({dashboard:'Visão geral',transactions:'Movimentações',calendar:'Calendário financeiro',cards:'Cartões de crédito',wealth:'Patrimônio',commitments:'Contas e compromissos',debts:'Dívidas e empréstimos',reports:'Relatórios',more:'Mais opções'})[p]||'Monetts';}
function CalendarPage({month,setMonth,selectedDate,setSelectedDate,transactions,payments,cards,onAdd}){
  const [year,monthNumber]=month.split('-').map(Number);
  const firstDay=new Date(year,monthNumber-1,1);
  const offset=(firstDay.getDay()+6)%7;
  const daysInMonth=new Date(year,monthNumber,0).getDate();
  const cells=[...Array(offset).fill(null),...Array.from({length:daysInMonth},(_,i)=>i+1)];
  while(cells.length%7) cells.push(null);
  const dateKey=day=>`${month}-${String(day).padStart(2,'0')}`;
  const dayTx=transactions.filter(t=>t.date===selectedDate);
  const dayPayments=payments.filter(p=>p.date===selectedDate);
  const dayIncome=dayTx.filter(t=>t.type==='income'&&t.paymentMethod!=='card').reduce((s,t)=>s+t.amount,0);
  const dayExpenses=dayTx.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const monthIncome=transactions.filter(t=>t.date?.slice(0,7)===month&&t.type==='income').reduce((s,t)=>s+t.amount,0);
  const monthExpenses=transactions.filter(t=>t.date?.slice(0,7)===month&&t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const paymentsOnDay=dayPayments.reduce((s,p)=>s+p.amount,0);
  const changeMonth=delta=>{const d=new Date(year,monthNumber-1+delta,1);setMonth(monthKey(d));setSelectedDate(`${monthKey(d)}-01`);};
  const formatted=new Date(`${selectedDate}T12:00:00`).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  return <div className="calendar-layout">
    <section className="panel calendar-panel">
      <div className="panel-heading"><div><h3>Calendário financeiro</h3><p>Selecione um dia para consultar entradas e saídas.</p></div><CalendarDays size={19}/></div>
      <div className="calendar-month-head"><button className="icon-btn" onClick={()=>changeMonth(-1)} aria-label="Mês anterior">‹</button><h2>{firstDay.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</h2><button className="icon-btn" onClick={()=>changeMonth(1)} aria-label="Próximo mês">›</button></div>
      <div className="calendar-weekdays">{['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(x=><span key={x}>{x}</span>)}</div>
      <div className="calendar-grid">{cells.map((day,index)=>{if(!day)return <div className="calendar-day blank" key={`blank-${index}`}/>;const key=dateKey(day);const entries=transactions.filter(t=>t.date===key);const inc=entries.filter(t=>t.type==='income'&&t.paymentMethod!=='card').reduce((s,t)=>s+t.amount,0);const exp=entries.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);const hasPayment=payments.some(p=>p.date===key);return <button key={key} className={`calendar-day ${selectedDate===key?'selected':''} ${today()===key?'today':''}`} onClick={()=>setSelectedDate(key)}><span className="calendar-day-number">{day}</span><span className="calendar-dots">{inc>0&&<i className="income-dot"/>}{exp>0&&<i className="expense-dot"/>}{hasPayment&&<i className="payment-dot"/>}</span>{(inc>0||exp>0)&&<small>{inc>0?`+${money(inc)}`:''}{inc>0&&exp>0?' · ':''}{exp>0?`-${money(exp)}`:''}</small>}</button>})}</div>
      <div className="calendar-legend"><span><i className="income-dot"/> Entradas</span><span><i className="expense-dot"/> Despesas</span><span><i className="payment-dot"/> Pagamento de fatura</span></div>
      <div className="calendar-month-summary"><div><small>Entradas no mês</small><b className="positive">{money(monthIncome)}</b></div><div><small>Despesas no mês</small><b className="negative">{money(monthExpenses)}</b></div></div>
    </section>
    <section className="panel calendar-detail">
      <div className="panel-heading"><div><h3>Movimentações do dia</h3><p>{formatted}</p></div><button className="primary-btn" onClick={onAdd}><Plus size={16}/> Adicionar</button></div>
      <div className="day-totals"><div><small>Entradas</small><b className="positive">{money(dayIncome)}</b></div><div><small>Despesas</small><b className="negative">{money(dayExpenses)}</b></div></div>
      {dayTx.length===0&&dayPayments.length===0?<div className="empty-state"><CalendarDays size={26}/><p>Nenhuma movimentação registrada neste dia.</p><button className="secondary-btn" onClick={onAdd}><Plus size={16}/> Adicionar neste dia</button></div>:<div className="tx-list">{dayTx.map(t=><div className="tx-row" key={t.id}><div className={`tx-icon ${t.type}`}>{t.type==='income'?<ArrowDownLeft size={18}/>:<ArrowUpRight size={18}/>}</div><div className="tx-info"><b>{t.description}</b><small>{t.category}{t.cardId?` · ${cards.find(c=>c.id===t.cardId)?.name||'Cartão'}`:''}{t.installments>1?` · Parcela ${t.installment}/${t.installments}`:''}</small></div><strong className={t.type==='income'?'positive':'negative'}>{t.type==='income'?'+':'−'} {money(t.amount)}</strong></div>)}{dayPayments.map(p=><div className="tx-row" key={p.id}><div className="tx-icon payment"><CreditCard size={18}/></div><div className="tx-info"><b>Pagamento de fatura · {cards.find(c=>c.id===p.cardId)?.name||'Cartão'}</b><small>Saída da conta principal · pagamento de cartão</small></div><strong className="negative">− {money(p.amount)}</strong></div>)}</div>}
      {(dayTx.length>0||dayPayments.length>0)&&<button className="secondary-btn calendar-add-bottom" onClick={onAdd}><Plus size={16}/> Adicionar movimentação nesta data</button>}
      {paymentsOnDay>0&&<p className="hint calendar-payment-note">Pagamentos de fatura são mostrados como saída de dinheiro da conta, mas não são somados novamente às despesas de consumo.</p>}
    </section>
  </div>;
}

function CommitmentsPage({data,cards,days,setDays,filter,setFilter,onNew,onEdit,onToggle,onDelete,onPayBill,onPayInvoice,onViewCard}){
  const bucket=item=>item.source==='invoice'||item.paymentMethod==='card'?'card':'account';
  const visible=item=>filter==='all'||bucket(item)===filter;
  const all90=commitmentsOf(data,90).filter(visible);
  const items=commitmentsOf(data,days).filter(visible);
  const totalUntil=n=>all90.filter(item=>item.dueDate<=addDaysISO(today(),n)).reduce((sum,item)=>sum+Number(item.amount||0),0);
  const overdueToday=all90.filter(item=>item.dueDate<=today()).reduce((sum,item)=>sum+Number(item.amount||0),0);
  const groups=[
    ['Vencidos',items.filter(item=>item.dueDate<today())],
    ['Hoje',items.filter(item=>item.dueDate===today())],
    ['Próximos 7 dias',items.filter(item=>item.dueDate>today()&&item.dueDate<=addDaysISO(today(),7))],
    ['Depois',items.filter(item=>item.dueDate>addDaysISO(today(),7))],
  ].filter(([,list])=>list.length);
  const sourceLabel=item=>item.source==='invoice'?'Fatura de cartão':item.source==='transaction'?'Lançamento futuro':item.frequency==='yearly'?'Compromisso anual':item.frequency==='once'?'Compromisso único':'Compromisso mensal';
  const paymentLabel=item=>item.source==='invoice'?'sai da conta':item.paymentMethod==='card'?`no cartão ${cards.find(c=>c.id===item.cardId)?.name||''}`:'na conta';
  const registered=[...(data.recurringBills||[])].sort((a,b)=>(a.active===false)-(b.active===false)||a.description.localeCompare(b.description));
  const registeredMeta=bill=>{
    const when=bill.frequency==='once'?`vence ${bill.dueDate?fmtDate(bill.dueDate):'—'}`:bill.frequency==='yearly'?`todo ano, dia ${bill.dueDay}/${String(bill.dueMonth||'').padStart(2,'0')}`:`todo mês, dia ${bill.dueDay}`;
    const pay=bill.paymentMethod==='card'?`cartão ${cards.find(c=>c.id===bill.cardId)?.name||''}`:'conta';
    return `${when} · ${pay}${bill.variable?' · valor variável':''}${bill.endMonth?` · até ${monthShort(bill.endMonth)}`:''}${bill.active===false?' · pausado':''}`;
  };
  return <>
    <div className="section-row"><div><h2>Agenda de compromissos</h2><p className="muted">Contas, faturas e lançamentos futuros numa linha do tempo só, sem duplicar compras do cartão.</p></div><button className="primary-btn" onClick={onNew}><Plus size={17}/> Novo compromisso</button></div>
    <section className="commitment-summary">
      <div className="stat-card"><span>Vencidos + hoje</span><strong className={overdueToday>0?'negative':''}>{money(overdueToday)}</strong><small>Precisa de atenção agora</small></div>
      <div className="stat-card"><span>Até 7 dias</span><strong>{money(totalUntil(7))}</strong><small>Inclui vencidos e hoje</small></div>
      <div className="stat-card"><span>Até 30 dias</span><strong>{money(totalUntil(30))}</strong><small>Total já comprometido</small></div>
      <div className="stat-card"><span>Até 90 dias</span><strong>{money(totalUntil(90))}</strong><small>Visão do trimestre</small></div>
    </section>
    <div className="commitments-controls">
      <div className="segmented period-tabs">{[30,60,90].map(n=><button type="button" key={n} className={days===n?'selected':''} onClick={()=>setDays(n)}>{n} dias</button>)}</div>
      <div className="segmented period-tabs">{[['all','Todos'],['account','Conta'],['card','Cartões']].map(([value,label])=><button type="button" key={value} className={filter===value?'selected':''} onClick={()=>setFilter(value)}>{label}</button>)}</div>
    </div>
    <section className="panel">
      <div className="panel-heading"><div><h3>Próximos vencimentos</h3><p>{items.length} compromisso{items.length===1?'':'s'} nos próximos {days} dias{items.some(i=>i.overdue)?', incluindo vencidos':''}</p></div><CalendarDays size={19}/></div>
      {items.length===0?<div className="empty-state">Nenhum compromisso neste período. Cadastre aluguel, internet, IPVA ou outro vencimento para acompanhar aqui.</div>:groups.map(([label,list])=><div key={label}>
        <div className="tx-date-head"><span>{label}</span><b className="negative">{money(list.reduce((sum,item)=>sum+Number(item.amount||0),0))}</b></div>
        <div className="tx-list">{list.map(item=><div className="commitment-row" key={item.commitmentId}>
          <div className={`commitment-date${item.overdue?' overdue':item.dueDate===today()?' today':''}`}><b>{item.dueDate.slice(8,10)}</b><small>{new Date(`${item.dueDate}T12:00:00`).toLocaleDateString('pt-BR',{month:'short'}).replace('.','')}</small></div>
          <div className="tx-info"><b>{item.description}</b><small>{sourceLabel(item)} · {item.category} · {paymentLabel(item)}{item.variable?' · valor estimado':''}{item.source==='invoice'&&item.paid>0?` · total ${money(item.total)}, já pago ${money(item.paid)}`:''}</small></div>
          <strong className="negative">{money(item.amount)}</strong>
          <div className="commitment-actions">
            {item.source==='recurring'&&<button className="secondary-btn compact-btn" onClick={()=>onPayBill(item)}>Marcar paga</button>}
            {item.source==='invoice'&&<><button className="secondary-btn compact-btn" onClick={()=>onPayInvoice(item)}>Pagar</button><button className="text-btn" onClick={()=>onViewCard(item)}>Ver fatura</button></>}
            {item.source==='transaction'&&<span className="commitment-tag">Programado</span>}
          </div>
        </div>)}</div>
      </div>)}
    </section>
    <section className="panel commitments-registered">
      <div className="panel-heading"><div><h3>Compromissos cadastrados</h3><p>Edite, pause ou exclua sem mexer nos pagamentos já lançados.</p></div><button className="text-btn" onClick={onNew}><Plus size={15}/> Novo</button></div>
      {registered.length===0?<p className="muted">Nenhum compromisso recorrente ou único cadastrado ainda.</p>:<div className="tx-list">{registered.map(bill=><div className="commitment-row registered" key={bill.id}>
        <div className="tx-info"><b>{bill.description}</b><small>{registeredMeta(bill)}</small></div>
        <strong>{money(bill.amount)}</strong>
        <div className="commitment-actions">
          <button className="icon-btn subtle" title="Editar" onClick={()=>onEdit(bill)}><Pencil size={16}/></button>
          <button className="icon-btn subtle" title={bill.active===false?'Reativar':'Pausar'} onClick={()=>onToggle(bill)}>{bill.active===false?<Play size={16}/>:<Pause size={16}/>}</button>
          <button className="icon-btn subtle" title="Excluir" onClick={()=>onDelete(bill)}><Trash2 size={16}/></button>
        </div>
      </div>)}</div>}
    </section>
  </>;
}
function DebtsPage({data,cards,onNew,onEdit,onPayBill,onPayInvoice,onViewCard,onAgenda}){
  const debts=debtsOf(data);
  const [simId,setSimId]=useState('');
  const [extra,setExtra]=useState('');
  const simulable=debts.items.filter(item=>item.remaining>0);
  const sim=simulable.find(item=>item.id===simId)||simulable[0];
  const extraValue=Math.max(0,Number(String(extra).replace(',','.'))||0);
  const baseMonthly=sim?(sim.source==='loan'?sim.installmentAmount:0):0;
  const monthly=baseMonthly+extraValue;
  const simMonths=sim&&monthly>0?Math.ceil(sim.remaining/monthly):null;
  const simEnd=sim&&simMonths?monthLabel(shiftMonthKey((sim.nextDueDate||today()).slice(0,7),simMonths-1)):null;
  const progress=item=>{
    if(item.source==='card') return Math.min(100,item.remaining/Math.max(item.limit,1)*100);
    const total=(item.paidAmount||0)+(item.remaining||0);
    return total>0?Math.min(100,(item.paidAmount||0)/total*100):0;
  };
  return <>
    <div className="section-row"><div><h2>Suas dívidas</h2><p className="muted">Cartões e empréstimos juntos, sem recadastrar o que já está no Monetts.</p></div><button className="primary-btn" onClick={onNew}><Plus size={17}/> Nova dívida</button></div>
    <section className="commitment-summary">
      <div className="stat-card"><span>Dívida total conhecida</span><strong className="negative">{money(debts.totalKnown)}</strong><small>Cartões + empréstimos restantes</small></div>
      <div className="stat-card"><span>Cartões em aberto</span><strong>{money(debts.cardsTotal)}</strong><small>Inclui parcelas futuras</small></div>
      <div className="stat-card"><span>Empréstimos restantes</span><strong>{money(debts.loansTotalKnown)}</strong><small>{money(debts.monthlyLoans)} por mês em parcelas</small></div>
      <div className="stat-card"><span>Próximo vencimento</span><strong>{debts.nextDue?money(debts.nextDue.nextAmount):'—'}</strong><small>{debts.nextDue?`${debts.nextDue.name} · ${fmtDate(debts.nextDue.nextDueDate)}`:'Nada vencendo'}</small></div>
    </section>
    <section className="panel">
      <div className="panel-heading"><div><h3>Detalhe por dívida</h3><p>Ordenado pelo próximo vencimento.</p></div><button className="text-btn" onClick={onAgenda}>Ver agenda completa</button></div>
      {debts.items.length===0?<div className="empty-state">Nenhuma dívida em aberto registrada. Cadastre um empréstimo ou financimento para acompanhar parcelas e restante aqui.</div>:<div className="debt-list">{debts.items.map(item=><div className="debt-row" key={item.id}>
        <div className="tx-info">
          <b>{item.name} <span className="commitment-tag">{item.source==='card'?'Cartão':'Empréstimo'}</span>{item.paused&&<span className="commitment-tag">Pausado</span>}</b>
          <small>{item.source==='card'
            ? `Limite ${money(item.limit)} · disponível ${money(item.available)}${item.nextDueDate?` · próxima fatura ${money(item.nextAmount)} vence ${fmtDate(item.nextDueDate)}`:''}`
            : `${item.remainingInstallments!==null?`${item.remainingInstallments} parcela${item.remainingInstallments===1?'':'s'} de ${money(item.installmentAmount)}`:`Parcela de ${money(item.installmentAmount)} sem prazo definido`}${item.paidInstallments?` · ${item.paidInstallments} paga${item.paidInstallments===1?'':'s'} no app (${money(item.paidAmount)})`:''}${item.endMonth?` · termina em ${monthShort(item.endMonth)}`:''} · próxima ${fmtDate(item.nextDueDate)}${item.overdue?' (atrasada)':''}`}</small>
          <div className="track debt-track"><i className={item.source==='card'?'income-bar':'card-bar'} style={{width:`${progress(item)}%`}}/></div>
          <small>{item.source==='card'?`${Math.round(progress(item))}% do limite em uso`:`${Math.round(progress(item))}% quitado do que está registrado`}</small>
        </div>
        <div className="debt-amount"><small>Restante</small><strong className="negative">{item.remaining===null?'—':money(item.remaining)}</strong></div>
        <div className="commitment-actions">
          {item.source==='loan'&&<><button className="secondary-btn compact-btn" onClick={()=>onPayBill(item.occurrence)}>Pagar parcela</button><button className="icon-btn subtle" title="Editar" onClick={()=>onEdit(item.bill)}><Pencil size={16}/></button></>}
          {item.source==='card'&&item.nextInvoice&&<><button className="secondary-btn compact-btn" onClick={()=>onPayInvoice(item.nextInvoice)}>Pagar fatura</button><button className="text-btn" onClick={()=>onViewCard(item.nextInvoice)}>Ver faturas</button></>}
        </div>
      </div>)}</div>}
    </section>
    {sim&&<section className="panel debt-simulator">
      <div className="panel-heading"><div><h3>Simular pagamento extra</h3><p>Estimativa simples, sem juros, multas ou desconto de quitação antecipada.</p></div><Banknote size={19}/></div>
      <div className="form-row">
        <label className="field">Dívida<select value={sim.id} onChange={e=>setSimId(e.target.value)}>{simulable.map(item=><option key={item.id} value={item.id}>{item.name} — {money(item.remaining)}</option>)}</select></label>
        <label className="field">Valor extra por mês (R$)<input type="number" min="0" step="0.01" value={extra} onChange={e=>setExtra(e.target.value)} placeholder="Ex.: 100"/></label>
      </div>
      {extraValue>0&&simMonths
        ? <p className="hint">Pagando <b>{money(monthly)} por mês</b>{baseMonthly?` (${money(baseMonthly)} da parcela + ${money(extraValue)} extra)`:' no cartão'}, {sim.name} quita em cerca de <b>{simMonths} {simMonths===1?'mês':'meses'}</b>, por volta de <b>{simEnd}</b> — sem contar juros nem novas compras.</p>
        : <p className="hint">Informe um valor extra para estimar em quantos meses a dívida quita{sim.source==='loan'?`, além da parcela atual de ${money(sim.installmentAmount)}`:''}.</p>}
    </section>}
  </>;
}
function DebtModal({cards,onClose,onSave}){
  const [description,setDescription]=useState('');
  const [amount,setAmount]=useState('');
  const [installments,setInstallments]=useState('');
  const [dueDay,setDueDay]=useState('');
  const [startMonth,setStartMonth]=useState(today().slice(0,7));
  const [paymentMethod,setPaymentMethod]=useState('account');
  const [cardId,setCardId]=useState(cards.find(c=>c.type!=='benefit')?.id||'');
  const total=(Number(String(amount).replace(',','.'))||0)*(Number(installments)||0);
  return <ModalShell title="Nova dívida ou empréstimo" onClose={onClose}>
    <form onSubmit={e=>{e.preventDefault();onSave({description,amount:Number(String(amount).replace(',','.')),installments,dueDay,startMonth,paymentMethod,cardId});}}>
      <label className="field">Nome<input required value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex.: Empréstimo banco, Financiamento moto"/></label>
      <div className="form-row">
        <label className="field">Valor da parcela (R$)<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0,00"/></label>
        <label className="field">Parcelas que faltam<input required type="number" min="1" max="600" step="1" value={installments} onChange={e=>setInstallments(e.target.value)} placeholder="Ex.: 12"/></label>
      </div>
      <div className="form-row">
        <label className="field">Dia de vencimento<input required type="number" min="1" max="31" step="1" value={dueDay} onChange={e=>setDueDay(e.target.value)} placeholder="Ex.: 15"/></label>
        <label className="field">Primeira parcela em<input required type="month" value={startMonth} onChange={e=>setStartMonth(e.target.value)}/></label>
      </div>
      <label className="field">Forma de pagamento<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}><option value="account">Conta (pix/débito/boleto)</option><option value="card">Cartão de crédito</option></select></label>
      {paymentMethod==='card'&&<label className="field">Cartão<select value={cardId} onChange={e=>setCardId(e.target.value)}>{cards.filter(c=>c.type!=='benefit').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <p className="hint">{total>0?`Total restante estimado: ${money(total)}. `:''}A dívida entra na agenda de compromissos e cada parcela paga sai da lista sem duplicar. Cartões de crédito não precisam ser cadastrados aqui — eles já entram pelo saldo em aberto.</p>
      <div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancelar</button><button className="primary-btn">Salvar dívida</button></div>
    </form>
  </ModalShell>;
}
const categoryIcons={Alimentação:ShoppingBasket,'Comida e bebida':UtensilsCrossed,Moradia:Home,Casa:Home,Transporte:Car,Vestuário:Shirt,Lazer:Gamepad2,Presentes:Gift,Saúde:HeartPulse,Assinaturas:Repeat,Beleza:Sparkles,Seguros:ShieldCheck,Empréstimos:Banknote};
const pieColors=['#7fb069','#5b8e7d','#f2c14e','#8e7cc3','#e07a5f','#6a9cc6','#c97b9a','#a3b18a','#e8b4b8','#84a9c0','#d4a373','#90be6d'];
function CategoryPie({report,month}){
  const [selected,setSelected]=useState('');
  const items=report.byCategory;
  const radius=78;
  const circumference=2*Math.PI*radius;
  let offset=0;
  const segments=items.map((item,index)=>{
    const length=report.expenses>0?item.amount/report.expenses*circumference:0;
    const segment={item,index,length,offset};
    offset+=length;
    return segment;
  });
  const toggle=name=>setSelected(selected===name?'':name);
  return <section className="panel report-pie-panel">
    <div className="panel-heading"><div><h3>Gastos de {monthLabel(month).split(' de ')[0]}</h3><p>Toque numa fatia ou categoria pra ver as compras dela.</p></div></div>
    {items.length===0?<p className="muted">Nenhuma despesa neste mês.</p>:<div className="pie-layout">
      <div className="pie-chart-wrap">
        <svg className="pie-chart" viewBox="0 0 200 200" role="img" aria-label={`Gráfico de pizza das despesas de ${monthLabel(month)}`}>
          <circle cx="100" cy="100" r={radius} fill="none" stroke="var(--surface3)" strokeWidth="34"/>
          {segments.map(({item,index,length,offset:segOffset})=><circle key={item.name} cx="100" cy="100" r={radius} fill="none"
            stroke={pieColors[index%pieColors.length]} strokeWidth={selected===item.name?42:34}
            strokeDasharray={`${Math.max(length-2,0)} ${circumference-Math.max(length-2,0)}`}
            strokeDashoffset={-segOffset} transform="rotate(-90 100 100)"
            className="pie-segment" onClick={()=>toggle(item.name)}>
            <title>{item.name} · {money(item.amount)} · {item.share}%</title>
          </circle>)}
        </svg>
        <div className="pie-center"><small>Total do mês</small><strong>{money(report.expenses)}</strong></div>
      </div>
      <div className="pie-legend">
        {items.map((item,index)=>{
          const Icon=categoryIcons[item.name]||LayoutGrid;
          const open=selected===item.name;
          return <div className="pie-category" key={item.name}>
            <button type="button" className={`pie-category-head${open?' open':''}`} onClick={()=>toggle(item.name)}>
              <span className="pie-dot" style={{background:pieColors[index%pieColors.length]}}/>
              <Icon size={16}/>
              <span className="pie-category-name">{item.name}<small>{item.transactions.length} compra{item.transactions.length===1?'':'s'}</small></span>
              <span className="pie-category-value"><b>{money(item.amount)}</b><small>{item.share}%</small></span>
              <ChevronDown size={17} className={open?'treemap-chevron open':'treemap-chevron'}/>
            </button>
            {open&&<div className="pie-purchases">{item.transactions.map(t=><div className="pie-purchase" key={t.id}>
              <div className="tx-info"><b>{t.description}</b><small>{fmtDate(t.date)} · {t.payment}</small></div>
              <strong className="negative">{money(t.amount)}</strong>
            </div>)}</div>}
          </div>;
        })}
      </div>
    </div>}
  </section>;
}
function ReportBars({title,subtitle,items,empty}){
  const max=Math.max(...items.map(i=>i.amount),1);
  return <section className="panel">
    <div className="panel-heading"><div><h3>{title}</h3><p>{subtitle}</p></div></div>
    {items.length===0?<p className="muted">{empty}</p>:<div className="summary-bars">{items.map(item=><div key={item.name}>
      <div className="bar-label"><span>{item.name}</span><b>{money(item.amount)} · {item.share}%</b></div>
      <div className="track"><i className="expense-bar" style={{width:`${Math.max(2,item.amount/max*100)}%`}}/></div>
    </div>)}</div>}
  </section>;
}
function ReportsPage({data,cards,month,setMonth}){
  const report=reportOf(data,month);
  const maxDaily=Math.max(...report.daily.map(d=>d.amount),1);
  const deltaText=(label,d,invert=false)=>{
    if(d.percent===null) return `${label}: sem base em ${monthShort(report.comparison.previousMonth)} pra comparar`;
    const up=d.difference>0;
    const good=invert?!up:up;
    return `${label}: ${up?'▲':'▼'} ${Math.abs(d.percent)}% vs ${monthShort(report.comparison.previousMonth)} (${money(d.previous)})${d.difference===0?'':good?' · melhor':' · pior'}`;
  };
  const exportCsv=()=>{
    const cardName=id=>cards.find(c=>c.id===id)?.name||'';
    const esc=value=>`"${String(value??'').replaceAll('"','""')}"`;
    const rows=[['data','descricao','tipo','categoria','valor','forma','cartao'].join(';')];
    data.transactions.filter(t=>t.date?.slice(0,7)===month).sort((a,b)=>a.date.localeCompare(b.date))
      .forEach(t=>rows.push([t.date,esc(t.description),t.type==='income'?'receita':'despesa',esc(t.category),String(t.amount).replace('.',','),t.paymentMethod==='card'?'cartão':'conta',esc(cardName(t.cardId))].join(';')));
    data.payments.filter(pay=>pay.date?.slice(0,7)===month)
      .forEach(pay=>rows.push([pay.date,esc(`Pagamento de fatura ${cardName(pay.cardId)}`),'pagamento de fatura','Cartão de crédito',String(pay.amount).replace('.',','),'conta',esc(cardName(pay.cardId))].join(';')));
    const blob=new Blob(['\ufeff'+rows.join('\n')],{type:'text/csv;charset=utf-8'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`monetts-relatorio-${month}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  return <>
    <div className="section-row"><div><h2>Relatório de {monthLabel(month)}</h2><p className="muted">{report.transactionCount} lançamentos no mês · despesa é consumo; pagamento de fatura aparece separado, sem duplicar.</p></div>
      <div className="panel-actions"><input type="month" value={month} onChange={e=>setMonth(e.target.value)}/><button className="secondary-btn" onClick={exportCsv}>Exportar CSV</button></div></div>
    <section className="commitment-summary">
      <div className="stat-card"><span>Receitas</span><strong className="positive">{money(report.income)}</strong><small>{deltaText('Receitas',report.comparison.income)}</small></div>
      <div className="stat-card"><span>Despesas</span><strong className="negative">{money(report.expenses)}</strong><small>{deltaText('Despesas',report.comparison.expenses,true)}</small></div>
      <div className="stat-card"><span>Resultado</span><strong className={report.result>=0?'positive':'negative'}>{money(report.result)}</strong><small>{deltaText('Resultado',report.comparison.result)}</small></div>
      <div className="stat-card"><span>Média por dia</span><strong>{money(report.averageDailyExpense)}</strong><small>Faturas pagas no mês: {money(report.invoicePayments)}</small></div>
    </section>
    <CategoryPie report={report} month={month}/>
    <div className="panel-grid report-grid">
      <ReportBars title="Despesas por forma de pagamento" subtitle="Conta, cartões e vale separados" items={report.byPayment} empty="Nenhuma despesa neste mês."/>
      <ReportBars title="Recorrente, parcelas e avulsos" subtitle="Quanto já estava comprometido e quanto foi decisão do mês" items={report.byBucket} empty="Nenhuma despesa neste mês."/>
      <section className="panel">
        <div className="panel-heading"><div><h3>Maiores gastos</h3><p>Top 5 do mês</p></div></div>
        {report.topExpenses.length===0?<p className="muted">Nenhuma despesa neste mês.</p>:<div className="tx-list">{report.topExpenses.map(t=><div className="tx-row" key={t.id}>
          <div className="tx-info"><b>{t.description}</b><small>{fmtDate(t.date)} · {t.category} · {t.payment}</small></div>
          <strong className="negative">{money(t.amount)}</strong>
        </div>)}</div>}
      </section>
    </div>
    <section className="panel report-daily">
      <div className="panel-heading"><div><h3>Despesas dia a dia</h3><p>Passe o dedo ou o mouse numa barra pra ver o valor do dia.</p></div></div>
      <div className="daily-chart">{report.daily.map(d=><div className="daily-bar-wrap" key={d.date} title={`${fmtDate(d.date)} · ${money(d.amount)}`}>
        <i className="daily-bar" style={{height:`${d.amount>0?Math.max(4,d.amount/maxDaily*100):2}%`}}/>
        {(d.day===1||d.day%5===0)&&<small>{d.day}</small>}
      </div>)}</div>
    </section>
    <section className="panel report-daily">
      <div className="panel-heading"><div><h3>Próximos meses já comprometidos</h3><p>Contas, faturas e parcelas que já têm vencimento nos próximos 90 dias.</p></div></div>
      {report.committedNextMonths.length===0?<p className="muted">Nada comprometido nos próximos 90 dias.</p>:<div className="tx-list">{report.committedNextMonths.map(item=><div className="net-line report-committed" key={item.month}>
        <span style={{textTransform:'capitalize'}}>{monthLabel(item.month)}</span><b className="negative">{money(item.amount)}</b>
      </div>)}</div>}
    </section>
  </>;
}
function CardInvoices({card,transactions,payments,cards}){
  const [tab,setTab]=useState('next');
  const [selected,setSelected]=useState('');
  const invoices=invoicesOf(card,transactions,payments);
  const gross=transactions.filter(t=>t.cardId===card.id&&t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const paidAll=payments.filter(p=>p.cardId===card.id).reduce((s,p)=>s+p.amount,0);
  const debt=Math.max(0,gross-paidAll);
  const isNext=i=>(i.dueDate?i.dueDate>=today():i.month>=monthKey(new Date()));
  const list=tab==='next'?invoices.filter(isNext):invoices.filter(i=>!isNext(i)).reverse();
  const current=list.find(i=>i.month===selected)||(tab==='next'?list.find(i=>i.remaining>0.005)||list[0]:list[0]);
  const status=!current?'':current.remaining<=0.005&&(current.total>0||current.paid>0)?'Paga ✓':current.total===0&&current.paid===0?'Sem lançamentos':current.closingDate&&current.closingDate>today()?'Aberta — ainda não fechou':current.dueDate&&current.dueDate<today()?'Vencida':'Fechada — aguardando vencimento';
  return <div>
    <div className="card-filter-summary"><span>Em aberto (todas as faturas, incl. parcelas futuras) <b className="negative">{money(debt)}</b></span><span>Disponível <b>{money(Math.max(0,card.limit-debt))}</b> de {money(card.limit)}</span>{card.closingDay&&card.dueDay&&<span>Fecha dia {card.closingDay} · vence dia {card.dueDay}</span>}</div>
    <div className="segmented invoice-tabs"><button type="button" className={tab==='next'?'selected':''} onClick={()=>{setTab('next');setSelected('');}}>Próximas faturas</button><button type="button" className={tab==='past'?'selected':''} onClick={()=>{setTab('past');setSelected('');}}>Faturas anteriores</button></div>
    {list.length===0?<div className="empty-state">{tab==='next'?'Nenhuma fatura próxima neste cartão.':'Nenhuma fatura anterior neste cartão.'}</div>:<>
      <div className="invoice-chips">{list.map(i=><button type="button" key={i.month} title={`Falta pagar ${money(Math.max(0,i.remaining))} na fatura de ${monthLabel(i.month)}`} className={`invoice-chip ${current&&i.month===current.month?'selected':''}`} onClick={()=>setSelected(i.month)}>{monthShort(i.month)} · {money(Math.max(0,i.remaining))}{i.remaining<=0.005&&(i.total>0||i.paid>0)?' ✓':''}</button>)}</div>
      {current&&<><div className="invoice-head"><div><b>Fatura de {monthLabel(current.month)}</b><small>{current.closingDate?`Fecha ${fmtDate(current.closingDate)} · `:''}{current.dueDate?`Vence ${fmtDate(current.dueDate)} · `:''}{status}</small></div><div className="invoice-totals"><span>Total <b>{money(current.total)}</b></span>{current.paid>0&&<span>Pago <b className="positive">{money(current.paid)}</b></span>}<span>Falta <b className={current.remaining>0.005?'negative':'positive'}>{money(Math.max(0,current.remaining))}</b></span></div></div>
      <TransactionList grouped items={current.items} cards={cards} empty="Nenhum lançamento nesta fatura."/></>}
    </>}
  </div>;
}
function TransactionList({items,cards,empty='Nenhuma movimentação por aqui ainda.',grouped=false}){
  if(!items.length) return <div className="empty-state">{empty}</div>;
  const row=t=><div className="tx-row" key={t.id}><div className={`tx-icon ${t.type}`}>{t.type==='income'?<ArrowDownLeft size={18}/>:<ArrowUpRight size={18}/>}</div><div className="tx-info"><b>{t.description}</b><small>{t.category}{grouped?'':` · ${new Date(`${t.date}T12:00:00`).toLocaleDateString('pt-BR')}`}{t.cardId?` · ${cards.find(c=>c.id===t.cardId)?.name||'Cartão removido'}`:''}{t.installments>1?` · Parcela ${t.installment}/${t.installments}`:''}</small></div><strong className={t.type==='income'?'positive':'negative'}>{t.type==='income'?'+':'−'} {money(t.amount)}</strong></div>;
  if(!grouped) return <div className="tx-list">{items.map(row)}</div>;
  const groups=[]; items.forEach(t=>{const g=groups[groups.length-1]; if(g&&g.date===t.date) g.items.push(t); else groups.push({date:t.date,items:[t]});});
  return <div className="tx-list">{groups.map(g=>{const total=g.items.reduce((s,t)=>s+(t.type==='income'?t.amount:-t.amount),0);return <div key={g.date}><div className="tx-date-head"><span>{dateGroupLabel(g.date)}</span><b className={total>=0?'positive':'negative'}>{total>=0?'+':'−'} {money(Math.abs(total))}</b></div>{g.items.map(row)}</div>;})}</div>;
}
function Empty({title,text,action}){return <div className="empty-state large"><CreditCard size={30}/><h3>{title}</h3><p>{text}</p><button className="primary-btn" onClick={action}><Plus size={17}/> Adicionar cartão</button></div>}
function ModalShell({title,onClose,children}){return <div className="overlay" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><div className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose}><X size={19}/></button></div>{children}</div></div>}
function TransactionModal({cards,initialDate=today(),onClose,onSave}){const [type,setType]=useState('expense');const [description,setDescription]=useState('');const [amount,setAmount]=useState('');const [category,setCategory]=useState('Alimentação');const [date,setDate]=useState(initialDate);const [paymentMethod,setPaymentMethod]=useState('account');const [cardId,setCardId]=useState(cards[0]?.id||'');const [installments,setInstallments]=useState('1');return <ModalShell title="Nova movimentação" onClose={onClose}><form onSubmit={e=>{e.preventDefault();onSave({type,description,amount:Number(amount.replace(',','.')),category,date,paymentMethod,cardId,installments});}}><div className="segmented"><button type="button" className={type==='expense'?'selected':''} onClick={()=>setType('expense')}>Despesa</button><button type="button" className={type==='income'?'selected':''} onClick={()=>{setType('income');setPaymentMethod('account');}}>Receita</button></div><label className="field">Descrição<input required value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex.: Mercado"/></label><label className="field">Valor total (R$)<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0,00"/></label><div className="form-row"><label className="field">Categoria<select value={category} onChange={e=>setCategory(e.target.value)}>{['Moradia','Alimentação','Transporte','Saúde','Lazer','Compras','Salário','Investimentos','Outros'].map(x=><option key={x}>{x}</option>)}</select></label><label className="field">Data<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></div>{type==='expense'&&<><label className="field">Forma de pagamento<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}><option value="account">Conta principal</option><option value="card" disabled={!cards.length}>Cartão de crédito</option></select></label>{paymentMethod==='card'&&<><label className="field">Selecione o cartão<select required value={cardId} onChange={e=>setCardId(e.target.value)}>{cards.map(c=><option value={c.id} key={c.id}>{c.name} — limite {money(c.limit)}</option>)}</select></label><label className="field">Quantidade de parcelas<select value={installments} onChange={e=>setInstallments(e.target.value)}>{Array.from({length:24},(_,i)=><option value={i+1} key={i+1}>{i+1}x</option>)}</select></label><p className="hint">O valor total será dividido nas faturas mensais futuras. A primeira parcela entra no mês da compra.</p></>}</> }<div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancelar</button><button className="primary-btn" type="submit">Salvar movimentação</button></div></form></ModalShell>}
function RecurringBillModal({cards,initial,onClose,onSave}){
  const [description,setDescription]=useState(initial?.description||'');
  const [amount,setAmount]=useState(initial?.amount??'');
  const [frequency,setFrequency]=useState(initial?.frequency||'monthly');
  const [dueDay,setDueDay]=useState(initial?.dueDay??'');
  const [dueMonth,setDueMonth]=useState(initial?.dueMonth??'');
  const [dueDate,setDueDate]=useState(initial?.dueDate||today());
  const [variable,setVariable]=useState(Boolean(initial?.variable));
  const [category,setCategory]=useState(initial?.category||'Moradia');
  const [paymentMethod,setPaymentMethod]=useState(initial?.paymentMethod||'account');
  const [cardId,setCardId]=useState(initial?.cardId||cards.find(c=>c.type!=='benefit')?.id||cards[0]?.id||'');
  const [endMonth,setEndMonth]=useState(initial?.endMonth||'');
  const months=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  return <ModalShell title={initial?'Editar compromisso':'Novo compromisso'} onClose={onClose}>
    <form onSubmit={e=>{e.preventDefault();onSave({description,amount:Number(String(amount).replace(',','.')),frequency,dueDay,dueMonth,dueDate,variable,category,paymentMethod,cardId,endMonth});}}>
      <label className="field">Nome<input required value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex.: Aluguel, Internet, IPVA"/></label>
      <div className="form-row">
        <label className="field">{variable?'Valor estimado (R$)':'Valor (R$)'}<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0,00"/></label>
        <label className="field">Frequência<select value={frequency} onChange={e=>setFrequency(e.target.value)}><option value="monthly">Mensal</option><option value="yearly">Anual</option><option value="once">Único</option></select></label>
      </div>
      {frequency==='once'
        ? <label className="field">Data de vencimento<input required type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
        : <div className="form-row">
            <label className="field">Dia de vencimento<input required type="number" min="1" max="31" step="1" value={dueDay} onChange={e=>setDueDay(e.target.value)} placeholder="Ex.: 10"/></label>
            {frequency==='yearly'
              ? <label className="field">Mês de vencimento<select required value={dueMonth} onChange={e=>setDueMonth(e.target.value)}><option value="">Selecione</option>{months.map((name,i)=><option key={name} value={i+1}>{name}</option>)}</select></label>
              : <label className="field">Último mês (opcional)<input type="month" value={endMonth} onChange={e=>setEndMonth(e.target.value)}/></label>}
          </div>}
      {frequency==='yearly'&&<label className="field">Último ano/mês (opcional)<input type="month" value={endMonth} onChange={e=>setEndMonth(e.target.value)}/></label>}
      <label className="check-field"><input type="checkbox" checked={variable} onChange={e=>setVariable(e.target.checked)}/> Valor variável — confirmar o valor real ao pagar</label>
      <label className="field">Categoria<input value={category} onChange={e=>setCategory(e.target.value)} placeholder="Ex.: Moradia"/></label>
      <label className="field">Forma de pagamento<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}><option value="account">Conta (pix/débito/boleto)</option><option value="card">Cartão de crédito</option></select></label>
      {paymentMethod==='card'&&<label className="field">Cartão<select value={cardId} onChange={e=>setCardId(e.target.value)}>{cards.filter(c=>c.type!=='benefit').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <p className="hint">O compromisso entra na agenda junto com faturas e lançamentos futuros, sem duplicar. Ao marcar como pago, ele vira um lançamento normal no histórico.</p>
      <div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancelar</button><button className="primary-btn">{initial?'Salvar alterações':'Salvar compromisso'}</button></div>
    </form>
  </ModalShell>;
}
function PayCommitmentModal({bill,onClose,onSave}){
  const [amount,setAmount]=useState(bill.amount);
  const [date,setDate]=useState(today());
  return <ModalShell title={`Pagar ${bill.description}`} onClose={onClose}>
    <form onSubmit={e=>{e.preventDefault();onSave(Number(String(amount).replace(',','.')),date);}}>
      <div className="invoice-summary"><small>Vencimento {fmtDate(bill.dueDate)}{bill.overdue?' · atrasado':''}{bill.variable?' · valor estimado':''}</small><strong>{money(bill.amount)}</strong></div>
      <label className="field">Valor pago (R$)<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label className="field">Data do pagamento<input required type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
      <p className="hint">{bill.variable?'Confira o valor real da conta antes de confirmar. ':' '}O pagamento entra no histórico e este vencimento sai da agenda.</p>
      <div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancelar</button><button className="primary-btn">Confirmar pagamento</button></div>
    </form>
  </ModalShell>;
}
function CardModal({onClose,onSave}){const [name,setName]=useState('');const [limit,setLimit]=useState('');const [closingDay,setClosingDay]=useState('');const [dueDay,setDueDay]=useState('');return <ModalShell title="Adicionar cartão" onClose={onClose}><form onSubmit={e=>{e.preventDefault();onSave({name,limit,closingDay,dueDay});}}><label className="field">Nome do cartão<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Nubank"/></label><label className="field">Limite total (R$)<input required type="number" min="0.01" step="0.01" value={limit} onChange={e=>setLimit(e.target.value)} placeholder="0,00"/></label><label className="field">Dia de fechamento da fatura<input type="number" min="1" max="31" step="1" value={closingDay} onChange={e=>setClosingDay(e.target.value)} placeholder="Ex.: 21"/></label><label className="field">Dia de vencimento da fatura<input type="number" min="1" max="31" step="1" value={dueDay} onChange={e=>setDueDay(e.target.value)} placeholder="Ex.: 28"/></label><p className="hint">Não solicitamos número, validade, CVV ou outros dados do cartão.</p><div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancelar</button><button className="primary-btn">Salvar cartão</button></div></form></ModalShell>}
function PaymentModal({cards,transactions,payments,initialCard,initialInvoice,onClose,onSave}){
  const nextOpen=cardId=>{ const card=cards.find(c=>c.id===cardId); if(!card) return monthKey(new Date()); const inv=invoicesOf(card,transactions,payments); return (inv.find(i=>i.remaining>0.005&&(i.dueDate?i.dueDate>=today():true))||inv.find(i=>i.remaining>0.005)||{}).month||monthKey(new Date()); };
  const [cardId,setCardId]=useState(initialCard||cards[0]?.id||'');
  const [invoiceMonth,setInvoiceMonth]=useState(()=>initialInvoice||nextOpen(initialCard||cards[0]?.id||''));
  const [amount,setAmount]=useState(''); const [date,setDate]=useState(today());
  const card=cards.find(c=>c.id===cardId);
  const inv=card?invoicesOf(card,transactions,payments).find(i=>i.month===invoiceMonth):null;
  const due=Math.max(0,inv?inv.remaining:0);
  const dates=card?invoiceDates(card,invoiceMonth):{};
  return <ModalShell title="Registrar pagamento" onClose={onClose}><form onSubmit={e=>{e.preventDefault();onSave({cardId,invoiceMonth,amount:Number(amount),date});}}><label className="field">Cartão<select value={cardId} onChange={e=>{setCardId(e.target.value);setInvoiceMonth(nextOpen(e.target.value));}}>{cards.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label className="field">Fatura (mês do vencimento)<input type="month" value={invoiceMonth} onChange={e=>setInvoiceMonth(e.target.value)}/></label><div className="invoice-summary"><small>Fatura de {monthLabel(invoiceMonth)}{dates.dueDate?` · vence ${fmtDate(dates.dueDate)}`:''} — falta pagar</small><strong>{money(due)}</strong>{inv&&inv.paid>0&&<small>Total {money(inv.total)} · já pago {money(inv.paid)}</small>}</div><label className="field">Valor pago (R$)<input required type="number" min="0.01" max={due} step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0,00"/></label><label className="field">Data do pagamento<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><p className="hint">Compra feita depois do fechamento cai na fatura seguinte, e parcela futura já consome o limite. O pagamento sai da conta principal e reduz só a fatura selecionada; pagamento parcial mantém o restante em aberto.</p><div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancelar</button><button className="primary-btn" disabled={!due}>Confirmar pagamento</button></div></form></ModalShell>
}
