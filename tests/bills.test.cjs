const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
for (const file of ['index.html', 'app/src/main/assets/www/index.html']) {
 const html=fs.readFileSync(file,'utf8');
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 new vm.Script(script);
 const nodes={};
 const node=()=>({value:'all',options:[],innerHTML:'',style:{},dataset:{},classList:{add(){},remove(){},toggle(){}},addEventListener(){},setCustomValidity(message){this.validationMessage=message},setAttribute(){},querySelector(){return node()},closest(){return node()},querySelectorAll(){return []}});
 const context=vm.createContext({console,Date,Intl,Math,JSON,Number,String,Array,Object,Promise,Set,Uint8Array,TextEncoder,localStorage:{setItem(){},getItem(){return null}},document:{querySelector(s){return nodes[s]||(nodes[s]=node())},querySelectorAll(){return []},documentElement:node(),addEventListener(){}},window:{addEventListener(){}},navigator:{},confirm:()=>true,alert(){},setTimeout(){}});
 vm.runInContext(script.slice(script.indexOf("'use strict';"),script.lastIndexOf('load().then')),context);
 vm.runInContext(`
 user={data:seed()};db={users:[user]};D().activeBudgetMonth='2026-11';
 D().budgets=[];D().bills=[{id:'electric',name:'Electric',category:'Electricity',amount:85,frequency:'monthly',day:31,active:true}];
 syncBillBudgets();
 `,context);
 const run=s=>vm.runInContext(s,context);
 const beforeCharitableTest=run('JSON.stringify(D())');
 run("user.data=seed();D().categories.push({name:'Church',group:'Personal'},{name:'Giving',group:'Personal'});D().budgets=[{id:'gift',category:'Gifts',group:'Personal',amount:55},{id:'other',category:'Christmas',group:'Personal',amount:99}];D().monthlyArchives=[{budgets:[{category:'Giving / donations',group:'Personal',limit:100,actual:25}]}];migrateCharitableGiving()");
 assert.equal(run("groupOf('Gifts')"),'Charitable Giving');
 assert.equal(run("groupOf('Giving / donations')"),'Charitable Giving');
 assert.equal(run("groupOf('Church / charity')"),'Charitable Giving');
 assert.equal(run("groupOf('Church')"),'Charitable Giving');
 assert.equal(run("groupOf('Giving')"),'Charitable Giving');
 assert.equal(run("D().budgets[0].group"),'Charitable Giving');
 assert.equal(run("D().budgets[0].amount"),55);
 assert.equal(run("D().budgets[1].group"),'Personal');
 assert.equal(run("D().monthlyArchives[0].budgets[0].group"),'Charitable Giving');
 const charitableSnapshot=run('JSON.stringify(D())');run('migrateCharitableGiving()');assert.equal(run('JSON.stringify(D())'),charitableSnapshot);
 context.beforeCharitableTest=beforeCharitableTest;run('user.data=JSON.parse(beforeCharitableTest)');
 const setClock=(y,m,d)=>{context.Date=class extends Date {constructor(...args){super(...(args.length?args:[y,m-1,d,12]))}static now(){return new Date(y,m-1,d,12).getTime()}}};
 setClock(2026,11,7);
 assert.equal(run('budgets().length'),1);
 assert.equal(run("billAmount(bills()[0],'2026-11-30')"),85);
 assert.equal(run("billAmount(bills()[0],'2026-12-31')"),0);
 assert.equal(run("billDueItems(2026,10)[0].date"),'2026-11-30');
 run("paymentSheet('electric','2026-11-30')");
 assert.ok(nodes['#modal'].innerHTML.includes('Record payment'));
 assert.equal(run('expenses().length'),0);
 run("$('#modal form').onsubmit({preventDefault(){}});markBillPaid('electric','2026-11-30')");
 assert.equal(run('expenses().length'),1);
 assert.equal(run('expenses()[0].date'),'2026-11-07');
 assert.equal(run('expenses()[0].billDueDate'),'2026-11-30');
 assert.equal(run('coverage()[0].over'),0);
 assert.equal(run("limit(budgets()[0],'month',monthDate('2026-12'))"),0);
 setClock(2026,12,7);
 run("bills()[0].monthlyAmounts['2026-12']=112.34;syncBillBudgets();markBillPaid('electric','2026-12-31')");
 assert.equal(run('expenses()[1].amount'),112.34);
 assert.equal(run('coverage()[1].over'),0);
 assert.equal(run("limit(budgets()[0],'month',monthDate('2026-11'))"),85);
 run("archives().push(snapshotMonth('2026-11'))");
 const saved=run('JSON.stringify(archives()[0])');
 run("bills()[0].monthlyAmounts['2027-01']=50;syncBillBudgets()");
 assert.equal(run('JSON.stringify(archives()[0])'),saved);
 run("summaryMonth='2026-11';renderBudgets()");
 assert.match(nodes['#budgetMonthHeading'].textContent,/archived budget/);
 assert.ok(!nodes['#budgetRows'].innerHTML.includes('data-edit-budget'));
 run("summaryMonth='current';renderBudgets()");
 assert.match(nodes['#budgetMonthHeading'].textContent,/Budget for/);
 assert.ok(html.indexOf('id="summaryMonthSelect"')>html.indexOf('id="budgetRows"'));
 setClock(2027,2,3);
 // A new month cannot silently record a zero-dollar payment.
 const before=run('expenses().length');
 run("markBillPaid('electric','2027-02-28')");
 assert.equal(run('expenses().length'),before);
 assert.match(nodes['#modal'].innerHTML,/Set Electric/);
 nodes['#monthlyBillAmount']={value:'99.25'};
 run("$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run("billAmount(bills()[0],'2027-02-28')"),99.25);
 assert.equal(run("limit(budgets()[0],'month',monthDate('2027-02'))"),99.25);
 run("markBillPaid('electric','2027-02-28')");
 assert.equal(run('expenses().length'),before+1);
 assert.equal(run('coverage().slice(-1)[0].over'),0);
 setClock(2026,11,7);
 // A legacy bill linked to an existing plan reuses that line.
 run("user.data=seed();D().activeBudgetMonth='2026-11';var existing=budgets()[0];D().bills=[{id:'linked',name:'Linked bill',category:existing.category,budgetId:existing.id,amount:40,frequency:'yearly',month:11,day:15}];var count=budgets().length;syncBillBudgets()");
 assert.equal(run('budgets().length'),run('count'));
 assert.equal(run('billDueItems(2026,11).length'),0);
 assert.equal(run("billDueItems(2027,10)[0].amount"),0);

 // Budget horizons include shorter cadences, never longer ones (including $0 lines).
 run("user.data=seed();D().activeBudgetMonth='2026-11';D().bills=[];D().budgets=['weekly','monthly','annual'].map(function(c,i){return {id:c,name:c+' test line',category:'Groceries',group:'Food',cadence:c,amount:(i+1)*100,active:true,history:[{from:'2026-01-01',cadence:c,amount:(i+1)*100}]}});D().budgets.push({id:'zero',name:'Zero yearly line',category:'Groceries',group:'Food',cadence:'annual',amount:0,active:true});$('#budgetSearch').value='';$('#budgetCadence').value='all';$('#budgetStatus').value='all';summaryMonth='current'");
 for(const [horizon,expected] of [['week',['weekly']],['month',['weekly','monthly']],['year',['weekly','monthly','annual']]]){
  run(`bp='${horizon}';renderBudgets()`);
  const rows=nodes['#budgetRows'].innerHTML;
  for(const cadence of ['weekly','monthly','annual'])assert.equal(rows.includes(cadence+' test line'),expected.includes(cadence),horizon+': '+cadence);
  assert.equal(rows.includes('Zero yearly line'),false);
 }
 assert.equal(run("limit(item('monthly'),'week',monthDate('2026-11'))"),0);
 assert.equal(run("limit(item('annual'),'week',monthDate('2026-11'))"),0);
 assert.equal(run("limit(item('annual'),'month',monthDate('2026-11'))"),0);
 assert.equal(run("limit(item('weekly'),'month',monthDate('2026-11'))"),500);
 assert.equal(run("limit(item('monthly'),'month',monthDate('2026-11'))"),200);
 assert.ok(Math.abs(run("limit(item('monthly'),'year',monthDate('2026-11'))")-2200)<0.001);
 assert.ok(Math.abs(run("limit(item('annual'),'year',monthDate('2026-11'))")-300)<0.001);
 assert.equal(run("budgetTotal('week')"),100);
 assert.equal(run("budgetTotal('month')"),700);


 // Cadence filter narrows the selected horizon and works with search/status.
 for(const cadence of ['all','weekly','monthly','annual']){
  run(`bp='year';$('#budgetCadence').value='${cadence}';renderBudgets()`);
  const rows=nodes['#budgetRows'].innerHTML;
  for(const candidate of ['weekly','monthly','annual'])assert.equal(rows.includes(candidate+' test line'),cadence==='all'||cadence===candidate);
 }
 run("bp='month';$('#budgetCadence').value='annual';renderBudgets()");
 assert.ok(nodes['#budgetRows'].innerHTML.includes('No matching budget lines'));
 run("$('#budgetCadence').value='monthly';filters()");
 assert.equal(nodes['#budgetCadence'].value,'monthly');
 run("bp='year';$('#budgetSearch').value='no match';renderBudgets()");
 assert.ok(nodes['#budgetRows'].innerHTML.includes('No matching budget lines'));
 run("$('#budgetSearch').value='';$('#budgetCadence').value='all'");
 // Calendar-only exception: due this week at full price; yearly is entered amounts YTD.
 context.Date=class extends Date {constructor(...args){super(...(args.length?args:[2026,10,4,12]))}static now(){return new Date(2026,10,4,12).getTime()}};
 run("user.data=seed();D().activeBudgetMonth='2026-11';D().budgets=[];D().bills=[{id:'variable',name:'Variable utility',category:'Electricity',frequency:'monthly',day:6,active:true,monthlyAmounts:{'2025-12':999,'2026-01':80.25,'2026-10':90.50,'2026-11':110.75,'2026-12':500,'2027-01':999}}];syncBillBudgets();var billLine=budgets()[0];bp='week';renderBudgets()");
 assert.ok(nodes['#budgetRows'].innerHTML.includes('Variable utility'));
 assert.ok(nodes['#budgetRows'].innerHTML.includes('$110.75'));
 assert.equal(run("limit(billLine,'week')"),110.75);
 assert.equal(run("limit(billLine,'month')"),110.75);
 assert.equal(run("limit(billLine,'year')"),281.50);
 assert.equal(run("budgetTotal('year')"),281.50);
 run("bp='month';renderBudgets()");
 assert.ok(nodes['#budgetRows'].innerHTML.includes('$110.75'));
 run("bp='year';renderBudgets()");
 assert.ok(nodes['#budgetRows'].innerHTML.includes('$281.50'));
 run("bills()[0].day=20;bp='week';renderBudgets()");
 assert.ok(!nodes['#budgetRows'].innerHTML.includes('Variable utility'));
 assert.equal(run("budgetTotal('week')"),0);
 // A week spanning months uses the due occurrence's month, including next year.
 run("bills()[0].day=1;billLine.billAmounts={'2026-11':12,'2026-12':22,'2027-01':33}");
 assert.equal(run("limit(billLine,'week',new Date(2026,10,30,12))"),22);
 assert.equal(run("limit(billLine,'week',new Date(2026,11,31,12))"),33);
 assert.equal(run("limit(billLine,'year',new Date(2027,0,2,12))"),33);
 // Due day 31 clamps to February's last day, preserving the full amount.
 run("bills()[0].day=31;billLine.billAmounts={'2028-02':47.25}");
 assert.equal(run("limit(billLine,'week',new Date(2028,1,29,12))"),47.25);
 // Unused $0 bills can be revealed; the yearly total does not invent amounts.
 run("bills()[0].day=6;bills()[0].monthlyAmounts={};syncBillBudgets();bp='week';renderBudgets()");
 assert.ok(!nodes['#budgetRows'].innerHTML.includes('Variable utility'));
 run("$('#budgetShowZero').checked=true;renderBudgets()");
 assert.ok(nodes['#budgetRows'].innerHTML.includes('Variable utility'));
 run("$('#budgetShowZero').checked=false");
 assert.equal(run("limit(billLine,'week')"),0);
 assert.equal(run("limit(billLine,'year')"),0);

 // Sunday the first belongs to the current week, including its recorded payment.
 run("bills()[0].day=1;bills()[0].monthlyAmounts={'2026-11':125};syncBillBudgets();D().transactions=[{id:'sunday-payment',billId:'variable',budgetId:billLine.id,date:'2026-11-01',amount:125}];bp='week';renderBudgets()");
 assert.equal(run('weekBounds().start'),'2026-11-01');
 assert.equal(run('weekBounds().end'),'2026-11-07');
 assert.ok(nodes['#budgetRows'].innerHTML.includes('Variable utility'));
 assert.equal(run("limit(billLine,'week')"),125);
 assert.equal(run("totalLine(billLine.id,'week')"),125);
 assert.equal(run("inPeriod('2026-10-31','week')"),false);
 assert.equal(run("startKey('2026-11-01','weekly')"),'2026-11-01');
 assert.equal(run("startKey('2026-11-07','weekly')"),'2026-11-01');
 assert.equal(run("startKey('2026-11-08','weekly')"),'2026-11-08');
 assert.equal(run("limit(billLine,'week',new Date(2026,10,8,12))"),0);
 run('renderCalendar()');
 assert.ok(nodes['#billCalendar'].innerHTML.startsWith('<div class="calendar-head">Sun</div>'));

 // MTD cash uses the current calendar month through today, independent of weekly view/active budget.
 run("D().activeBudgetMonth='2026-10';D().transactions=[{id:'mtd1',date:'2026-11-01',amount:125},{id:'mtd2',date:'2026-11-04',amount:75},{id:'old',date:'2026-10-31',amount:999},{id:'future',date:'2026-11-05',amount:888}];D().incomes=[{id:'pay',source:'Pay',date:'2026-11-02',amount:1000},{id:'oldpay',date:'2026-10-31',amount:777},{id:'futurepay',date:'2026-11-05',amount:666}];period='week';renderOverview()");
 assert.equal(run('monthToDateTotal(expenses())'),200);
 assert.equal(run('monthToDateTotal(income())'),1000);
 assert.ok(nodes['#overviewStats'].innerHTML.includes('MTD Net Cash'));
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<strong>$577.00</strong>'));
 assert.ok(!nodes['#overviewStats'].innerHTML.includes(' spending = '));
 run("D().incomes=[];renderOverview()");
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<strong>-$200.00</strong>'));


 // Last month's income funds this month; YTD aligns Dec-Oct funding with Jan-Nov spending.
 run("D().incomes=[{date:'2025-11-30',amount:9000},{date:'2025-12-31',amount:1000},{date:'2026-01-31',amount:800},{date:'2026-10-01',amount:600},{date:'2026-10-31',amount:50},{date:'2026-11-01',amount:7000},{date:'2026-12-01',amount:8000}];D().transactions=[{date:'2025-12-31',amount:9999},{date:'2026-01-01',amount:700},{date:'2026-02-28',amount:750},{date:'2026-11-01',amount:200},{date:'2026-11-04',amount:25},{date:'2026-11-05',amount:999},{date:'2026-12-01',amount:999}];renderOverview();renderSlush()");
 assert.equal(run('cashTotals().monthIncome'),650);
 assert.equal(run('cashTotals().monthSpending'),225);
 assert.equal(run('cashTotals().ytdIncome'),2450);
 assert.equal(run('cashTotals().ytdSpending'),1675);
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<strong>$425.00</strong>'));
 assert.ok(nodes['#slushStats'].innerHTML.includes('YTD slush balance'));
 assert.ok(nodes['#slushStats'].innerHTML.includes('<strong>$775.00</strong>'));
 // January uses December income and no previous-year expenses or accumulated balance.
 assert.equal(run('cashTotals(new Date(2026,0,1,12)).monthIncome'),1000);
 assert.equal(run('cashTotals(new Date(2026,0,1,12)).ytdIncome'),1000);
 assert.equal(run('cashTotals(new Date(2026,0,1,12)).ytdSpending'),700);
 // Missing income and deficits stay visible; no double deduction for coverage.
 run("D().incomes=[];renderSlush()");
 assert.ok(nodes['#slushStats'].innerHTML.includes('<strong>-$1,675.00</strong>'));
 run("D().transactions=[];renderSlush()");
 assert.ok(nodes['#slushStats'].innerHTML.includes('<strong>$0.00</strong>'));
 // YTD allocations follow historical changes, with no future periods or backfilled creation dates.
 run("D().bills=[];D().budgets=[{id:'changingWeekly',name:'Weekly groceries',cadence:'weekly',amount:200,history:[{from:'2026-01-01',cadence:'weekly',amount:100},{from:'2026-01-11',cadence:'weekly',amount:150},{from:'2026-02-01',cadence:'weekly',amount:200}]},{id:'changingMonthly',name:'Monthly gas',cadence:'monthly',amount:90,history:[{from:'2026-01-01',cadence:'monthly',amount:40},{from:'2026-02-01',cadence:'monthly',amount:60},{from:'2026-12-01',cadence:'monthly',amount:90}]},{id:'newMonthly',name:'New monthly',cadence:'monthly',amount:25,history:[{from:'2026-11-01',cadence:'monthly',amount:25}]}]");
 assert.equal(run("limit(item('changingWeekly'),'year',new Date(2026,0,12,12))"),350);
 assert.equal(run("limit(item('changingMonthly'),'year',new Date(2026,1,15,12))"),100);
 assert.equal(run("limit(item('changingMonthly'),'year')"),640);
 assert.equal(run("limit(item('newMonthly'),'year')"),25);
 assert.equal(run("limit(item('newMonthly'),'year',new Date(2026,9,31,12))"),0);
 // Annual overview includes all annual lines and only YTD spending, with the same status bars.
 run("D().budgets=D().budgets.concat(Array.from({length:10},function(_,i){return {id:'annual'+i,name:'Annual item '+i,cadence:'annual',amount:100,history:[{from:'2026-01-01',cadence:'annual',amount:100}]}}));D().transactions=[{id:'annualspent',title:'Annual spend',date:'2026-11-01',budgetId:'annual0',amount:120},{id:'futurespent',date:'2026-12-01',budgetId:'annual1',amount:55},{id:'oldspent',date:'2025-12-01',budgetId:'annual1',amount:66}];period='year';renderOverview()");
 assert.ok(!nodes['#pulse'].innerHTML.includes('Weekly groceries'));
 assert.ok(!nodes['#pulse'].innerHTML.includes('Monthly gas'));
 assert.ok(nodes['#pulse'].innerHTML.includes('Annual item 9'));
 assert.ok(nodes['#pulse'].innerHTML.includes('Over $20.00'));
 assert.ok(!html.includes('annualStats'));
 assert.ok(!html.includes('annualPulse'));
 assert.ok(html.indexOf('<h3>Quick actions</h3>')<html.indexOf('id="recent"'));
 run("D().budgets=[];renderOverview()");
 assert.ok(nodes['#pulse'].innerHTML.includes('No annual budget items yet'));

 // Summary remaining cards use their own current horizons, and coverage is always YTD.
 run("user.data=seed();D().activeBudgetMonth='2026-10';D().budgets=[{id:'w',name:'Weekly',cadence:'weekly',amount:100,history:[{from:'2026-01-01',cadence:'weekly',amount:100}]},{id:'m',name:'Monthly',cadence:'monthly',amount:200,history:[{from:'2026-01-01',cadence:'monthly',amount:200}]}];D().bills=[{id:'due',name:'Due bill',category:'Electricity',frequency:'monthly',day:6,monthlyAmounts:{'2026-11':100},active:true}];syncBillBudgets();D().transactions=[{id:'priorYear',date:'2025-12-31',amount:20},{id:'priorWeek',date:'2026-01-03',amount:30},{id:'current',budgetId:'w',date:'2026-11-02',amount:60},{id:'future',date:'2026-11-05',amount:1000}];period='week';renderOverview()");
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<label>Yearly Spend Remaining</label>'));
 assert.ok(!nodes['#overviewStats'].innerHTML.includes('Weekly Spend Remaining'));
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<label>Monthly Spend Remaining</label><strong>$740.00</strong>'));
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<label>Slush Coverage</label><strong>$30.00</strong>'));
 const summaryCards=nodes['#overviewStats'].innerHTML;
 run("period='year';renderOverview()");
 assert.equal(nodes['#overviewStats'].innerHTML,summaryCards);
 run("D().transactions.push({id:'overspend',budgetId:'w',date:'2026-11-03',amount:1000});renderOverview()");
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<label>Monthly Spend Remaining</label><strong>$700.00</strong>'));
 assert.ok(!nodes['#overviewStats'].innerHTML.includes('Over plan by $260.00'));

 // Summary uses monthly and yearly YTD allocations, with per-line caps and no slush deduction.
 setClock(2026,11,4);
 run("user.data=seed();D().activeBudgetMonth='2026-11';D().budgets=[{id:'monthly',name:'Monthly gas',category:'Fuel',cadence:'monthly',amount:500,history:[{from:'2026-01-01',cadence:'monthly',amount:200},{from:'2026-11-01',cadence:'monthly',amount:300},{from:'2026-12-01',cadence:'monthly',amount:500}]},{id:'reserve',name:'Monthly reserve',cadence:'monthly',recurrence:'one-time',budgetDate:'2026-11-04',amount:200,history:[{from:'2026-11-01',cadence:'monthly',recurrence:'one-time',budgetDate:'2026-11-04',amount:200}]},{id:'annual',name:'Annual repair',category:'Car repair',cadence:'annual',amount:1200,history:[{from:'2026-01-01',cadence:'annual',amount:1200}]}];D().bills=[{id:'utility',name:'Calendar utility',category:'Electricity',frequency:'monthly',day:6,monthlyAmounts:{'2026-11':80}}];syncBillBudgets();var utilityLine=budgets().find(function(b){return b.billId==='utility'});D().transactions=[{id:'jan',budgetId:'monthly',date:'2026-01-02',amount:100},{id:'month1',budgetId:'monthly',date:'2026-11-02',amount:150},{id:'month2',budgetId:'monthly',date:'2026-11-03',amount:200},{id:'annual-spend',budgetId:'annual',date:'2026-11-02',amount:50},{id:'bill',budgetId:utilityLine.id,billId:'utility',date:'2026-11-04',amount:80},{id:'unbudgeted',date:'2026-11-04',amount:500},{id:'future',budgetId:'annual',date:'2026-11-05',amount:999}];period='month';renderOverview()");
 assert.equal(run('monthlySummaryTotals().plan'),580);
 assert.equal(run('monthlySummaryTotals().spending'),380);
 assert.equal(run('yearlySummaryTotals().plan'),3780);
 assert.equal(run('yearlySummaryTotals().spending'),530);
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<label>Monthly Spend Remaining</label><strong>$200.00</strong>'));
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<label>Yearly Spend Remaining</label><strong>$3,250.00</strong>'));
 assert.ok(nodes['#pulse'].innerHTML.includes('Monthly gas'));
 assert.ok(!nodes['#pulse'].innerHTML.includes('Calendar utility'));
 assert.ok(!html.includes('data-period="week"'));
 assert.ok(!html.includes('<option value="weekly"'));
 assert.equal(run("seed().budgets.some(function(line){return line.cadence==='weekly'})"),false);
 assert.equal(run("seed().budgets.some(function(line){return line.history.some(function(h){return h.cadence==='weekly'})})"),false);
 run("period='year';renderOverview()");assert.ok(nodes['#pulse'].innerHTML.includes('Annual repair'));assert.ok(!nodes['#pulse'].innerHTML.includes('Monthly gas'));
 run("D().transactions.push({id:'annual-over',budgetId:'annual',date:'2026-11-04',amount:1300})");
 assert.equal(run('yearlySummaryTotals().spending'),1680);
 assert.equal(run('yearlySummaryTotals().plan-yearlySummaryTotals().spending'),2100);
 // Coming up includes tomorrow through day seven, never today, past dates or day eight.
 run("D().bills=[3,4,5,11,12].map(function(day){return {id:'day'+day,name:'Due day '+day,day:day,frequency:'monthly',active:true,monthlyAmounts:{'2026-11':10}}});renderWeekBills()");
 assert.equal(run('upcomingBillItems().map(function(x){return x.date}).join(",")'),'2026-11-05,2026-11-11');
 assert.ok(nodes['#weekBills'].innerHTML.includes('Due day 5'));
 assert.ok(nodes['#weekBills'].innerHTML.includes('Due day 11'));
 assert.ok(!nodes['#weekBills'].innerHTML.includes('Due day 4'));
 assert.ok(!nodes['#weekBills'].innerHTML.includes('Due day 3'));
 assert.ok(!nodes['#weekBills'].innerHTML.includes('Due day 12'));
 run("D().bills=[{id:'dec',name:'December',day:31,frequency:'monthly',active:true},{id:'jan',name:'January',day:4,month:1,frequency:'yearly',active:true},{id:'late',name:'Too late',day:5,month:1,frequency:'yearly',active:true}]");
 assert.equal(run('upcomingBillItems(new Date(2026,11,28,12)).map(function(x){return x.date}).join(",")'),'2026-12-31,2027-01-04');
 // Overdue occurrences stay visible across months and clear individually when paid.
 run("D().bills=[{id:'overdue',name:'Past utility',day:2,startDate:'2026-10-02',monthlyAmounts:{'2026-10':40,'2026-11':25}},{id:'paid',name:'Paid utility',day:2,startDate:'2026-11-02',paid:{'2026-11-02':true}},{id:'today',name:'Due today',day:4,startDate:'2026-11-04'},{id:'future',name:'Future utility',day:2,startDate:'2026-12-02'},{id:'inactive',name:'Inactive utility',day:2,startDate:'2026-11-02',active:false},{id:'legacy',name:'Legacy utility',day:1}];billMonth=new Date(2026,11,1,12);renderWeekBills();renderCalendar()");
 assert.equal(run("overdueBillItems().map(function(x){return x.b.id+':'+x.date}).join(',')"),'overdue:2026-10-02,legacy:2026-11-01,overdue:2026-11-02');
 assert.ok(nodes['#overviewOverdueBills'].innerHTML.includes('Past utility'));
 assert.ok(!nodes['#weekBills'].innerHTML.includes('Past utility'));
 assert.ok(nodes['#overdueBillList'].innerHTML.includes('data-pay-bill="overdue" data-date="2026-10-02"'));
 run("billMonth=new Date(2026,10,1,12);renderCalendar();openBillDay('2026-11-02')");
 assert.ok(nodes['#billCalendar'].innerHTML.includes('1 overdue'));
 assert.ok(nodes['#modal'].innerHTML.includes('>Overdue</span>'));
 run("var savedExpenses=D().transactions.slice();markBillPaid('overdue','2026-10-02');renderWeekBills();renderCalendar()");
 assert.ok(!nodes['#overdueBillList'].innerHTML.includes('data-pay-bill="overdue" data-date="2026-10-02"'));
 assert.ok(nodes['#overdueBillList'].innerHTML.includes('data-pay-bill="overdue" data-date="2026-11-02"'));
 run('D().transactions=savedExpenses;closeModal()');
 run('D().bills=[];renderWeekBills()');
 assert.ok(nodes['#weekBills'].innerHTML.includes('No bills due in the next 7 days.'));

 // Focus toggle strictly matches the native cadence and never rolls up calendar bills.
 run("D().budgets=[{id:'fw',name:'Weekly only',cadence:'weekly',amount:100,history:[{from:'2026-01-01',cadence:'weekly',amount:100}]},{id:'fm',name:'Monthly only',cadence:'monthly',amount:200,history:[{from:'2026-01-01',cadence:'monthly',amount:200}]},{id:'fa',name:'Annual only',cadence:'annual',amount:300,history:[{from:'2026-01-01',cadence:'annual',amount:300}]}];D().bills=[{id:'fc',name:'Calendar monthly',category:'Electricity',frequency:'monthly',day:6,monthlyAmounts:{'2026-01':80,'2026-11':120},active:true}];D().transactions=[];syncBillBudgets()");
 const labels={week:'Weekly only',month:'Monthly only',year:'Annual only'};
 for(const selected of ['month','year']){
  run(`$('#focusPeriods').onclick({target:{closest(){return {dataset:{period:'${selected}'}}}}})`);
  assert.equal(nodes['#overviewHeading'].textContent,'Your '+selected+', in focus');
  for(const [key,label] of Object.entries(labels))assert.equal(nodes['#pulse'].innerHTML.includes(label),key===selected);
  assert.equal(nodes['#pulse'].innerHTML.includes('Calendar monthly'),false);
  assert.ok(nodes['#pulse'].innerHTML.includes({week:'$100.00',month:'$200.00',year:'$300.00'}[selected]));
  if(selected==='month')assert.ok(!nodes['#pulse'].innerHTML.includes('$120.00'));
 }

 // Paid-early calendar transactions use scheduled due dates, but are already spent.
 run("D().budgets=[];D().bills=[{id:'electricPaid',name:'Electric paid early',category:'Electricity',frequency:'monthly',day:20,active:true,monthlyAmounts:{'2026-11':85},paid:{'2026-11-20':true}},{id:'internetPaid',name:'Internet paid early',category:'Internet',frequency:'monthly',day:25,active:true,monthlyAmounts:{'2026-11':75},paid:{'2026-11-25':true}}];D().transactions=[{id:'pe',billId:'electricPaid',date:'2026-11-20',amount:85},{id:'pi',billId:'internetPaid',date:'2026-11-25',amount:75}];syncBillBudgets();period='month';renderOverview()");
 assert.equal(run("focusSpending(budgets().find(function(b){return b.billId==='electricPaid'}),'month')"),85);
 assert.equal(run("focusSpending(budgets().find(function(b){return b.billId==='internetPaid'}),'month')"),75);
 assert.ok(!nodes['#pulse'].innerHTML.includes('Electric paid early'));
 assert.ok(!nodes['#pulse'].innerHTML.includes('Internet paid early'));
 assert.ok(nodes['#pulse'].innerHTML.includes('No monthly budget items yet'));
 // Linked transaction and bill IDs identify one expense, never two copies.
 run("syncBillBudgets();renderOverview()");
 assert.equal(run("focusSpending(budgets()[0],'month')"),85);
 run("bills()[0].paid={};renderOverview()");
 assert.equal(run("focusSpending(budgets()[0],'month')"),0);
 run("D().transactions[0].date='2026-10-20';bills()[0].paid={'2026-10-20':true};renderOverview()");
 assert.equal(run("focusSpending(budgets()[0],'month')"),0);

 // Payment dates are the day of marking paid, for early and late bills and next-year dues.
 run("user.data=seed();D().budgets=[];D().bills=[{id:'early',name:'Early bill',category:'Electricity',frequency:'monthly',day:20,monthlyAmounts:{'2026-11':85}},{id:'late',name:'Late bill',category:'Internet',frequency:'monthly',day:1,monthlyAmounts:{'2026-11':75}},{id:'nextYear',name:'Next year bill',category:'Electricity',frequency:'yearly',month:1,day:1,monthlyAmounts:{'2027-01':25}}];markBillPaid('early','2026-11-20');markBillPaid('late','2026-11-01');markBillPaid('nextYear','2027-01-01')");
 assert.equal(run('expenses().map(function(t){return t.date}).join(",")'),'2026-11-04,2026-11-04,2026-11-04');
 assert.equal(run('expenses().map(function(t){return t.billDueDate}).join(",")'),'2026-11-20,2026-11-01,2027-01-01');
 assert.equal(run("sum(expenses(),'year')"),185);
 assert.equal(run("sum(expenses(),'all')"),185);
 run("markBillPaid('early','2026-11-20');markBillPaid('early','2026-11-21');markBillPaid('nextYear','2027-01-01')");
 assert.equal(run('expenses().length'),3);
 assert.equal(run("bills()[0].paid['2026-11-20']"),true);
 run("lp='year';renderLedger()");
 assert.ok(nodes['#ledgerRows'].innerHTML.includes('2026-11-04'));
 assert.ok(!nodes['#ledgerRows'].innerHTML.includes('<td>2027-01-01</td>'));
 const yearStats=nodes['#ledgerStats'].innerHTML.replaceAll('This Year','PERIOD');
 run("lp='all';renderLedger()");
 assert.equal(nodes['#ledgerStats'].innerHTML.replaceAll('All time','PERIOD'),yearStats);

 // Ledger This Year includes future dates within the year, with matching rows and coverage.
 run("D().transactions=[{id:'jan',title:'January',date:'2026-01-01',amount:10},{id:'dec',title:'December',date:'2026-12-31',amount:20}];D().incomes=[{id:'pay',source:'Future pay',date:'2026-12-31',amount:100}];$('#ledgerType').value='all';lp='year';renderLedger()");
 assert.ok(nodes['#ledgerRows'].innerHTML.includes('December'));
 assert.ok(nodes['#ledgerRows'].innerHTML.includes('Future pay'));
 assert.ok(nodes['#ledgerStats'].innerHTML.includes('<strong>$30.00</strong>'));
 assert.ok(nodes['#ledgerStats'].innerHTML.includes('<strong>$100.00</strong>'));
 assert.equal(nodes['#ledgerChartPeriod'].textContent,'This Year');
 assert.equal((nodes['#ledgerBars'].innerHTML.match(/class="barcol"/g)||[]).length,12);
 const thisYearCards=nodes['#ledgerStats'].innerHTML.replaceAll('This Year','PERIOD');
 run("lp='all';renderLedger()");
 assert.equal(nodes['#ledgerStats'].innerHTML.replaceAll('All time','PERIOD'),thisYearCards);
 run("D().transactions.push({id:'old',title:'Previous year',date:'2025-12-31',amount:999},{id:'next',title:'Next year',date:'2027-01-01',amount:888});lp='year';renderLedger()");
 assert.ok(!nodes['#ledgerRows'].innerHTML.includes('Previous year'));
 assert.ok(!nodes['#ledgerRows'].innerHTML.includes('Next year'));
 // Spending breakdowns share Ledger's full-year period and count actual outflows once.
 const beforeBreakdowns=run('JSON.stringify(D())');
 run("user.data=seed();D().transactions=[{id:'food1',date:'2026-01-01',category:'Groceries',group:'Food',amount:25},{id:'food2',date:'2026-12-31',category:'Groceries',amount:75},{id:'bill',billId:'paid',date:'2026-11-01',category:'Electricity',amount:50},{id:'gift',date:'2026-11-01',category:'Gifts',group:'Personal',amount:20},{id:'unknown',date:'2026-11-01',category:'Custom category',group:'Custom group',amount:10},{id:'missing',date:'2026-11-01',amount:5},{id:'old',date:'2025-12-31',category:'Groceries',amount:1000}];D().incomes=[{id:'pay',date:'2026-11-01',source:'Paycheck',amount:5000}];$('#ledgerType').value='income';lp='year';renderLedger()");
 assert.equal(run("JSON.stringify(ledgerSpendingBreakdown(expenses().filter(function(t){return inLedgerPeriod(t.date,'year')}),'category')[0])"),JSON.stringify({name:'Groceries',amount:100}));
 assert.ok(nodes['#ledgerCategorySpending'].innerHTML.includes('$100.00'));
 assert.ok(nodes['#ledgerCategorySpending'].innerHTML.includes('54.1% of spending'));
 assert.ok(nodes['#ledgerGroupSpending'].innerHTML.includes('Charitable Giving'));
 assert.ok(nodes['#ledgerGroupSpending'].innerHTML.includes('Custom group'));
 assert.ok(nodes['#ledgerGroupSpending'].innerHTML.includes('Other'));
 assert.ok(nodes['#ledgerCategorySpending'].innerHTML.includes('Uncategorized'));
 assert.ok(!nodes['#ledgerCategorySpending'].innerHTML.includes('$1,100.00'));
 assert.equal(run("ledgerSpendingBreakdown(expenses().filter(function(t){return inLedgerPeriod(t.date,'year')}),'group').reduce(function(sum,row){return sum+row.amount},0)"),185);
 run("lp='all';renderLedger()");assert.ok(nodes['#ledgerCategorySpending'].innerHTML.includes('$1,100.00'));
 run('D().transactions=[];renderLedger()');assert.ok(nodes['#ledgerGroupSpending'].innerHTML.includes('No spending recorded'));
 context.beforeBreakdowns=beforeBreakdowns;run('user.data=JSON.parse(beforeBreakdowns)');
 // Summary/Slush YTD still stop at today.
 assert.equal(run("sum(expenses(),'year')"),10);
 assert.equal(run('cashTotals().ytdSpending'),10);
 // One-time allocations appear once and never renew across weeks, months, or years.
 setClock(2026,11,8);
 run("user.data=seed();D().activeBudgetMonth='2026-11';D().budgets=[{id:'once',name:'One-time groceries',category:'Groceries',group:'Food',cadence:'weekly',recurrence:'one-time',budgetDate:'2026-11-08',amount:80,history:[{from:'2026-11-01',cadence:'weekly',recurrence:'one-time',budgetDate:'2026-11-08',amount:80}]}];D().bills=[];D().transactions=[];var once=budgets()[0]");
 assert.equal(run("limit(once,'week',new Date(2026,10,8,12))"),80);
 assert.equal(run("limit(once,'week',new Date(2026,10,15,12))"),0);
 assert.equal(run("limit(once,'month',new Date(2026,10,1,12))"),80);
 assert.equal(run("limit(once,'month',new Date(2026,11,1,12))"),0);
 assert.equal(run("limit(once,'year',new Date(2026,11,31,12))"),80);
 assert.equal(run("limit(once,'year',new Date(2027,0,10,12))"),0);
 run("D().transactions=[{id:'once1',budgetId:'once',date:'2026-11-08',amount:50},{id:'once2',budgetId:'once',date:'2026-12-01',amount:50}]");
 assert.equal(run('coverage()[1].over'),20);
 run("D().transactions=[];once.amount=0;once.history[0].amount=0");
 assert.equal(run("fitsBudgetHorizon(once,'week')"),true);
 run("once.amount=80;once.history[0].amount=80;once.budgetDate='2026-11-22';once.history[0].budgetDate='2026-11-22'");
 assert.equal(run("fitsBudgetHorizon(once,'week')"),false);
 assert.equal(run("limit(once,'year')"),0);
 run("once.cadence='monthly';once.budgetDate='2026-11-08';once.amount=250;once.history=[{from:'2026-01-01',cadence:'monthly',amount:100},{from:'2026-11-01',cadence:'monthly',amount:250,recurrence:'one-time',budgetDate:'2026-11-08'}]");
 assert.equal(run("limit(once,'year')"),1250);
 assert.equal(run("limit(once,'year',new Date(2026,11,31,12))"),1250);
 assert.equal(run("limit(once,'year',new Date(2027,0,10,12))"),0);
 assert.equal(run("suggestBudgetCategory('Electric bill')"),'Electricity');
 assert.equal(run("suggestBudgetCategory('Natural gas bill')"),'Natural gas');
 assert.equal(run("suggestBudgetCategory('Gasoline')"),'Fuel');
 assert.equal(run("suggestBudgetCategory('Weekend groceries')"),'Groceries');
 // Calendar days expose their full bill cards; list search does not change calendar contents.
 setClock(2026,11,8);
 run("user.data=seed();D().activeBudgetMonth='2026-11';D().bills=[{id:'power',name:'Electric service',category:'Electricity',frequency:'monthly',day:6,notes:'Household autopay',monthlyAmounts:{'2026-11':125}},{id:'wifi',name:'Internet',category:'Internet',frequency:'monthly',day:10,notes:'Broadband',monthlyAmounts:{'2026-11':80}}];billMonth=new Date(2026,10,1,12);$('#billSearch').value='';renderCalendar()");
 assert.ok(nodes['#billCalendar'].innerHTML.includes('data-bill-date="2026-11-06"'));
 run("openBillDay('2026-11-06')");assert.ok(nodes['#modal'].innerHTML.includes('Electric service'));assert.ok(!nodes['#modal'].innerHTML.includes('<h4>Internet'));
 run("openBillDay('2026-11-07')");assert.ok(nodes['#modal'].innerHTML.includes('No bills due on this day'));
 run("$('#addBillForDay').onclick()");assert.ok(nodes['#modal'].innerHTML.includes('id="billDate" type="date" required value="2026-11-07"'));
 run("$('#billSearch').value='broadband';renderBillList()");assert.ok(nodes['#billList'].innerHTML.includes('Internet'));assert.ok(!nodes['#billList'].innerHTML.includes('Electric service'));
 run("$('#billSearch').value='no matches';renderBillList()");assert.ok(nodes['#billList'].innerHTML.includes('No bills match your search'));
 run("bills()[0].monthlyAmounts['2026-11']=0;$('#billSearch').value='amount needed';renderBillList()");assert.ok(nodes['#billList'].innerHTML.includes('Electric service'));assert.ok(!nodes['#billList'].innerHTML.includes('<h4>Internet'));
 run('openAddMenu()');for(const action of ['expense','bill','budget','income'])assert.ok(nodes['#modal'].innerHTML.includes('data-quick-add="'+action+'"'));
 run("var futureBill={id:'future-bill',day:8,frequency:'monthly',startDate:'2027-02-08'}");
 assert.equal(run('billDate(futureBill,2027,0)'),null);assert.equal(run('billDate(futureBill,2027,1)'),'2027-02-08');
 // Editing a short-month occurrence must not turn a day-31 series into day 28.
 run("user.data=seed();D().budgets=[];D().bills=[{id:'monthend',name:'Month-end bill',category:'Electricity',frequency:'monthly',day:31,monthlyAmounts:{'2027-02':80}}];billMonth=new Date(2027,1,1,12);editBill('monthend','2027-02-28');$('#billName').value='Month-end bill';$('#billDate').value='2027-02-28';$('#billAmount').value='80';$('#billFreq').value='monthly';$('#billCategory').value='Electricity';$('#billNotes').value='Edited note';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('bills()[0].day'),31);assert.equal(run('billDate(bills()[0],2027,2)'),'2027-03-31');
 run("editBill('monthend','2027-02-28');$('#billDate').value='2027-02-27';$('#billDate').oninput();$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('bills()[0].day'),27);
 // Summary sorts actual usage ascending for each cadence, with unfunded spending last.
 for(const [cadence,focus] of [['monthly','month'],['annual','year']]){
  context.testCadence=cadence;context.testFocus=focus;
  run("user.data=seed();D().activeBudgetMonth='2026-11';D().bills=[];D().budgets=[['low','Low usage',100],['high','High usage',100],['zero','Unused',0],['over','Over budget',100],['unfunded','Unfunded spending',0]].map(function(v){return {id:v[0],name:v[1],amount:v[2],cadence:testCadence,history:[{from:'2026-01-01',cadence:testCadence,amount:v[2]}]}});D().transactions=[{id:'a',budgetId:'low',date:'2026-11-08',amount:10},{id:'b',budgetId:'high',date:'2026-11-08',amount:80},{id:'c',budgetId:'over',date:'2026-11-08',amount:150},{id:'d',budgetId:'unfunded',date:'2026-11-08',amount:5}];period=testFocus;renderOverview()");
  const pulse=nodes['#pulse'].innerHTML,names=['Unused','Low usage','High usage','Over budget','Unfunded spending'];
  for(let i=1;i<names.length;i++)assert.ok(pulse.indexOf(names[i-1])<pulse.indexOf(names[i]),focus+' usage order');
  assert.ok(pulse.includes('150% used'));assert.ok(pulse.includes('0% used'));
 }

 // Budgeted annual spending uses slush only above its allocation, regardless of transfer status.
 setClock(2026,11,14);
 run("user.data=seed();D().budgets=[{id:'gas',name:'Gas',category:'Fuel',cadence:'monthly',amount:200},{id:'food',name:'Food',category:'Groceries',cadence:'monthly',amount:300},{id:'repair',name:'Car repair',category:'Car repair',cadence:'annual',amount:1200},{id:'weekly',name:'Weekly',cadence:'weekly',amount:100}];D().bills=[];D().transactions=[{id:'gas-spend',budgetId:'gas',title:'Gas',date:'2026-11-14',amount:250},{id:'food-spend',budgetId:'food',title:'Food',date:'2026-11-14',amount:50},{id:'repair-spend',budgetId:'repair',title:'Car repair purchase',category:'Car repair',date:'2026-11-14',amount:500},{id:'none',title:'Unassigned',date:'2026-11-14',budgetId:null,amount:75},{id:'weekly-spend',budgetId:'weekly',title:'Weekly',date:'2026-11-14',amount:10}];D().incomes=[{id:'pay',source:'Paycheck',date:'2026-10-15',amount:2000}];renderOverview();renderTransfers()");
 assert.ok(!html.includes('id="page-slush"'));
 assert.ok(html.includes('data-page="transfers"'));
 assert.equal(run('monthlySummaryTotals().plan'),1000);
 assert.equal(run('monthlySummaryTotals().spending'),260);
 assert.ok(nodes['#overviewStats'].innerHTML.includes('<label>Monthly Spend Remaining</label><strong>$740.00</strong>'));
 assert.equal(run("overSum('year')"),125);
 assert.equal(run("needsFundsTransfer(expenses()[4])"),false);
 assert.ok(nodes['#pendingTransfers'].innerHTML.includes('Car repair purchase'));
 assert.ok(!nodes['#pendingTransfers'].innerHTML.includes('data-transfer-confirm="gas-spend"'));
 run("confirmFundsTransfer('repair-spend');$('#transferDate').value='2026-11-14';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run("overSum('year')"),125);
 assert.equal(run('transferActivity().length'),1);
 assert.equal(run("transferActivity()[0].date"),'2026-11-14');
 assert.equal(run('cashTotals().monthSpending'),885);
 assert.equal(run('cashTotals().ytdIncome'),2000);
 assert.equal(run('monthlySummaryTotals().spending'),260);
 run("confirmFundsTransfer('repair-spend');renderTransfers();$('#txSearch').value='';$('#txCategory').value='all';$('#txType').value='transfer';renderTransactions();lp='year';$('#ledgerType').value='transfer';renderLedger()");
 assert.equal(run('transferActivity().length'),1);
 assert.ok(!nodes['#pendingTransfers'].innerHTML.includes('Car repair purchase'));
 assert.ok(nodes['#confirmedTransfers'].innerHTML.includes('Car repair purchase'));
 assert.ok(nodes['#txRows'].innerHTML.includes('Funds transfer'));
 assert.ok(nodes['#ledgerRows'].innerHTML.includes('Funds transfer'));
 assert.ok(nodes['#ledgerStats'].innerHTML.includes('<label>Real outflow</label><strong>$885.00</strong>'));
 run("expenses()[2].amount=600;renderTransfers()");
 assert.equal(run('transferActivity().length'),0);
 assert.equal(run("overSum('year')"),125);
 run("confirmFundsTransfer('repair-spend');$('#transferDate').value='2026-11-14';$('#modal form').onsubmit({preventDefault(){}});$('#page-transfers').onclick({target:{closest(selector){return selector==='[data-transfer-undo]'?{dataset:{transferUndo:'repair-spend'}}:null}}})");
 assert.equal(run('transferActivity().length'),0);
 assert.equal(run("overSum('year')"),125);
 run("confirmFundsTransfer('none');$('#transferDate').value='2026-11-15';$('#modal form').onsubmit({preventDefault(){}})");
 assert.ok(nodes['#dlgerror'].textContent.includes('valid transfer date'));
 assert.equal(run('transferActivity().length'),0);
 run('D().transactions=[];renderTransfers()');assert.ok(nodes['#pendingTransfers'].innerHTML.includes('All required transfers are confirmed'));

 // Pending-category totals and Ledger transfer reports reconcile with full history.
 run("D().transactions=Array.from({length:42},function(_,i){var t={id:'page-'+i,title:'Purchase '+i,date:i===0?'2025-12-31':'2026-11-14',amount:1,budgetId:'repair',category:i%2?'Miscellaneous':'Car repair'};if(i%4===0)t.fundsTransfer={amount:1,budgetId:'repair',purchaseDate:t.date,date:'2026-01-02'};return t});D().incomes=Array.from({length:31},function(_,i){return {id:'income-'+i,source:'Income '+i,date:'2026-11-14',amount:10}});renderTransfers();lp='year';$('#ledgerType').value='all';visibleRows.ledger=15;renderLedger()");
 assert.equal(nodes['#transferPendingTotal'].textContent,'$31.00');
 assert.ok(nodes['#transferPendingCategories'].innerHTML.includes('Miscellaneous</span><strong>$21.00'));
 assert.ok(nodes['#transferPendingCategories'].innerHTML.includes('Car repair</span><strong>$10.00'));
 assert.ok(nodes['#ledgerTransferSummary'].textContent.includes('$31.00 outstanding'));
 assert.ok(nodes['#ledgerTransferSummary'].textContent.includes('$11.00 confirmed'));
 assert.ok(nodes['#ledgerConfirmedCategories'].innerHTML.includes('Car repair</span><strong>$11.00'));
 assert.ok(html.indexOf('class="panel ledger-slush"')<html.indexOf('class="panel ledger-transfer-report"'));
 // Rendering grows in 15-row batches, while totals continue to include all matching records.
 assert.equal((nodes['#ledgerRows'].innerHTML.match(/<tr>/g)||[]).length,15);
 assert.equal(nodes['#ledgerRowCount'].textContent,'Showing 15 of 83 entries');
 const completeLedgerStats=nodes['#ledgerStats'].innerHTML;
 run("$('#ledgerShowMore').onclick()");assert.equal((nodes['#ledgerRows'].innerHTML.match(/<tr>/g)||[]).length,30);
 assert.equal(nodes['#ledgerStats'].innerHTML,completeLedgerStats);
 run("$('#ledgerPeriods').onclick({target:{closest(){return {dataset:{period:'all'}}}}})");
 assert.equal((nodes['#ledgerRows'].innerHTML.match(/<tr>/g)||[]).length,15);
 assert.equal(nodes['#ledgerRowCount'].textContent,'Showing 15 of 84 entries');
 run("$('#ledgerType').value='transfer';$('#ledgerType').onchange()");
 assert.equal((nodes['#ledgerRows'].innerHTML.match(/<tr>/g)||[]).length,11);
 run("$('#txSearch').value='';$('#txCategory').value='all';$('#txType').value='all';visibleRows.transactions=15;renderTransactions()");
 assert.equal((nodes['#txRows'].innerHTML.match(/<tr>/g)||[]).length,15);
 assert.equal(nodes['#txRowCount'].textContent,'Showing 15 of 84 entries');
 run("$('#txShowMore').onclick()");assert.equal((nodes['#txRows'].innerHTML.match(/<tr>/g)||[]).length,30);
 run('visibleRows.income=15;renderIncome()');
 const completeIncomeStats=nodes['#incomeStats'].innerHTML;
 assert.equal((nodes['#incomeRows'].innerHTML.match(/<tr>/g)||[]).length,15);
 run("$('#incomeShowMore').onclick()");assert.equal((nodes['#incomeRows'].innerHTML.match(/<tr>/g)||[]).length,30);
 run("$('#incomeShowMore').onclick()");assert.equal((nodes['#incomeRows'].innerHTML.match(/<tr>/g)||[]).length,31);
 assert.equal(nodes['#incomeRowCount'].textContent,'Showing 31 of 31 entries');
 assert.equal(nodes['#incomeStats'].innerHTML,completeIncomeStats);
 run("D().transactions=[];D().incomes=[];renderTransfers();renderLedger();renderIncome();renderTransactions()");
 assert.ok(nodes['#transferPendingCategories'].innerHTML.includes('No transfers outstanding'));
 assert.equal(nodes['#incomeRowCount'].textContent,'Showing 0 of 0 entries');

 // Funding source is separate from budget limits and required only without a category budget.
 run("user.data=seed();D().categories=D().categories.filter(function(c){return !['Payback','Business expenses'].includes(c.name)});migrateCharitableGiving()");
 assert.equal(run("groupOf('Payback')"),'Financial');
 assert.equal(run("groupOf('Business expenses')"),'Work');
 run('migrateCharitableGiving()');assert.equal(run("D().categories.filter(function(c){return c.name==='Business expenses'}).length"),1);
 run("D().budgets=[{id:'annual',name:'Annual repairs',category:'Car repair',cadence:'annual',amount:1200},{id:'monthly',name:'Monthly fuel',category:'Fuel',cadence:'monthly',amount:200},{id:'weekly',name:'Weekly groceries',category:'Groceries',cadence:'weekly',amount:100}];D().transactions=[{id:'repair-a',title:'Repair A',category:'Car repair',budgetId:'annual',date:'2026-11-01',amount:500},{id:'repair-b',title:'Repair B',category:'Car repair',budgetId:'annual',date:'2026-11-02',amount:800},{id:'business',title:'Business seed money',category:'Business expenses',budgetId:null,date:'2026-11-03',amount:100},{id:'fuel',title:'Fuel',category:'Fuel',budgetId:'monthly',date:'2026-11-03',amount:250}];D().incomes=[];D().bills=[];renderTransfers()");
 assert.equal(run('coverage()[0].over'),0);assert.equal(run('coverage()[1].over'),100);
 assert.equal(run("overSum('year')"),250);
 run("confirmFundsTransfer('repair-a')");assert.ok(!nodes['#modal'].innerHTML.includes('id="transferSource"'));
 run("$('#transferDate').value='2026-11-14';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run("expenses()[0].fundsTransfer.source"),'budget');
 run("confirmFundsTransfer('repair-b');$('#transferDate').value='2026-11-14';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('coverage()[1].over'),100);assert.equal(run("overSum('year')"),250);
 run("confirmFundsTransfer('business');$('#transferDate').value='2026-11-14';$('#transferSource').value='';$('#modal form').onsubmit({preventDefault(){}})");
 assert.ok(nodes['#dlgerror'].textContent.includes('Choose Covered account or Slush fund'));
 assert.equal(run('expenses()[2].fundsTransfer'),undefined);
 run("$('#transferSource').value='slush';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run("overSum('year')"),250);assert.equal(run('transferActivity().length'),3);
 assert.equal(run("transferActivity().find(function(t){return t.purchaseId==='business'}).fundingSource"),'Slush fund');
 run("confirmFundsTransfer('business');$('#transferSource').value='covered';$('#modal form').onsubmit({preventDefault(){}});renderTransfers()");
 assert.equal(run("overSum('year')"),150);assert.equal(run('transferActivity().length'),3);
 assert.ok(nodes['#confirmedTransfers'].innerHTML.includes('Covered account'));
 run("confirmFundsTransfer('business');$('#transferSource').value='slush';$('#modal form').onsubmit({preventDefault(){}})");assert.equal(run("overSum('year')"),250);
 // A legacy confirmation must be reviewed instead of assuming its funding source.
 run("delete expenses()[2].fundsTransfer.source;renderTransfers()");
 assert.equal(run('transferNeedsReview(expenses()[2])'),true);
 assert.ok(nodes['#transferSourceReview'].textContent.includes('1 confirmed transfer needs funding details'));
 assert.equal(run("overSum('year')"),250);
 run("confirmFundsTransfer('business');$('#transferSource').value='covered';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('transferNeedsReview(expenses()[2])'),false);assert.equal(run("overSum('year')"),150);
 // A deliberately unassigned purchase in a budgeted category must be assigned before confirming.
 run("D().transactions.push({id:'unassigned-fuel',title:'Unassigned fuel',category:'Fuel',budgetId:null,date:'2026-11-04',amount:10});confirmFundsTransfer('unassigned-fuel')");
 assert.ok(nodes['#modal'].innerHTML.includes('id="transferBudget"'));
 assert.ok(!nodes['#modal'].innerHTML.includes('id="transferSource"'));
 run("$('#transferBudget').value='monthly';$('#transferDate').value='2026-11-14';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('expenses()[4].budgetId'),'monthly');assert.equal(run('expenses()[4].fundsTransfer.source'),'budget');
 assert.equal(run('coverage()[4].over'),10);
 run("D().transactions.push({id:'orphan-budget',title:'Old business purchase',category:'Business expenses',budgetId:'deleted-line',date:'2026-11-04',amount:25});confirmFundsTransfer('orphan-budget');$('#transferSource').value='covered';$('#transferDate').value='2026-11-14';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('expenses()[5].budgetId'),null);assert.equal(run('coverage()[5].over'),0);
 for(const category of ['Car repair','Fuel','Groceries']){context.category=category;assert.equal(run('needsTransferSource({category:category,budgetId:null})'),false)}

 // Budget covers use cents, consume donor budgets, and remain internal to cash spending.
 setClock(2026,11,15);
 run("user.data=seed();D().budgets=[{id:'birthday',name:'Birthday',category:'Gifts',cadence:'annual',amount:20},{id:'groceries',name:'Groceries',category:'Groceries',cadence:'monthly',amount:100}];D().transactions=[{id:'gift',title:'Birthday gift',category:'Gifts',budgetId:'birthday',date:'2026-11-15',amount:20.28},{id:'food',title:'Food',category:'Groceries',budgetId:'groceries',date:'2026-11-15',amount:10}];D().bills=[];D().incomes=[];renderLedger()");
 assert.equal(run('coverage()[0].over'),0.28);
 run("period='year';renderOverview()");assert.ok(nodes['#pulse'].innerHTML.includes('data-cover-line="birthday"'));
 assert.ok(nodes['#pulse'].innerHTML.includes('Over $0.28'));
 run("coverSlushPurchase('gift');$('#coverBudget').value='groceries';$('#coverAmount').value='0.10';$('#coverBudget').onchange()");
 assert.ok(nodes['#coverPreview'].innerHTML.includes('$89.90 left'));
 assert.ok(nodes['#coverPreview'].innerHTML.includes('$0.18'));
 assert.equal(run('coverage()[0].over'),0.28);
 run("$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('coverage()[0].over'),0.18);
 assert.equal(run("moneyCents(totalLine('groceries','month'))"),1010);
 run("coverSlushPurchase('gift');$('#coverBudget').value='groceries';$('#coverAmount').value='0.18';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('coverage()[0].over'),0);
 assert.equal(run("moneyCents(totalLine('groceries','month'))"),1028);
 assert.equal(run('moneyCents(cashTotals().monthSpending)'),3028);
 assert.equal(run('moneyCents(monthlySummaryTotals().spending)'),1028);
 assert.equal(run('budgetCoverActivity().length'),2);
 run("period='year';renderOverview();bp='year';renderBudgets()");
 assert.ok(nodes['#pulse'].innerHTML.includes('$0.28 covered from other funds'));
 assert.ok(!nodes['#pulse'].innerHTML.includes('Over $0.28'));
 assert.ok(nodes['#budgetRows'].innerHTML.includes('$0.28 covered'));
 assert.equal(run('allActivity().filter(function(entry){return entry.kind==="budget-cover"}).length'),2);
 run("undoBudgetCover('gift',expenses()[0].budgetCovers[0].id)");
 assert.equal(run('coverage()[0].over'),0.10);
 assert.equal(run("moneyCents(budgetAvailable(item('groceries')))"),8982);

 assert.equal(run("moneyCents(totalLine('birthday','year'))"),2010);
 run("D().budgets.push({id:'zero-donor',name:'Zero donor',category:'Fuel',cadence:'monthly',amount:0},{id:'empty',name:'Spent budget',category:'Fuel',cadence:'monthly',amount:.01});D().transactions.push({id:'prior-fuel',date:'2026-11-14',amount:.01,budgetId:'empty',category:'Fuel'});coverSlushLine('birthday');$('#coverBudget').value='empty';$('#coverAmount').value='0.10';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run("moneyCents(totalLine('birthday','year'))"),2000);
 assert.equal(run("moneyCents(totalLine('empty','month'))"),11);
 assert.ok(!nodes['#modal'].innerHTML.includes('value="zero-donor"'));
 assert.equal(run("moneyCents(overSum('month'))"),10);
 run("period='month';renderOverview()");assert.ok(nodes['#pulse'].innerHTML.includes('data-cover-line="empty"'));
 run("coverSlushLine('empty');$('#coverBudget').value='groceries';$('#coverAmount').value='0.10';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run("moneyCents(totalLine('empty','month'))"),1);
 assert.equal(run("moneyCents(overSum('month'))"),0);
 assert.equal(run('moneyCents(cashTotals().monthSpending)'),3029);
 run("D().bills=[{id:'unpaid',name:'Unpaid electric',category:'Electricity',frequency:'monthly',day:20,monthlyAmounts:{'2026-11':100}},{id:'paid',name:'Paid internet',category:'Internet',frequency:'monthly',day:5,monthlyAmounts:{'2026-11':20},paid:{'2026-11-05':true}}];syncBillBudgets()");
 assert.equal(run("eligibleCoverSource(budgets().find(function(line){return line.billId==='unpaid'}))"),false);
 assert.equal(run("eligibleCoverSource(budgets().find(function(line){return line.billId==='paid'}))"),true);
 run("D().monthlyArchives=[{key:'2026-11',slushEntries:coverage().map(function(entry){return Object.assign({},entry,{permanent:true})}),permanentSlush:0}];D().budgets[0].amount=100;renderLedger()");
 assert.equal(run('coverage()[0].over'),0);
 assert.ok(!nodes['#pulse'].innerHTML.includes('data-cover-line="birthday"'));

 // Transfer rules follow existing current-month coverage, including partial and chained funding.
 setClock(2026,11,15);
 run("user.data=seed();D().transferFundingFrom='2026-11';D().budgets=[{id:'annual',name:'Annual',category:'Gifts',cadence:'annual',amount:0},{id:'monthly',name:'Groceries',category:'Groceries',cadence:'monthly',amount:500},{id:'donor',name:'Annual donor',category:'Travel',cadence:'annual',amount:100}];D().transactions=[{id:'covered',title:'Covered purchase',category:'Gifts',budgetId:'annual',date:'2026-11-15',amount:100,budgetCovers:[{id:'c1',date:'2026-11-15',amount:100,budgetId:'monthly'}]}];D().bills=[];D().monthlyArchives=[];renderTransfers()");
 assert.equal(nodes['#transferPendingTotal'].textContent,'$0.00');assert.equal(run('needsFundsTransfer(expenses()[0])'),false);
 run("expenses()[0].budgetCovers[0].amount=30;expenses()[0].budgetCovers.push({id:'c2',date:'2026-11-15',amount:20,budgetId:'donor'});expenses()[0].fundsTransfer={date:'2026-11-15',amount:100,budgetId:'annual',purchaseDate:'2026-11-15',source:'budget'};renderTransfers()");
 assert.equal(nodes['#transferPendingTotal'].textContent,'$70.00');assert.ok(nodes['#pendingTransfers'].innerHTML.includes('Annual donor'));
 run("confirmFundsTransfer('covered');$('#transferDate').value='2026-11-15';$('#modal form').onsubmit({preventDefault(){}});confirmFundsTransfer('cover-c2');$('#transferDate').value='2026-11-15';$('#modal form').onsubmit({preventDefault(){}});renderTransfers()");
 assert.equal(nodes['#transferPendingTotal'].textContent,'$0.00');assert.equal(run("expenses()[0].coverTransfers['cover-c2'].budgetId"),'donor');assert.equal(run('transferActivity().reduce(function(n,t){return n+t.amount},0)'),70);
 run("expenses()[0].budgetCovers.push({id:'c3',date:'2026-11-15',amount:20,budgetId:'monthly',targetChargeId:'cover-c2'});renderTransfers()");
 assert.equal(run('transferActivity().length'),1);assert.equal(run('transferActivity()[0].amount'),50);
 setClock(2026,12,2);run("D().monthlyArchives=[{key:'2026-11',slushEntries:[]}];renderTransfers()");assert.equal(run('transferActivity()[0].amount'),50);assert.equal(nodes['#transferPendingTotal'].textContent,'$0.00');
 setClock(2026,11,15);
 run("D().monthlyArchives=[];D().transactions=[{id:'monthly-purchase',title:'Monthly expense',date:'2026-11-15',amount:600,budgetId:'monthly',category:'Groceries',budgetCovers:[{id:'annual-cover',date:'2026-11-15',amount:100,budgetId:'donor'}]}];renderTransfers()");
 assert.equal(nodes['#transferPendingTotal'].textContent,'$100.00');assert.ok(nodes['#pendingTransfers'].innerHTML.includes('data-transfer-confirm=\"cover-annual-cover\"'));
 run("D().transactions=[{id:'unassigned',title:'Unassigned',date:'2026-11-15',amount:50,budgetId:null,category:'Miscellaneous',budgetCovers:[{id:'partial',date:'2026-11-15',amount:20,budgetId:'monthly'}]}];confirmFundsTransfer('unassigned');$('#transferDate').value='2026-11-15';$('#transferSource').value='covered';$('#modal form').onsubmit({preventDefault(){}});renderTransfers()");
 assert.equal(run('coverage()[0].over'),0);assert.equal(nodes['#transferPendingTotal'].textContent,'$0.00');
 // An unbudgeted category acquires a display-only $0 line with cover and slush actions.
 setClock(2026,11,15);
 run("user.data=seed();D().budgets=[{id:'donor',name:'Groceries',category:'Groceries',group:'Food',cadence:'monthly',amount:100}];D().bills=[];D().transactions=[];bp='month';summaryMonth='current';$('#budgetSearch').value='';$('#budgetCadence').value='all';$('#budgetStatus').value='all';renderBudgets()");
 assert.ok(!nodes['#budgetRows'].innerHTML.includes('data-unbudgeted'));
 run("D().transactions=[{id:'unplanned',title:'Unplanned purchase',category:'Miscellaneous',date:'2026-11-15',amount:25,budgetId:null}];renderBudgets()");
 assert.ok(nodes['#budgetRows'].innerHTML.includes('Over $25.00'));
 run("period='month';renderOverview()");
 assert.ok(nodes['#pulse'].innerHTML.includes('data-unbudgeted="Miscellaneous"'));
 assert.ok(nodes['#pulse'].innerHTML.includes('Over $25.00'));
 assert.ok(nodes['#pulse'].innerHTML.indexOf('Groceries')<nodes['#pulse'].innerHTML.indexOf('Miscellaneous'));
 assert.equal(run("[{b:{name:'$0 with spending'},l:0,s:1},{b:{name:'Unbudgeted over'},l:0,s:10,unbudgeted:{over:1000}},{b:{name:'Funded over'},l:20,s:25},{b:{name:'Covered category'},l:0,s:10,unbudgeted:{over:0}},{b:{name:'25% left'},l:20,s:15},{b:{name:'90% left'},l:20,s:2}].sort(compareSummaryBudgetRows).map(function(row){return row.b.name}).join(',')"),'90% left,25% left,Covered category,Funded over,$0 with spending,Unbudgeted over');

 run("period='year';renderOverview()");
 assert.ok(!nodes['#pulse'].innerHTML.includes('data-unbudgeted'));

 run("coverUnbudgetedCategory('Miscellaneous')");
 assert.ok(nodes['#modal'].innerHTML.includes('Cover from other funds'));
 run("$('#coverBudget').value='donor';$('#coverAmount').value='10';$('#modal form').onsubmit({preventDefault(){}});renderBudgets()");
 assert.ok(nodes['#budgetRows'].innerHTML.includes('Over $15.00'));
 run("confirmFundsTransfer('unplanned')");
 assert.ok(nodes['#modal'].innerHTML.includes('$15.00'));
 run("$('#transferSource').value='slush';$('#transferDate').value='2026-11-15';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run("expenses()[0].coverTransfers.unplanned.amount"),15);
 assert.equal(run('D().budgets.length'),1);
 // Reserved plans open ten days before next month, remain editable, and do not enter live totals.
 setClock(2026,11,20);assert.equal(run('canPlanNextMonth()'),false);
 setClock(2026,11,21);assert.equal(run('canPlanNextMonth()'),true);
 run("user.data=seed();D().budgets=[{id:'food',name:'Food',category:'Groceries',group:'Food',cadence:'monthly',amount:100},{id:'once',name:'One time',category:'Groceries',cadence:'monthly',recurrence:'one-time',budgetDate:'2026-11-15',amount:40},{id:'year',name:'Annual',cadence:'annual',amount:500}];D().bills=[{id:'power',name:'Electric',frequency:'monthly',day:5,active:true,monthlyAmounts:{'2026-11':80}}];D().incomes=[{id:'pay',date:'2026-11-20',amount:1000}];createPendingPlan()");
 assert.equal(run('pendingPlans().length'),1);assert.equal(run('pendingPlans()[0].items.length'),1);
 assert.equal(run('planTotals(pendingPlans()[0]).total'),100);
 run("pendingPlans()[0].items[0].amount=200;pendingPlans()[0].billAmounts.power=95");
 assert.equal(run("item('food').amount"),100);assert.equal(run("bills()[0].monthlyAmounts['2026-12']"),undefined);
 assert.equal(run('planTotals(pendingPlans()[0]).total'),295);assert.equal(run('planTotals(pendingPlans()[0]).income'),1000);
 run('createPendingPlan()');assert.equal(run('pendingPlans().length'),1);
 setClock(2026,12,1);run('renderPendingBudgets()');assert.ok(nodes['#pendingBudgetSection'].innerHTML.includes('Confirm prior month'));
 setClock(2026,12,15);run('renderPendingBudgets()');assert.ok(nodes['#pendingBudgetSection'].innerHTML.includes('Reserved budget'));
 // Purchase forms reject archived dates before mutating the in-memory draft or saving.
 setClock(2026,11,21);
 run("user.data=seed();D().budgets=[];D().transactions=[];D().monthlyArchives=[{key:'2026-10',slushEntries:[]}];$('#fdate').value='2026-11-21';expenseForm(null)");
 assert.equal(nodes['#savePurchase'].disabled,false);
 run("$('#fdate').value='2026-10-15';$('#fdate').oninput()");
 assert.equal(nodes['#savePurchase'].disabled,true);assert.equal(nodes['#ftitle'].disabled,true);
 assert.ok(nodes['#purchaseDateError'].textContent.includes('October 2026 is archived'));
 run("$('#famount').value='10';$('#ftitle').value='Blocked entry';$('#fline').value='';$('#fcat').value='Miscellaneous';$('#fdesc').value='';$('#modal form').onsubmit({preventDefault(){}})");
 assert.equal(run('expenses().length'),0);assert.ok(nodes['#dlgerror'].textContent.includes('archived'));
 run("$('#fdate').value='2026-11-21';$('#fdate').onchange()");assert.equal(nodes['#savePurchase'].disabled,false);assert.equal(nodes['#ftitle'].disabled,false);assert.equal(nodes['#fdate'].validationMessage,'');
 assert.equal(run("purchaseDateMessage('2026-09-15',null).includes('archived')"),true);
 assert.equal(run("purchaseDateMessage('2026-02-31',null)"),'Choose a valid purchase date.');
 // A rejected, never-saved entry can be corrected without treating it as an archived record.
 run("sharedMode=true;sharedClient={base:{transactions:[]}};var rejected={id:'unsaved',date:'2026-10-15',amount:10,category:'Miscellaneous',budgetId:null,title:'Unsaved',description:''};D().transactions=[rejected];$('#fdate').value=rejected.date;expenseForm(rejected)");
 assert.equal(nodes['#savePurchase'].disabled,true);
 run("$('#fdate').value='2026-11-21';$('#fdate').onchange()");assert.equal(nodes['#savePurchase'].disabled,false);
 assert.equal(run("purchaseDateMessage('2026-11-21',rejected)"),'');
 run("sharedClient.base.transactions=[{id:'saved',date:'2026-10-15',amount:10}]");
 assert.equal(run("purchaseDateMessage('2026-10-15',{id:'saved',date:'2026-10-15'})"),'');
 run('sharedMode=false;sharedClient=null');
 console.log(file+': bill, payment, rollover and budget horizon checks passed');
}

