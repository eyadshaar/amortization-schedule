/* ─────────────────────────────────────────────────────────
   Amortization Schedule — calculator app
   Pure-client math. Zero network calls.
   ───────────────────────────────────────────────────────── */
(function () {
  'use strict';

  // ───── currency formatter ─────
  const fmtUSD = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  const fmtUSD0 = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  });

  // ───── element refs ─────
  const form         = document.getElementById('amortForm');
  const inAmount     = document.getElementById('loanAmount');
  const inTerm       = document.getElementById('loanTerm');
  const inRate       = document.getElementById('interestRate');
  const inMonth      = document.getElementById('startMonth');
  const inYear       = document.getElementById('startYear');
  const inViewRadios = document.querySelectorAll('input[name="view"]');

  const body         = document.getElementById('scheduleBody');
  const foot         = document.getElementById('scheduleFoot');
  const sub          = document.getElementById('scheduleSub');

  const sAmount       = document.getElementById('s-amount');
  const sPayment      = document.getElementById('s-payment');
  const sCount        = document.getElementById('s-count');
  const sStart        = document.getElementById('s-start');
  const sPayoff       = document.getElementById('s-payoff');
  const sInterest     = document.getElementById('s-interest');
  const sTotal        = document.getElementById('s-total');

  const exportBtns   = document.querySelectorAll('[data-export]');
  const yearTag      = document.getElementById('year');

  // customer-info refs (optional — only used when #custEnable is checked)
  const custEnable   = document.getElementById('custEnable');
  const custFields   = document.getElementById('custFields');
  const custName     = document.getElementById('custName');
  const custPhone    = document.getElementById('custPhone');
  const custAddress  = document.getElementById('custAddress');

  // ───── populate month / year dropdowns ─────
  (function initDateDropdowns() {
    const months = ['January','February','March','April','May','June',
                    'July','August','September','October','November','December'];
    months.forEach((m, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = m.slice(0, 3);
      inMonth.appendChild(o);
    });
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth(); // 0-11 — first payment date defaults to current month
    for (let y = curY - 5; y <= curY + 35; y++) {
      const o = document.createElement('option');
      o.value = String(y);
      o.textContent = String(y);
      inYear.appendChild(o);
    }
    inMonth.value = String(curM);
    inYear.value  = String(curY);
  })();

  if (yearTag) yearTag.textContent = new Date().getFullYear();

  // ───── state (kept in memory for export reuse) ─────
  let lastResult = null; // { schedule, summary, view, inputs }

  // ───── math ─────
  /**
   * Build a fixed-rate amortization schedule.
   *  P   principal (dollars)
   *  r   annual rate, percent (e.g. 7.85)
   *  yrs term, years
   *  start  first payment month index + year
   */
  function buildSchedule(P, annualRatePct, yrs, startMonthIdx, startYear) {
    const n   = Math.round(yrs * 12);
    const r   = (annualRatePct / 100) / 12;
    let m;
    if (r === 0) {
      m = P / n;
    } else {
      const pow = Math.pow(1 + r, n);
      m = P * (r * pow) / (pow - 1);
    }

    const rows = [];
    let balance = P;
    let totalInterest = 0;
    let totalPaid     = 0;

    // First payment date
    const startDate = new Date(startYear, startMonthIdx, 1);

    for (let i = 1; i <= n; i++) {
      const interest = balance * r;
      let principal = m - interest;
      let payment   = m;

      // last payment — snap so balance lands at zero exactly
      if (i === n || principal > balance) {
        principal = balance;
        payment   = interest + principal;
      }

      const newBalance = Math.max(0, balance - principal);

      const d = new Date(startYear, startMonthIdx + (i - 1), 1);
      const monthName = d.toLocaleString('en-US', { month: 'short' });

      rows.push({
        index: i,
        date: { year: d.getFullYear(), month: d.getMonth(), label: `${monthName} ${d.getFullYear()}` },
        interest: round2(interest),
        principal: round2(principal),
        payment: round2(payment),
        balance: round2(newBalance),
        rawBalance: newBalance,
      });

      balance = newBalance;
      totalInterest += interest;
      totalPaid     += payment;
    }

    const lastDate = rows.length
      ? rows[rows.length - 1].date
      : { year: startYear, month: startMonthIdx, label: '—' };

    return {
      rows,
      summary: {
        loanAmount:    P,
        monthlyPayment: round2(m),
        totalPayments: n,
        startDateLabel: rows[0] ? rows[0].date.label : '—',
        payoffDateLabel: lastDate.label,
        totalInterest:  round2(totalInterest),
        totalPaid:      round2(totalPaid),
        startDateObj:   startDate,
        payoffDateObj:  new Date(lastDate.year, lastDate.month, 1),
      },
    };
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  // ───── render ─────
  function render(result, view) {
    lastResult = Object.assign({}, result, { view });

    const { rows, summary } = result;
    sAmount.textContent   = fmtUSD.format(summary.loanAmount);
    sPayment.textContent  = fmtUSD.format(summary.monthlyPayment);
    sCount.textContent    = String(summary.totalPayments);
    sStart.textContent    = summary.startDateLabel;
    sPayoff.textContent   = summary.payoffDateLabel;
    sInterest.textContent = fmtUSD.format(summary.totalInterest);
    sTotal.textContent    = fmtUSD.format(summary.totalPaid);

    exportBtns.forEach(b => b.disabled = false);

    if (view === 'year') renderYearly(rows);
    else                 renderMonthly(rows);

    sub.textContent = `${view === 'year' ? 'Showing annual totals' : 'Showing monthly payments'} — ${summary.totalPayments} ${view === 'year' ? 'rows' : 'payments'} from ${summary.startDateLabel} to ${summary.payoffDateLabel}.`;
  }

  function renderMonthly(rows) {
    const frag = document.createDocumentFragment();
    let totI = 0, totP = 0, totPay = 0;
    let currentYear = null;
    let firstYearSeen = false;

    rows.forEach((r) => {
      if (r.date.year !== currentYear) {
        currentYear = r.date.year;

        // Year toggle header — clickable, keyboard accessible.
        // First year opens expanded; subsequent years collapsed (keeps the
        // page short for long mortgages). Each header remembers its own state.
        const yr = document.createElement('tr');
        yr.className = 'year-divider';
        yr.dataset.year = String(currentYear);
        yr.setAttribute('role', 'button');
        yr.setAttribute('tabindex', '0');
        yr.setAttribute('aria-expanded', firstYearSeen ? 'false' : 'true');

        const td = document.createElement('td');
        td.colSpan = 6;
        td.innerHTML = `
          <span class="year-chevron" aria-hidden="true">${firstYearSeen ? '▸' : '▾'}</span>
          <span class="year-label">${currentYear}</span>
          <span class="year-count">${rows.filter(x => x.date.year === currentYear).length} payments</span>
        `;
        yr.appendChild(td);
        frag.appendChild(yr);
        firstYearSeen = true;
      }
      const tr = document.createElement('tr');
      tr.className = 'month-row';
      tr.dataset.year = String(currentYear);
      tr.innerHTML = `
        <td>${r.date.label}</td>
        <td class="num">${r.index}</td>
        <td class="num">${fmtUSD.format(r.interest)}</td>
        <td class="num">${fmtUSD.format(r.principal)}</td>
        <td class="num">${fmtUSD.format(r.payment)}</td>
        <td class="num">${fmtUSD.format(r.balance)}</td>
      `;
      // First year expanded; others collapsed
      if (currentYear !== rows[0].date.year) tr.classList.add('collapsed');
      frag.appendChild(tr);
      totI   += r.interest;
      totP   += r.principal;
      totPay += r.payment;
    });

    body.innerHTML = '';
    body.appendChild(frag);
    attachYearToggleHandlers();
    foot.innerHTML = `
      <tr>
        <td>Total</td>
        <td class="num">${rows.length}</td>
        <td class="num">${fmtUSD.format(totI)}</td>
        <td class="num">${fmtUSD.format(totP)}</td>
        <td class="num">${fmtUSD.format(totPay)}</td>
        <td class="num">${fmtUSD.format(0)}</td>
      </tr>
    `;
  }

  // Click handler: toggle .collapsed on every month-row under that year.
  function attachYearToggleHandlers() {
    const dividers = body.querySelectorAll('.year-divider');
    dividers.forEach(div => {
      const y = div.dataset.year;
      const toggle = () => {
        const expanded = div.getAttribute('aria-expanded') === 'true';
        const next = !expanded;
        div.setAttribute('aria-expanded', String(next));
        const chevron = div.querySelector('.year-chevron');
        if (chevron) chevron.textContent = next ? '▾' : '▸';
        body.querySelectorAll(`.month-row[data-year="${y}"]`).forEach(r => {
          r.classList.toggle('collapsed', !next);
        });
      };
      div.addEventListener('click', toggle);
      div.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      });
    });
  }

  function renderYearly(rows) {
    // group rows by year
    const groups = new Map();
    rows.forEach(r => {
      if (!groups.has(r.date.year)) groups.set(r.date.year, []);
      groups.get(r.date.year).push(r);
    });
    const frag = document.createDocumentFragment();
    let totI = 0, totP = 0, totPay = 0, firstBal = 0, lastBal = 0;

    [...groups.entries()].forEach(([year, list], i) => {
      const yrInterest = list.reduce((s, r) => s + r.interest, 0);
      const yrPrincipal = list.reduce((s, r) => s + r.principal, 0);
      const yrPayment   = list.reduce((s, r) => s + r.payment, 0);
      const endBal      = list[list.length - 1].balance;
      const startBal    = i === 0 ? rows[0].balance + list[0].principal : groups.get(year - 1) ? groups.get(year - 1).slice(-1)[0].balance : 0;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${list[0].date.label.replace(/\s\d{4}$/, '')} – ${list[list.length - 1].date.label.replace(/^[A-Za-z]+\s/, '')}</td>
        <td class="num">${list.length}</td>
        <td class="num">${fmtUSD.format(yrInterest)}</td>
        <td class="num">${fmtUSD.format(yrPrincipal)}</td>
        <td class="num">${fmtUSD.format(yrPayment)}</td>
        <td class="num">${fmtUSD.format(endBal)}</td>
      `;
      frag.appendChild(tr);

      totI   += yrInterest;
      totP   += yrPrincipal;
      totPay += yrPayment;
      if (i === 0) firstBal = startBal + list[0].principal; // opening balance approx
      lastBal = endBal;
    });

    body.innerHTML = '';
    body.appendChild(frag);
    foot.innerHTML = `
      <tr>
        <td>Total</td>
        <td class="num">${rows.length}</td>
        <td class="num">${fmtUSD.format(totI)}</td>
        <td class="num">${fmtUSD.format(totP)}</td>
        <td class="num">${fmtUSD.format(totPay)}</td>
        <td class="num">${fmtUSD.format(lastBal)}</td>
      </tr>
    `;
  }

  // ───── events ─────
  function getView() {
    const r = document.querySelector('input[name="view"]:checked');
    return r ? r.value : 'month';
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    const P   = parseFloat(inAmount.value);
    const yrs = parseFloat(inTerm.value);
    const rt  = parseFloat(inRate.value);
    if (!(P > 0) || !(yrs > 0) || isNaN(rt) || rt < 0) {
      alert('Please enter a valid loan amount, term, and interest rate.');
      return;
    }
    const mIdx = parseInt(inMonth.value, 10);
    const yr   = parseInt(inYear.value, 10);
    const result = buildSchedule(P, rt, yrs, mIdx, yr);
    render(result, getView());
    // smooth-scroll to schedule if not visible
    const sched = document.getElementById('schedule');
    if (sched) {
      const rect = sched.getBoundingClientRect();
      if (rect.top < 0 || rect.top > window.innerHeight) {
        sched.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  });

  inViewRadios.forEach(r => r.addEventListener('change', () => {
    if (lastResult) render(lastResult, getView());
  }));

  form.addEventListener('reset', () => {
    setTimeout(() => {
      body.innerHTML = '<tr class="placeholder"><td colspan="6">Enter your loan details and press <strong>Calculate</strong>.</td></tr>';
      foot.innerHTML = '';
      sub.textContent = 'Showing monthly payments — fill the calculator above to generate your schedule.';
      sAmount.textContent = sPayment.textContent = sInterest.textContent = sTotal.textContent = '$0.00';
      sCount.textContent = '0';
      sStart.textContent = sPayoff.textContent = '—';
      exportBtns.forEach(b => b.disabled = true);
      lastResult = null;
    }, 0);
  });

  // ───── exports ─────
  function csvEscape(v) {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 0);
  }

  function buildCSV() {
    if (!lastResult) return '';
    const { rows, summary } = lastResult;
    const lines = [];
    lines.push(`HMAIDAN INVESTMENTS LLC`);
    lines.push(`Loan Amortization Schedule`);
    lines.push(`Generated,${new Date().toISOString().slice(0, 10)}`);
    lines.push(`Loan Amount,${summary.loanAmount}`);
    lines.push(`Annual Rate,${document.getElementById('interestRate').value}%`);
    lines.push(`Term,${document.getElementById('loanTerm').value} years`);
    lines.push(`Monthly Payment,${summary.monthlyPayment}`);
    lines.push(`Total Payments,${summary.totalPayments}`);
    lines.push(`Start Date,${summary.startDateLabel}`);
    lines.push(`Payoff Date,${summary.payoffDateLabel}`);
    lines.push(`Total Interest,${summary.totalInterest}`);
    lines.push(`Total Paid,${summary.totalPaid}`);
    lines.push('');
    lines.push(['Payment Date', 'Payment #', 'Interest Paid', 'Principal Paid', 'Total Payment', 'Remaining Balance'].join(','));
    rows.forEach(r => {
      lines.push([
        csvEscape(r.date.label),
        r.index,
        r.interest.toFixed(2),
        r.principal.toFixed(2),
        r.payment.toFixed(2),
        r.balance.toFixed(2),
      ].join(','));
    });
    lines.push('');
    lines.push(`© ${new Date().getFullYear()} HMAIDAN INVESTMENTS LLC`);
    lines.push(`Site by Etouch Sites,https://sites.etouchcomputers.com`);
    return lines.join('\n');
  }

  /**
   * Build a true Excel-readable XML (SpreadsheetML 2003, .xls).
   * Older format but Excel/Google Sheets/Numbers/LibreOffice all open it
   * with no library needed and proper numeric cells (not strings).
   */
  function buildXLS() {
    if (!lastResult) return '';
    const { rows, summary } = lastResult;
    const rate  = document.getElementById('interestRate').value;
    const term  = document.getElementById('loanTerm').value;

    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const num = (n) => Number(n).toFixed(2);

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<?mso-application progid="Excel.Sheet"?>\n';
    xml += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ';
    xml += 'xmlns:o="urn:schemas-microsoft-com:office:office" ';
    xml += 'xmlns:x="urn:schemas-microsoft-com:office:excel" ';
    xml += 'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
    xml += '  <Styles>\n';
    xml += '    <Style ss:ID="hdr"><Font ss:Bold="1"/><Interior ss:Color="#F4F1EA" ss:Pattern="Solid"/></Style>\n';
    xml += '    <Style ss:ID="label"><Font ss:Bold="0"/><Alignment ss:Horizontal="Right"/></Style>\n';
    xml += '    <Style ss:ID="num"><NumberFormat ss:Format="#,##0.00"/></Style>\n';
    xml += '  </Styles>\n';
    xml += '  <Worksheet ss:Name="Schedule">\n';
    xml += '    <Table>\n';

    // header block (summary)
    const block = [
      ['HMAIDAN INVESTMENTS LLC', '', '', '', '', ''],
      ['Loan Amortization Schedule', '', '', '', '', ''],
      ['Generated', new Date().toISOString().slice(0, 10), '', '', '', ''],
      ['Loan Amount', summary.loanAmount, '', 'Monthly Payment', summary.monthlyPayment, ''],
      ['Annual Rate', rate + '%', '', 'Term', term + ' years', ''],
      ['Start Date', summary.startDateLabel, '', 'Payoff Date', summary.payoffDateLabel, ''],
      ['Total Interest', summary.totalInterest, '', 'Total Paid', summary.totalPaid, ''],
      ['', '', '', '', '', ''],
      ['Payment Date', 'Payment #', 'Interest Paid', 'Principal Paid', 'Total Payment', 'Remaining Balance'],
    ];
    block.forEach((row, i) => {
      xml += '      <Row>';
      row.forEach((cell, j) => {
        if (typeof cell === 'number') {
          xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${cell}</Data></Cell>`;
        } else if (cell === '') {
          xml += '<Cell/>';
        } else if (i === 0 && j === 0) {
          // Company name — biggest header
          xml += `<Cell ss:StyleID="hdr"><Data ss:Type="String">${esc(cell)}</Data></Cell>`;
        } else if (i === 1 && j === 0) {
          // Document title — secondary header
          xml += `<Cell ss:StyleID="hdr"><Data ss:Type="String">${esc(cell)}</Data></Cell>`;
        } else if (i === 8) {
          // Table column headers
          xml += `<Cell ss:StyleID="hdr"><Data ss:Type="String">${esc(cell)}</Data></Cell>`;
        } else if (j % 2 === 0 && i > 2 && i < 7) {
          xml += `<Cell ss:StyleID="label"><Data ss:Type="String">${esc(cell)}</Data></Cell>`;
        } else {
          xml += `<Cell><Data ss:Type="String">${esc(cell)}</Data></Cell>`;
        }
      });
      xml += '</Row>\n';
    });

    rows.forEach(r => {
      xml += '      <Row>';
      xml += `<Cell><Data ss:Type="String">${esc(r.date.label)}</Data></Cell>`;
      xml += `<Cell><Data ss:Type="Number">${r.index}</Data></Cell>`;
      xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${num(r.interest)}</Data></Cell>`;
      xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${num(r.principal)}</Data></Cell>`;
      xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${num(r.payment)}</Data></Cell>`;
      xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${num(r.balance)}</Data></Cell>`;
      xml += '</Row>\n';
    });

    // footer row — company copyright
    const year = new Date().getFullYear();
    xml += `      <Row><Cell ss:StyleID="hdr"><Data ss:Type="String">\u00a9 ${year} HMAIDAN INVESTMENTS LLC</Data></Cell><Cell/><Cell/><Cell/><Cell/><Cell/></Row>\n`;
    // signature row — site attribution
    xml += `      <Row><Cell><Data ss:Type="String">Site by Etouch Sites</Data></Cell><Cell ss:StyleID="num"><Data ss:Type="String">https://sites.etouchcomputers.com</Data></Cell><Cell/><Cell/><Cell/><Cell/></Row>\n`;

    xml += '    </Table>\n';
    xml += '  </Worksheet>\n';
    xml += '</Workbook>\n';
    return xml;
  }

  function injectPrintHeader() {
    let ph = document.querySelector('.print-header');
    if (!ph) {
      ph = document.createElement('div');
      ph.className = 'print-header';
      const sched = document.getElementById('schedule');
      sched.parentNode.insertBefore(ph, sched);
    }
    if (!lastResult) return;
    const { summary } = lastResult;
    const rate  = document.getElementById('interestRate').value;
    const term  = document.getElementById('loanTerm').value;
    const amt   = document.getElementById('loanAmount').value;
    ph.innerHTML = `
      <div class="company-header">
        <div class="company-name">HMAIDAN INVESTMENTS LLC</div>
        <div class="company-tagline">Loan Amortization Schedule</div>
      </div>
      <h1>Loan Amortization Schedule</h1>
      <div class="meta">
        <span><b>Loan:</b> ${fmtUSD0.format(summary.loanAmount)}</span>
        <span><b>Rate:</b> ${rate}% APR</span>
        <span><b>Term:</b> ${term} years</span>
        <span><b>Payment:</b> ${fmtUSD.format(summary.monthlyPayment)} / month</span>
        <span><b>Start:</b> ${summary.startDateLabel}</span>
        <span><b>Payoff:</b> ${summary.payoffDateLabel}</span>
        <span><b>Total interest:</b> ${fmtUSD.format(summary.totalInterest)}</span>
        <span><b>Total paid:</b> ${fmtUSD.format(summary.totalPaid)}</span>
      </div>
      <div class="footer-note">© ${new Date().getFullYear()} HMAIDAN INVESTMENTS LLC — Free online calculator, verify figures with your lender.</div>
      <div class="signature">
        Site by <a href="https://sites.etouchcomputers.com" target="_blank" rel="noopener">Etouch Sites</a>
        <span class="sig-url">— sites.etouchcomputers.com</span>
      </div>
    `;
  }

  exportBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (!lastResult) return;
      const fmt = btn.dataset.export;
      const customerTag = (() => {
        if (!custEnable?.checked) return '';
        const slug = (custName?.value || '').trim().toLowerCase()
                       .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        return slug ? `-${slug}` : '';
      })();
      const filenameBase = `amortization-schedule-${lastResult.summary.totalPayments}p-${lastResult.summary.startDateLabel.replace(/[\s,]+/g, '-')}${customerTag}`;

      if (fmt === 'csv') {
        const csv = buildCSV();
        downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${filenameBase}.csv`);
      } else if (fmt === 'xlsx') {
        const xml = buildXLS();
        downloadBlob(new Blob([xml], { type: 'application/vnd.ms-excel' }), `${filenameBase}.xls`);
      } else if (fmt === 'pdf') {
        injectPrintHeader();
        setTimeout(() => window.print(), 50);
      } else if (fmt === 'json') {
        const json = buildJSON();
        downloadBlob(new Blob([json], { type: 'application/json' }), `${filenameBase}.json`);
      }

      // Clear customer info after any export — the borrower data should not
      // linger in the form / browser after the schedule is saved. Loan terms
      // stay so the auditor can compare scenarios, but the personal info wipes.
      clearCustomerInfo();
    });
  });

  // ───── customer-info toggle ─────
  if (custEnable && custFields) {
    console.log('[audit-tool] customer info toggle wired up');
    custEnable.addEventListener('change', () => {
      const enabled = custEnable.checked;
      custFields.disabled = !enabled;
      custFields.removeAttribute('disabled');  // belt-and-suspenders
      custFields.setAttribute('aria-disabled', String(!enabled));
      console.log('[audit-tool] customer info', enabled ? 'ENABLED' : 'disabled');
      if (enabled) {
        setTimeout(() => custName?.focus(), 60);
      }
    });
  } else {
    console.warn('[audit-tool] customer info elements not found',
      { custEnable: !!custEnable, custFields: !!custFields });
  }

  function clearCustomerInfo() {
    if (!custEnable?.checked) return;
    [custName, custPhone, custAddress].forEach(el => { if (el) el.value = ''; });
    // also uncheck the box so the next borrower starts anonymous by default
    custEnable.checked = false;
    custFields.disabled = true;
    custFields.setAttribute('aria-disabled', 'true');
  }

  /**
   * Build the audit-tool JSON payload — every value needed for the local
   * Phase 3 app to start tracking payments for this borrower. Schema:
   *
   *   {
   *     "schemaVersion": 1,
   *     "generatedAt":  "2026-09-07T22:15:00.000Z",
   *     "source":       "amortization-schedule.pages.dev",
   *     "customer":  { fullName, phone, address },   // null fields if unchecked
   *     "loan":      { loanAmount, annualRatePct, termYears, firstPaymentMonth, firstPaymentYear, termMonths },
   *     "summary":   { ...same as the on-screen summary box... },
   *     "schedule":  [ { index, date: {label,year,month,iso}, interest, principal, payment, balance } ... ]
   *   }
   */
  function buildJSON() {
    if (!lastResult) return '';
    const { rows, summary, view } = lastResult;
    const rate = parseFloat(inRate.value);
    const term = parseFloat(inTerm.value);
    const mIdx = parseInt(inMonth.value, 10);
    const yr   = parseInt(inYear.value, 10);

    const customerEnabled = custEnable?.checked;
    const customer = customerEnabled ? {
      fullName: (custName?.value    || '').trim(),
      phone:    (custPhone?.value   || '').trim(),
      address:  (custAddress?.value || '').trim(),
    } : null;

    return JSON.stringify({
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      source: 'amortization-schedule.pages.dev',
      customer,
      loan: {
        loanAmount:          parseFloat(inAmount.value),
        annualRatePct:       rate,
        termYears:           term,
        termMonths:          Math.round(term * 12),
        firstPaymentMonth:   mIdx + 1,                    // 1-12 (ISO)
        firstPaymentYear:    yr,
        firstPaymentLabel:   summary.startDateLabel,
      },
      summary: {
        loanAmount:      summary.loanAmount,
        monthlyPayment:  summary.monthlyPayment,
        totalPayments:   summary.totalPayments,
        startDateLabel:  summary.startDateLabel,
        payoffDateLabel: summary.payoffDateLabel,
        totalInterest:   summary.totalInterest,
        totalPaid:       summary.totalPaid,
      },
      view,                                                // 'month' | 'year'
      schedule: rows.map(r => ({
        index:     r.index,
        date: {
          label: r.date.label,
          year:  r.date.year,
          month: r.date.month + 1,                          // 1-12 (ISO)
          iso:   `${r.date.year}-${String(r.date.month + 1).padStart(2, '0')}-01`,
        },
        interest:  r.interest,
        principal: r.principal,
        payment:   r.payment,
        balance:   r.balance,
      })),
    }, null, 2);
  }

  // ───── auto-calc on load with default values ─────
  form.dispatchEvent(new Event('submit', { cancelable: true }));

})();