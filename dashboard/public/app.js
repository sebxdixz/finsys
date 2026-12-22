const state = {
  from: '2024-01-01',
  to: new Date().toISOString().slice(0, 10),
  configured: false,
  categories: [],
  reviewQueue: [],
  reviewIndex: 0,
  selectedCategory: '',
  selectedSubcategory: '',
  expandedCategories: {},
  goals: [],
  reviewPromptShown: false,
  historyInitialized: false,
  payments: null,
  institutions: [],
  movementInstitutions: [],
  cards: null,
  cardBillingFilter: 'all',
  cashflow: null,
  salaryDates: [],
  salaryCalendar: null,
  analysisStartDate: '2024-01-01',
  connections: [],
  reconnectConnectionId: null,
  fintocWidget: null,
  period: 'current',
};

const reviewCategories = [
  'Supermercado',
  'Comida y delivery',
  'Alcohol',
  'Fiesta',
  'Transporte',
  'Cuidado personal',
  'Salud',
  'Ropa',
  'Compras y Tiendas',
  'Servicios',
  'Vivienda',
  'Suscripciones',
  'Entretención',
  'Escalada',
  'Viajes',
  'Regalos',
  'Educación',
  'Mascotas',
  'Aporte familiar',
  'Inversiones',
  'Transferencias',
  'Pago tarjeta de crédito',
  'Pago de deuda',
  'Comisiones e impuestos',
  'Otros gastos',
];

const subcategoriesByCategory = {
  'Supermercado': ['Despensa', 'Minimarket', 'Aseo', 'Verdulería'],
  'Comida y delivery': ['Delivery', 'Restaurante', 'Café / snack', 'Almuerzo trabajo'],
  'Alcohol': ['Botillería', 'Bar / trago', 'Vino / cerveza'],
  'Fiesta': ['Entradas', 'Disco / club', 'Carrete', 'After office', 'Guardarropía', 'Previa'],
  'Transporte': ['Uber / app', 'Metro / Bip', 'Bencina', 'Estacionamiento / peaje'],
  'Cuidado personal': ['Corte de pelo', 'Barbería', 'Skincare / estética', 'Peluquería'],
  'Salud': ['Farmacia', 'Médico / exámenes', 'Gimnasio / deporte', 'Dental / óptica'],
  'Ropa': ['Ropa', 'Zapatillas / calzado', 'Accesorios'],
  'Compras y Tiendas': ['Tecnología', 'Hogar', 'Online', 'Equipamiento'],
  'Servicios': ['Internet / teléfono', 'Luz / agua / gas', 'Gastos comunes', 'Trámites'],
  'Vivienda': ['Arriendo / dividendo', 'Mantención', 'Muebles'],
  'Suscripciones': ['IA / APIs', 'Streaming', 'Software / nube', 'Apps'],
  'Entretención': ['Cine / conciertos', 'Videojuegos', 'Salidas', 'Hobbies'],
  'Escalada': ['Mensualidad / entrada', 'Equipo'],
  'Viajes': ['Pasajes', 'Alojamiento', 'Comida viaje', 'Transporte viaje'],
  'Regalos': ['Cumpleaños', 'Pareja', 'Familia', 'Amigos'],
  'Educación': ['Cursos', 'Libros', 'Universidad'],
  'Mascotas': ['Comida', 'Veterinario', 'Accesorios'],
  'Inversiones': ['Emprendimiento', 'Publicidad', 'Fondos / acciones', 'Cripto'],
};

const elements = {
  dialog: document.querySelector('#fintoc-dialog'),
  configureButton: document.querySelector('#configure-button'),
  closeDialog: document.querySelector('#close-dialog'),
  fintocForm: document.querySelector('#fintoc-form'),
  secretKey: document.querySelector('#secret-key'),
  linkToken: document.querySelector('#link-token'),
  credentialError: document.querySelector('#credential-error'),
  saveCredentials: document.querySelector('#save-credentials'),
  syncButton: document.querySelector('#sync-button'),
  syncStatus: document.querySelector('#sync-status'),
  dateForm: document.querySelector('#date-form'),
  dateFrom: document.querySelector('#date-from'),
  dateTo: document.querySelector('#date-to'),
  typeFilter: document.querySelector('#type-filter'),
  categoryFilter: document.querySelector('#category-filter'),
  searchInput: document.querySelector('#search-input'),
  movementsBody: document.querySelector('#movements-body'),
  toast: document.querySelector('#toast'),
  reviewButton: document.querySelector('#review-button'),
  reviewCount: document.querySelector('#review-count'),
  reviewDialog: document.querySelector('#review-dialog'),
  reviewForm: document.querySelector('#review-form'),
  closeReview: document.querySelector('#close-review'),
  reviewPosition: document.querySelector('#review-position'),
  reviewDescription: document.querySelector('#review-description'),
  reviewAmount: document.querySelector('#review-amount'),
  reviewMeta: document.querySelector('#review-meta'),
  categoryOptions: document.querySelector('#category-options'),
  reviewSubcategoryBox: document.querySelector('#review-subcategory-box'),
  subcategoryOptions: document.querySelector('#subcategory-options'),
  reviewSubcategory: document.querySelector('#review-subcategory'),
  reviewNote: document.querySelector('#review-note'),
  customCategoryDisclosure: document.querySelector('#custom-category-disclosure'),
  customCategory: document.querySelector('#custom-category'),
  applySimilar: document.querySelector('#apply-similar'),
  reviewError: document.querySelector('#review-error'),
  saveCategory: document.querySelector('#save-category'),
  skipReview: document.querySelector('#skip-review'),
  toggleSplit: document.querySelector('#toggle-split'),
  splitSection: document.querySelector('#split-section'),
  splitUserAmount: document.querySelector('#split-user-amount'),
  saveSplit: document.querySelector('#save-split'),
  planForm: document.querySelector('#plan-form'),
  expectedSalary: document.querySelector('#expected-salary'),
  targetPercent: document.querySelector('#target-percent'),
  overviewView: document.querySelector('#overview-view'),
  profileView: document.querySelector('#profile-view'),
  paymentsView: document.querySelector('#payments-view'),
  cardsView: document.querySelector('#cards-view'),
  cashflowView: document.querySelector('#cashflow-view'),
  cashflowPlanDialog: document.querySelector('#cashflow-plan-dialog'),
  cashflowPlanForm: document.querySelector('#cashflow-plan-form'),
  paymentConfigDialog: document.querySelector('#payment-config-dialog'),
  paymentConfigForm: document.querySelector('#payment-config-form'),
  paymentPublicKey: document.querySelector('#payment-public-key'),
  recipientDialog: document.querySelector('#recipient-dialog'),
  recipientForm: document.querySelector('#recipient-form'),
  scheduleDialog: document.querySelector('#schedule-dialog'),
  scheduleForm: document.querySelector('#schedule-form'),
  scheduleRecipient: document.querySelector('#schedule-recipient'),
  cardDialog: document.querySelector('#card-dialog'),
  cardForm: document.querySelector('#card-form'),
  cardImportDialog: document.querySelector('#card-import-dialog'),
  cardImportForm: document.querySelector('#card-import-form'),
  cardPaymentDialog: document.querySelector('#card-payment-dialog'),
  cardPaymentForm: document.querySelector('#card-payment-form'),
  connectionDialog: document.querySelector('#connection-dialog'),
  connectionForm: document.querySelector('#connection-form'),
  healthBanner: document.querySelector('#fintoc-health-banner'),
  healthTitle: document.querySelector('#fintoc-health-title'),
  healthCopy: document.querySelector('#fintoc-health-copy'),
  healthActions: document.querySelector('#fintoc-health-actions'),
};

elements.dateTo.value = state.to;

const currency = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
});

const compactCurrency = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  notation: 'compact',
  maximumFractionDigits: 1,
});

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json', ...(options.headers || {}) } : options.headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Error HTTP ${response.status}`);
  return data;
}

function showToast(message, isError = false) {
  elements.toast.textContent = message;
  elements.toast.classList.toggle('toast-error', isError);
  elements.toast.classList.add('toast-visible');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => elements.toast.classList.remove('toast-visible'), 4200);
}

function setSyncStatus(kind, text) {
  elements.syncStatus.className = `status-pill status-${kind}`;
  elements.syncStatus.querySelector('span:last-child').textContent = text;
}

function setSyncing(syncing) {
  elements.syncButton.disabled = syncing || !state.configured;
  elements.syncButton.classList.toggle('is-spinning', syncing);
  if (syncing) setSyncStatus('online', 'Actualizando…');
}

function dateLabel(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(value));
}

function dateOnlyLabel(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(`${String(value).slice(0, 10)}T12:00:00`));
}

function dateTimeLabel(value) {
  if (!value) return 'Nunca sincronizado';
  return `Última sincronización: ${new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago',
  }).format(new Date(value))}`;
}

function fullDateTimeLabel(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago',
  }).format(new Date(value));
}

const CATEGORY_COLORS = {
  'Supermercado': '#10b981',
  'Comida y delivery': '#f97316',
  'Alcohol': '#e11d48',
  'Fiesta': '#f59e0b',
  'Transporte': '#3b82f6',
  'Viajes': '#06b6d4',
  'Compras y Tiendas': '#8b5cf6',
  'Ropa': '#ec4899',
  'Salud': '#14b8a6',
  'Cuidado personal': '#d946ef',
  'Suscripciones': '#6366f1',
  'Servicios': '#64748b',
  'Vivienda': '#0284c7',
  'Entretención': '#a855f7',
  'Escalada': '#84cc16',
  'Regalos': '#f472b6',
  'Educación': '#0ea5e9',
  'Mascotas': '#f59e0b',
  'Aporte familiar': '#0d9488',
  'Inversiones': '#2563eb',
  'Ahorro': '#059669',
  'Sueldo': '#10b981',
  'Reembolso': '#14b8a6',
  'Transferencias': '#64748b',
  'Transferencia recibida': '#10b981',
  'Transferencia entre cuentas propias': '#94a3b8',
  'Gasto Compartido': '#0ea5e9',
  'Pago tarjeta de crédito': '#6366f1',
  'Pago de deuda': '#f43f5e',
  'Comisiones e impuestos': '#78716c',
  'AGON · Publicidad': '#ef4444',
  'Sin clasificar': '#94a3b8',
};

const FALLBACK_PALETTE = ['#3b82f6', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#f43f5e', '#6366f1'];

function categoryColor(name) {
  const key = String(name || '');
  if (CATEGORY_COLORS[key]) return CATEGORY_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = ((hash << 5) - hash) + key.charCodeAt(i);
  return FALLBACK_PALETTE[Math.abs(hash) % FALLBACK_PALETTE.length];
}

function categoryBadgeStyle(name) {
  const hex = categoryColor(name);
  return `--cat-dot:${hex};--cat-bg:${hex}1a;--cat-border:${hex}3d;`;
}

function getTooltipEl() {
  return document.querySelector('#chart-tooltip');
}

function positionChartTooltip(event) {
  const tip = getTooltipEl();
  if (!tip || tip.hidden) return;
  const pad = 14;
  const rect = tip.getBoundingClientRect();
  let x = event.clientX + 16;
  let y = event.clientY - rect.height / 2;
  if (x + rect.width + pad > window.innerWidth) x = event.clientX - rect.width - 16;
  if (y < pad) y = pad;
  if (y + rect.height + pad > window.innerHeight) y = window.innerHeight - rect.height - pad;
  tip.style.left = `${Math.round(x)}px`;
  tip.style.top = `${Math.round(y)}px`;
}

function showChartTooltip(event, html) {
  const tip = getTooltipEl();
  if (!tip) return;
  tip.innerHTML = html;
  tip.hidden = false;
  positionChartTooltip(event);
}

function hideChartTooltip() {
  const tip = getTooltipEl();
  if (tip) tip.hidden = true;
}

function updateNavSlider() {
  const capsule = document.querySelector('.nav-capsule');
  const slider = document.querySelector('.nav-pill-slider');
  const active = capsule?.querySelector('.nav-tab.active');
  if (!capsule || !slider || !active) return;
  slider.style.width = `${active.offsetWidth}px`;
  slider.style.transform = `translateX(${active.offsetLeft - 5}px)`;
}

function renderMonthly(rows) {
  const container = document.querySelector('#monthly-chart');
  const detailBody = document.querySelector('#monthly-detail-body');
  if (!rows.length) {
    container.className = 'monthly-chart empty-state';
    container.textContent = 'Aún no hay datos para mostrar.';
    detailBody.innerHTML = '<tr><td colspan="5" class="table-empty">Aún no hay historial mensual.</td></tr>';
    return;
  }
  const chartRows = rows.slice(-12);
  const max = Math.max(...chartRows.flatMap((row) => [Number(row.income), Number(row.expenses)]), 1);
  const half = max / 2;
  container.className = 'monthly-chart';
  container.innerHTML = `
    <div class="monthly-canvas-wrap">
      <div class="monthly-gridlines" aria-hidden="true">
        <div class="monthly-gridline"><span>${escapeHtml(compactCurrency.format(max))}</span></div>
        <div class="monthly-gridline"><span>${escapeHtml(compactCurrency.format(half))}</span></div>
        <div class="monthly-gridline"><span>$0</span></div>
      </div>
      <div class="monthly-bars-stage">
        ${chartRows.map((row, idx) => {
          const income = Number(row.income || 0);
          const expenses = Number(row.expenses || 0);
          const incomeHeight = Math.max((income / max) * 100, 2);
          const expenseHeight = Math.max((expenses / max) * 100, 2);
          const label = new Intl.DateTimeFormat('es-CL', { month: 'short' }).format(new Date(`${row.month}-02T12:00:00`));
          return `
            <div class="month-group" data-month-idx="${idx}">
              <div class="month-bars">
                <div class="month-bar month-bar-income" style="height:${incomeHeight}%;animation-delay:${idx * 28}ms"></div>
                <div class="month-bar month-bar-expense" style="height:${expenseHeight}%;animation-delay:${idx * 28 + 40}ms"></div>
              </div>
              <div class="month-label">${escapeHtml(label)}</div>
            </div>`;
        }).join('')}
      </div>
    </div>`;

  container.querySelectorAll('.month-group').forEach((group) => {
    const row = chartRows[Number(group.dataset.monthIdx)];
    const income = Number(row.income || 0);
    const expenses = Number(row.expenses || 0);
    const net = Number(row.net ?? (income - expenses));
    const savePct = income > 0 ? Math.round((net / income) * 100) : 0;
    const tipHtml = `
      <div class="chart-tooltip-title">${escapeHtml(formatMonthLong(row.month))}</div>
      <div class="chart-tooltip-row"><span><i class="chart-tooltip-dot" style="background:#10b981"></i>Ingresos</span><b>${currency.format(income)}</b></div>
      <div class="chart-tooltip-row"><span><i class="chart-tooltip-dot" style="background:#818cf8"></i>Gastos</span><b>${currency.format(expenses)}</b></div>
      <div class="chart-tooltip-row"><span>Resultado</span><b style="color:${net >= 0 ? 'var(--positive)' : 'var(--negative)'}">${net >= 0 ? '+' : '−'}${currency.format(Math.abs(net))} (${savePct}%)</b></div>`;
    group.addEventListener('mouseenter', (e) => showChartTooltip(e, tipHtml));
    group.addEventListener('mousemove', positionChartTooltip);
    group.addEventListener('mouseleave', hideChartTooltip);
  });

  detailBody.innerHTML = [...rows].reverse().map((row) => {
    const net = Number(row.net || 0);
    const monthLabel = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' })
      .format(new Date(`${row.month}-02T12:00:00`));
    return `<tr>
      <td class="month-name">${escapeHtml(monthLabel)}</td>
      <td class="amount-column movement-income">${currency.format(row.income || 0)}</td>
      <td class="amount-column movement-expense">${currency.format(row.expenses || 0)}</td>
      <td class="amount-column ${net >= 0 ? 'movement-income' : 'movement-expense'}">${currency.format(net)}</td>
      <td class="amount-column">${Number(row.movement_count || 0)}</td>
    </tr>`;
  }).join('');
}

function renderGoals(goals) {
  const panel = document.querySelector('#goals-panel');
  const grid = document.querySelector('#goals-grid');
  if (!panel || !grid) return;
  state.goals = Array.isArray(goals) ? goals : [];
  if (!state.goals.length) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  const totalSaved = state.goals.reduce((s, g) => s + Number(g.currentAmount || 0), 0);
  const totalTarget = state.goals.reduce((s, g) => s + Number(g.targetAmount || 0), 0);
  const summaryEl = document.querySelector('#goals-summary-copy');
  if (summaryEl) {
    summaryEl.textContent = `Acumulado total en metas: ${currency.format(totalSaved)} de ${currency.format(totalTarget)}`;
  }
  const UF_REF = 41500;
  const ringR = 27;
  const ringCirc = 2 * Math.PI * ringR;
  grid.innerHTML = state.goals.map((goal) => {
    const isLong = goal.horizon === 'long';
    const pct = Math.min(Math.max(Number(goal.progressPct || 0), 0), 100);
    const dashOffset = ringCirc * (1 - pct / 100);
    const ufLabel = isLong ? ` · ~${Math.round(goal.targetAmount / UF_REF).toLocaleString('es-CL')} UF` : '';
    const eta = goal.remaining <= 0
      ? 'Meta cumplida ✓'
      : goal.monthsLeft != null
        ? `~${goal.monthsLeft} mes${goal.monthsLeft === 1 ? '' : 'es'} · ${compactCurrency.format(goal.monthlyContribution)}/mes`
        : 'Define aporte mensual';
    return `
      <article class="goal-card ${isLong ? 'goal-card-long' : 'goal-card-short'}">
        <div class="goal-card-head">
          <div>
            <span class="goal-horizon-tag">${isLong ? 'LARGO PLAZO' : 'CORTO PLAZO'}</span>
            <h4>${escapeHtml(goal.name)}</h4>
          </div>
          <button class="button button-secondary goal-edit-btn" type="button" data-edit-goal="${escapeHtml(goal.id)}">Actualizar</button>
        </div>
        <div class="goal-body-row">
          <div class="goal-ring-wrap" aria-hidden="true">
            <svg class="goal-ring-svg" viewBox="0 0 68 68">
              <circle class="goal-ring-bg" cx="34" cy="34" r="${ringR}"></circle>
              <circle class="goal-ring-fg" cx="34" cy="34" r="${ringR}" stroke-dasharray="${ringCirc.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"></circle>
            </svg>
            <span class="goal-ring-label">${Math.round(pct)}%</span>
          </div>
          <div class="goal-numbers-col">
            <div class="goal-amounts">
              <strong>${currency.format(goal.currentAmount)}</strong>
              <span>de ${currency.format(goal.targetAmount)}${ufLabel}</span>
            </div>
            <div class="goal-progress-wrap">
              <div class="goal-progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
        </div>
        <div class="goal-meta">
          <span>Faltan <b>${currency.format(goal.remaining)}</b></span>
          <span class="goal-eta-pill">${escapeHtml(eta)}</span>
        </div>
        ${goal.notes ? `<p class="goal-notes">${escapeHtml(goal.notes)}</p>` : ''}
      </article>`;
  }).join('');
  grid.querySelectorAll('[data-edit-goal]').forEach((btn) => {
    btn.addEventListener('click', () => openGoalDialog(btn.dataset.editGoal));
  });
}

function openGoalDialog(goalId) {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal) return;
  document.querySelector('#goal-dialog-title').textContent = goal.name;
  document.querySelector('#goal-id').value = goal.id;
  document.querySelector('#goal-horizon').value = goal.horizon;
  document.querySelector('#goal-name').value = goal.name;
  document.querySelector('#goal-current').value = Math.round(goal.currentAmount || 0);
  document.querySelector('#goal-target').value = Math.round(goal.targetAmount || 0);
  document.querySelector('#goal-monthly').value = Math.round(goal.monthlyContribution || 0);
  document.querySelector('#goal-notes').value = goal.notes || '';
  document.querySelector('#goal-error').hidden = true;
  document.querySelector('#goal-dialog').showModal();
}

function formatMonthShort(month) {
  if (!month || typeof month !== 'string') return '—';
  const d = new Date(`${month.slice(0, 7)}-01T12:00:00`);
  if (Number.isNaN(d.getTime())) return month;
  return new Intl.DateTimeFormat('es-CL', { month: 'short', year: '2-digit' }).format(d);
}

function formatMonthLong(month) {
  if (!month || typeof month !== 'string') return '—';
  const d = new Date(`${month.slice(0, 7)}-01T12:00:00`);
  if (Number.isNaN(d.getTime())) return month;
  return new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(d);
}

function renderNightlife(data) {
  const panel = document.querySelector('#nightlife-panel');
  if (!panel || !data) return;
  const total = Number(data.combinedTotal || 0);
  const alcohol = Number(data.alcoholTotal || 0);
  const fiesta = Number(data.fiestaTotal || 0);
  const allTime = data.allTime || { total: 0, alcohol: 0, fiesta: 0, count: 0 };

  document.querySelector('#nightlife-total').textContent = currency.format(total);
  document.querySelector('#nightlife-share').textContent =
    `${data.combinedCount || 0} compra(s) · ${data.pctOfIncome || 0}% de tus ingresos`;
  document.querySelector('#nightlife-badge').textContent = `${data.pctOfExpenses || 0}% de tus gastos`;
  const streakEl = document.querySelector('#nightlife-streak');
  if (streakEl) {
    if (data.daysSinceLast == null) {
      streakEl.hidden = true;
    } else {
      const days = Number(data.daysSinceLast);
      streakEl.hidden = false;
      streakEl.textContent = days === 0
        ? '0 días limpio (gasto hoy)'
        : `${days} día${days === 1 ? '' : 's'} sin Alcohol ni Fiesta`;
      streakEl.classList.toggle('is-clean', days >= 1);
    }
  }
  document.querySelector('#nightlife-alcohol').textContent = currency.format(alcohol);
  document.querySelector('#nightlife-alcohol-detail').textContent =
    `${data.alcoholCount || 0} compra(s)${total > 0 ? ` · ${Math.round((alcohol / total) * 100)}% del daño` : ''}`;
  document.querySelector('#nightlife-fiesta').textContent = currency.format(fiesta);
  document.querySelector('#nightlife-fiesta-detail').textContent =
    `${data.fiestaCount || 0} compra(s)${total > 0 ? ` · ${Math.round((fiesta / total) * 100)}% del daño` : ''}`;
  document.querySelector('#nightlife-alltime').textContent = currency.format(allTime.total || 0);
  document.querySelector('#nightlife-worst').textContent = data.worstMonth && data.worstMonth.total > 0
    ? `Peor mes: ${formatMonthLong(data.worstMonth.month)} (${currency.format(data.worstMonth.total)})`
    : 'Peor mes: sin registros aún';

  const splitWrap = document.querySelector('#nightlife-split-wrap');
  if (total > 0) {
    const alcPct = Math.round((alcohol / total) * 100);
    const fiePct = 100 - alcPct;
    splitWrap.hidden = false;
    document.querySelector('#nightlife-split-alcohol').textContent = `Alcohol ${alcPct}% (${currency.format(alcohol)})`;
    document.querySelector('#nightlife-split-fiesta').textContent = `Fiesta ${fiePct}% (${currency.format(fiesta)})`;
    document.querySelector('#nightlife-split-alcohol-bar').style.width = `${alcPct}%`;
    document.querySelector('#nightlife-split-fiesta-bar').style.width = `${fiePct}%`;
  } else {
    splitWrap.hidden = true;
  }

  const chart = document.querySelector('#nightlife-chart');
  const rows = Array.isArray(data.monthly) ? data.monthly : [];
  const hasAny = rows.some((row) => Number(row.total) > 0);
  if (!hasAny) {
    chart.className = 'nightlife-chart empty-state';
    chart.textContent = 'Aún no hay gastos en Alcohol o Fiesta en este rango.';
  } else {
    const max = Math.max(...rows.map((row) => Number(row.total || 0)), 1);
    const worstMonth = data.worstMonth?.month;
    chart.className = 'nightlife-chart';
    chart.innerHTML = rows.map((row, idx) => {
      const alcVal = Number(row.alcohol || 0);
      const fieVal = Number(row.fiesta || 0);
      const totVal = Number(row.total || 0);
      const alcH = alcVal > 0 ? Math.max((alcVal / max) * 100, 3) : 0;
      const fieH = fieVal > 0 ? Math.max((fieVal / max) * 100, 3) : 0;
      const isWorst = totVal > 0 && row.month === worstMonth;
      return `
        <div class="nightlife-col${isWorst ? ' nightlife-col-worst' : ''}" data-nl-idx="${idx}">
          <span class="nightlife-col-val">${totVal > 0 ? compactCurrency.format(totVal) : '—'}</span>
          <div class="nightlife-stack">
            ${fieH > 0 ? `<div class="nightlife-bar nightlife-bar-fiesta" style="height:${fieH}%;animation-delay:${idx * 25}ms"></div>` : ''}
            ${alcH > 0 ? `<div class="nightlife-bar nightlife-bar-alcohol" style="height:${alcH}%;animation-delay:${idx * 25 + 35}ms"></div>` : ''}
          </div>
          <span class="month-label">${escapeHtml(formatMonthShort(row.month))}</span>
        </div>`;
    }).join('');
    chart.querySelectorAll('.nightlife-col').forEach((col) => {
      const row = rows[Number(col.dataset.nlIdx)];
      const tipHtml = `
        <div class="chart-tooltip-title">${escapeHtml(formatMonthLong(row.month))}</div>
        <div class="chart-tooltip-row"><span><i class="chart-tooltip-dot" style="background:#e11d48"></i>Alcohol</span><b>${currency.format(row.alcohol || 0)}</b></div>
        <div class="chart-tooltip-row"><span><i class="chart-tooltip-dot" style="background:#f59e0b"></i>Fiesta</span><b>${currency.format(row.fiesta || 0)}</b></div>
        <div class="chart-tooltip-row"><span>Total</span><b>${currency.format(row.total || 0)}</b></div>`;
      col.addEventListener('mouseenter', (e) => showChartTooltip(e, tipHtml));
      col.addEventListener('mousemove', positionChartTooltip);
      col.addEventListener('mouseleave', hideChartTooltip);
    });
  }

  const culprits = document.querySelector('#nightlife-culprits');
  const top = Array.isArray(data.topMerchants) ? data.topMerchants : [];
  if (!top.length) {
    culprits.className = 'nightlife-culprits empty-state';
    culprits.textContent = 'Sin movimientos de Alcohol o Fiesta en el período.';
  } else {
    culprits.className = 'nightlife-culprits';
    culprits.innerHTML = top.map((item) => {
      const isAlcohol = item.bucket === 'Alcohol';
      return `
        <div class="nightlife-culprit">
          <div class="nightlife-culprit-info">
            <strong>${escapeHtml(item.name)}</strong>
            <small class="muted">
              <span class="nightlife-pill ${isAlcohol ? 'pill-alcohol' : 'pill-fiesta'}">${escapeHtml(item.bucket)}</span>
              ${item.subcategory ? ` · ${escapeHtml(item.subcategory)}` : (item.category !== item.bucket ? ` · ${escapeHtml(item.category)}` : '')} · ${item.count} compra(s)
            </small>
          </div>
          <strong class="nightlife-culprit-amount">−${currency.format(item.total)}</strong>
        </div>`;
    }).join('');
  }
}

function renderCategories(rows, subRows = []) {
  const container = document.querySelector('#category-chart');
  state.categories = rows.map((row) => row.category);
  elements.categoryFilter.innerHTML = '<option value="">Todas las categorías</option>'
    + state.categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('');
  if (!rows.length) {
    container.className = 'category-chart empty-state';
    container.textContent = 'Aún no hay gastos categorizados.';
    return;
  }
  const subsByCat = new Map();
  for (const sub of (Array.isArray(subRows) ? subRows : [])) {
    if (!sub.category || !sub.subcategory) continue;
    if (!subsByCat.has(sub.category)) subsByCat.set(sub.category, []);
    subsByCat.get(sub.category).push(sub);
  }
  const grandTotal = rows.reduce((sum, r) => sum + Number(r.total || 0), 0) || 1;
  const max = Math.max(...rows.map((row) => Number(row.total)), 1);

  // Interactive SVG Donut (Top 6 + Otros)
  const topSix = rows.slice(0, 6).map((r) => ({
    label: r.category,
    total: Number(r.total || 0),
    color: categoryColor(r.category),
  }));
  const restTotal = rows.slice(6).reduce((s, r) => s + Number(r.total || 0), 0);
  const slices = restTotal > 0
    ? [...topSix, { label: 'Otras', total: restTotal, color: '#94a3b8' }]
    : topSix;
  const r = 56;
  const circ = 2 * Math.PI * r;
  let offsetAcc = 0;
  const arcsHtml = slices.map((slice, idx) => {
    const frac = slice.total / grandTotal;
    const len = Math.max(frac * circ - 1.5, 1.5);
    const dashOffset = -offsetAcc;
    offsetAcc += frac * circ;
    return `<circle class="donut-seg" data-slice-idx="${idx}" cx="74" cy="74" r="${r}" stroke="${slice.color}" stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"></circle>`;
  }).join('');

  const quickStatsHtml = slices.slice(0, 4).map((slice, idx) => {
    const pct = Math.round((slice.total / grandTotal) * 100);
    return `
      <div class="donut-stat-pill" data-slice-idx="${idx}" data-filter-cat="${escapeHtml(slice.label)}">
        <span class="donut-stat-left"><i class="donut-swatch" style="background:${slice.color}"></i><span>${escapeHtml(slice.label)}</span></span>
        <span class="donut-stat-pct">${pct}%</span>
      </div>`;
  }).join('');

  const barsHtml = rows.slice(0, 10).map((row) => {
    const color = categoryColor(row.category);
    const subs = subsByCat.get(row.category) || [];
    const hasSubs = subs.length > 0;
    const expanded = hasSubs && Boolean(state.expandedCategories[row.category]);
    const catMax = Math.max(Number(row.total), 1);
    const subHtml = expanded ? `
      <div class="subcategory-breakdown" style="--cat-color:${color}">
        ${subs.map((sub) => `
          <div class="subcategory-row">
            <span class="subcategory-name">↳ ${escapeHtml(sub.subcategory)} <small class="muted">(${sub.count})</small></span>
            <div class="category-track subcategory-track"><div class="category-fill subcategory-fill" style="width:${Math.max((Number(sub.total) / catMax) * 100, 3)}%;--cat-color:${color}"></div></div>
            <span class="category-amount">${compactCurrency.format(sub.total)}</span>
          </div>`).join('')}
      </div>` : '';
    return `
      <div class="category-group">
        <div class="category-row${hasSubs ? ' category-row-expandable' : ''}" ${hasSubs ? `data-toggle-cat="${escapeHtml(row.category)}" role="button" tabindex="0"` : ''}>
          <span class="category-name"><i class="donut-swatch" style="background:${color}"></i><span>${escapeHtml(row.category)}</span>${hasSubs ? `<span class="cat-chevron">${expanded ? '▾' : '▸'}</span>` : ''}</span>
          <div class="category-track"><div class="category-fill" style="width:${Math.max((Number(row.total) / max) * 100, 2)}%;--cat-color:${color}"></div></div>
          <span class="category-amount">${compactCurrency.format(row.total)}</span>
        </div>
        ${subHtml}
      </div>`;
  }).join('');

  container.className = 'category-chart';
  container.innerHTML = `
    <div class="donut-wrap">
      <div class="donut-svg-box">
        <svg class="donut-svg" viewBox="0 0 148 148" aria-label="Distribución de gastos">${arcsHtml}</svg>
        <div class="donut-center">
          <small id="donut-center-label">Total gasto</small>
          <strong id="donut-center-value">${escapeHtml(compactCurrency.format(grandTotal))}</strong>
          <span id="donut-center-pct">${rows.length} categorías</span>
        </div>
      </div>
      <div class="donut-quick-stats">${quickStatsHtml}</div>
    </div>
    <div class="category-bars-list">${barsHtml}</div>`;

  const centerLabel = container.querySelector('#donut-center-label');
  const centerValue = container.querySelector('#donut-center-value');
  const centerPct = container.querySelector('#donut-center-pct');
  const resetCenter = () => {
    centerLabel.textContent = 'Total gasto';
    centerValue.textContent = compactCurrency.format(grandTotal);
    centerPct.textContent = `${rows.length} categorías`;
    container.querySelectorAll('.donut-seg.is-hovered').forEach((s) => s.classList.remove('is-hovered'));
  };
  const focusSlice = (idx) => {
    const slice = slices[idx];
    if (!slice) return;
    const pct = Math.round((slice.total / grandTotal) * 100);
    centerLabel.textContent = slice.label;
    centerValue.textContent = compactCurrency.format(slice.total);
    centerPct.textContent = `${pct}% del gasto`;
    container.querySelectorAll('.donut-seg').forEach((seg) => {
      seg.classList.toggle('is-hovered', Number(seg.dataset.sliceIdx) === idx);
    });
  };
  container.querySelectorAll('[data-slice-idx]').forEach((el) => {
    const idx = Number(el.dataset.sliceIdx);
    el.addEventListener('mouseenter', () => focusSlice(idx));
    el.addEventListener('mouseleave', resetCenter);
    el.addEventListener('click', () => {
      const cat = slices[idx]?.label;
      if (cat && cat !== 'Otras' && elements.categoryFilter) {
        elements.categoryFilter.value = cat;
        elements.categoryFilter.dispatchEvent(new Event('change'));
        document.querySelector('.movements-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  container.querySelectorAll('[data-toggle-cat]').forEach((el) => {
    const toggle = () => {
      const cat = el.dataset.toggleCat;
      state.expandedCategories[cat] = !state.expandedCategories[cat];
      renderCategories(rows, subRows);
    };
    el.addEventListener('click', toggle);
    el.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); }
    });
  });
}

const accountPurposes = [
  ['primary', 'Principal'],
  ['general', 'Uso diario / secundaria'],
  ['savings', 'Ahorro'],
  ['transport', 'Transporte'],
  ['savings_transport', 'Ahorro y transporte'],
  ['excluded', 'Solo archivo (no analizar)'],
];

function accountPurposeLabel(purpose) {
  return accountPurposes.find(([value]) => value === purpose)?.[1] || 'Uso diario / secundaria';
}

function accountPurposeOptions(selected) {
  return accountPurposes.map(([value, label]) =>
    `<option value="${value}" ${value === selected ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
}

function renderAccounts(accounts) {
  const container = document.querySelector('#accounts-list');
  const bankAccounts = accounts.filter((account) => account.type !== 'credit_card');
  const primaryAccounts = bankAccounts.filter((account) =>
    account.currency === 'CLP' && account.purpose === 'primary');
  const savingsAccounts = bankAccounts.filter((account) =>
    account.currency === 'CLP' && ['savings', 'savings_transport'].includes(account.purpose));
  const balanceAccounts = primaryAccounts.length ? primaryAccounts
    : bankAccounts.filter((account) => account.currency === 'CLP' && account.purpose === 'general');
  const totalAvailable = balanceAccounts.reduce(
    (sum, account) => sum + Number(account.available_balance || 0), 0);
  const totalSavings = savingsAccounts.reduce(
    (sum, account) => sum + Number(account.available_balance || 0), 0);
  document.querySelector('#available-balance').textContent = currency.format(totalAvailable);
  document.querySelector('#account-detail').textContent = primaryAccounts.length
    ? `Principal ${currency.format(totalAvailable)}${savingsAccounts.length ? ` · Ahorro ${currency.format(totalSavings)}` : ''}`
    : 'Define una cuenta principal';
  if (!bankAccounts.length) {
    container.className = 'accounts-list empty-state';
    container.textContent = 'Conecta Fintoc para cargar tus cuentas.';
    return;
  }
  container.className = 'accounts-list';
  container.innerHTML = bankAccounts.map((account) => `
    <article class="account-card">
      <div class="account-top">
        <span>${escapeHtml(account.connection_name || account.name || 'Institución')}</span>
        <span>•••• ${escapeHtml(account.number_last4 || '—')}</span>
      </div>
      <strong>${currency.format(account.available_balance || 0)}</strong>
      <small>${escapeHtml(account.name || account.official_name || 'Cuenta bancaria')} · ${escapeHtml(account.type || 'Cuenta')} · ${escapeHtml(account.currency || 'CLP')}</small>
      <small>${account.balance_source === 'santander_local' ? `Saldo consultado directamente ${dateLabel(account.refreshed_at)}` : account.refresh_status === 'interrupted' ? 'Atención: actualización interrumpida' : account.refreshed_at ? `Actualizada ${dateLabel(account.refreshed_at)}` : 'Sin actualización confirmada'}</small>
      <label class="account-purpose-control">Uso en FinSys
        <select data-account-purpose="${escapeHtml(account.id)}" aria-label="Uso de ${escapeHtml(account.name || 'la cuenta')}">
          ${accountPurposeOptions(account.purpose)}
        </select>
      </label>
      <small class="account-purpose-help">Actual: ${escapeHtml(accountPurposeLabel(account.purpose))}</small>
    </article>`).join('');
}

function renderCards(data) {
  state.cards = data;
  document.querySelector('#cards-billed').textContent = currency.format(data.totals.billed || 0);
  document.querySelector('#cards-unbilled').textContent = currency.format(data.totals.unbilled || 0);
  document.querySelector('#cards-unbilled-count').textContent = String(data.totals.unbilledTransactions || 0);
  document.querySelector('#cards-unexplained').textContent = currency.format(data.totals.unexplained || 0);
  const availability = document.querySelector('#cards-availability');
  const integration = data.cardIntegration || data.santanderIntegration || {};
  availability.querySelector('strong').textContent = integration.mode === 'fintoc'
    ? 'Tarjeta detectada automáticamente por Fintoc'
    : 'Tarjetas mediante estado de cuenta';
  availability.querySelector('span').textContent = integration.mode === 'fintoc'
    ? 'Las compras de la tarjeta se actualizarán junto con tus cuentas bancarias.'
    : `Fintoc detectó ${integration.detectedProducts || 0} productos conectados, pero ninguna tarjeta. Importa el CSV/cartola; FinSys recordará todo y evitará duplicados.`;
  const list = document.querySelector('#cards-list');
  list.className = data.cards.length ? 'cards-list' : 'cards-list empty-state';
  list.innerHTML = data.cards.length ? data.cards.map((card) => `<article class="card-summary">
    <div><span>${escapeHtml(card.institution_name)} · ${card.data_source === 'fintoc' ? 'Fintoc' : 'Cartola'}</span><h3>${escapeHtml(card.name)} · •••• ${escapeHtml(card.last4)}</h3></div>
    <div><span>Última cartola importada</span><strong>${card.statement_balance == null ? 'Sin cartola' : currency.format(card.statement_balance)}</strong></div>
    <div><span>Por facturar</span><strong>${currency.format(card.unbilled_spending || 0)}</strong></div>
    <div><span>Cupo estimado</span><strong>${card.availableCredit == null ? 'Sin cupo informado' : currency.format(card.availableCredit)}</strong></div>
    <div><span>Próximo vencimiento</span><strong>${card.nextDueDate ? dateLabel(card.nextDueDate) : 'Sin fecha'}</strong></div>
    <div><span>Último cierre</span><strong>${card.statement_date ? dateLabel(card.statement_date) : 'Sin fecha informada'}</strong></div>
    <div><span>Último pago bancario</span><strong>${card.latestPayment ? currency.format(card.latestPayment.amount) : 'Sin pago detectado'}</strong></div>
    <small>${card.reconciliationDifference == null
      ? 'Importa la cartola para explicar el pago.'
      : Number(card.reconciliationDifference) === 0
        ? 'Pago y estado de cuenta conciliados.'
        : `Faltan ${currency.format(card.reconciliationDifference)} por explicar.`}</small>
    <small>${card.last_imported_at ? `Última cartola: ${dateLabel(card.last_imported_at)}` : 'Aún no hay cartola importada'}</small>
    <button class="button button-secondary" data-card-pay="${card.id}" type="button">Programar pago</button>
  </article>`).join('') : data.debtAudit?.unexplained
    ? `FinSys detectó un pago de tarjeta por ${currency.format(data.debtAudit.unexplained)}, pero Santander/Fintoc no entrega sus compras. Agrega la tarjeta e importa el estado de cuenta para explicarlo.`
    : 'Agrega tu primera tarjeta.';
  document.querySelector('#card-import-card').innerHTML = data.cards.map((card) => `<option value="${card.id}">${escapeHtml(card.name)} · •••• ${escapeHtml(card.last4)}</option>`).join('');
  renderCardTransactions();
}

function renderCardTransactions() {
  const transactions = state.cards?.transactions || [];
  const visible = state.cardBillingFilter === 'all'
    ? transactions : transactions.filter((item) => item.billing_status === state.cardBillingFilter);
  const tx = document.querySelector('#card-transactions');
  tx.innerHTML = visible.length ? visible.map((item) => {
    const refund = Number(item.amount) > 0;
    const billed = item.billing_status === 'billed';
    return `<tr><td>${dateLabel(item.post_date)}</td><td>${escapeHtml(item.description)}</td><td>${escapeHtml(item.card_name)}</td><td><button class="billing-status ${billed ? 'is-billed' : 'is-unbilled'}" data-card-billing-id="${escapeHtml(item.id)}" data-card-billing-next="${billed ? 'unbilled' : 'billed'}" type="button" title="Cambiar estado">${billed ? 'Facturado' : 'Por facturar'}</button></td><td><span class="category-badge">${escapeHtml(item.category)}</span></td><td class="amount-column ${refund ? 'movement-income' : 'movement-expense'}">${refund ? '+' : '−'}${currency.format(Math.abs(item.amount))}</td></tr>`;
  }).join('') : `<tr><td colspan="6" class="table-empty">${transactions.length ? 'No hay movimientos con este estado.' : 'Aún no hay compras importadas.'}</td></tr>`;
}

async function loadCards() {
  const data = await api('/api/cards');
  renderCards(data);
  if (!state.payments) await loadPayments();
  document.querySelector('#card-payment-recipient').innerHTML = '<option value="">Vincular después</option>' + state.payments.recipients.map((r) => `<option value="${r.id}">${escapeHtml(r.name)} · ${escapeHtml(r.institution_name)}</option>`).join('');
  await loadSantanderLocal();
  await loadStatementHistory();
}

let statementHistory = [];
async function loadStatementHistory() {
  const data = await api('/api/cards/statements');
  statementHistory = data.statements;
  const select = document.querySelector('#statement-history-period');
  const previous = select.value;
  select.innerHTML = statementHistory.map((s, index) =>
    `<option value="${index}">${escapeHtml(s.statement_date)} · •••• ${escapeHtml(s.last4 || '')} · ${escapeHtml(s.currency)}</option>`).join('');
  if (previous && statementHistory[Number(previous)]) select.value = previous;
  renderStatementHistory();
}

function renderStatementHistory() {
  const item = statementHistory[Number(document.querySelector('#statement-history-period').value)];
  const summary = document.querySelector('#statement-history-summary');
  const table = document.querySelector('#statement-history-transactions');
  if (!item) {
    summary.textContent = 'Aún no hay cartolas archivadas por cierre. Puedes cargar varios PDF arriba.';
    table.innerHTML = '<tr><td colspan="4">Sin cartolas guardadas.</td></tr>';
    return;
  }
  const format = new Intl.NumberFormat('es-CL', {style: 'currency', currency: item.currency});
  const difference = item.statement_total == null ? null : Math.abs(item.statement_total - item.imported_net);
  summary.textContent = `Cierre: ${dateOnlyLabel(item.statement_date)} · Vencimiento: ${item.due_date ? dateOnlyLabel(item.due_date) : 'no informado'} · Facturado: ${item.statement_total == null ? 'no informado' : format.format(item.statement_total)} · Detalle neto: ${format.format(item.imported_net)} · ${item.transactions.length} movimientos${difference ? ` · Diferencia por revisar: ${format.format(difference)}` : ''}.`;
  table.innerHTML = item.transactions.map((t) => {
    const installment = t.installmentNumber && t.installmentTotal
      ? `${t.installmentNumber} de ${t.installmentTotal}${t.installmentTotal > t.installmentNumber ? ` · faltaban ${t.installmentTotal - t.installmentNumber}` : ' · última'}` : '—';
    return `<tr><td>${dateOnlyLabel(t.date)}</td><td>${escapeHtml(t.description)}</td><td>${escapeHtml(installment)}</td><td class="amount-column">${format.format(t.amount)}</td></tr>`;
  }).join('');
}
document.querySelector('#statement-history-period').addEventListener('change', renderStatementHistory);

async function loadSantanderLocal() {
  const data = await api('/api/bank-sync/santander/status');
  const labels = {
    not_connected: 'Aún no hay una lectura directa. Configura el conector local para consultar el banco.',
    waiting_credentials: 'Conector preparado. Esperando las credenciales en el archivo privado local.',
    running: 'Leyendo Santander. Si aparece una validación bancaria, complétala en la ventana local.',
    error: 'La lectura no se completó. Revisa el acceso bancario y pulsa Actualizar para reintentar.',
    success: 'Lectura completada.',
    partial: 'Lectura parcial: se consultaron tarjetas y saldos; faltan movimientos de cuenta para verificar todos los pagos.',
    paused: 'Conector pausado. Los ingresos automáticos están desactivados; se conserva la última lectura.',
    session_required: 'La sesión bancaria venció. El conector no volverá a ingresar automáticamente.',
  };
  const stale = data.observedAt && Date.now() - new Date(data.observedAt).getTime() > 86400000;
  const age = data.observedAt ? ` Última consulta: ${dateLabel(data.observedAt)}${stale ? ' · datos desactualizados' : ''}.` : '';
  const queue = data.requestedAt ? ' Actualización solicitada; esperando al conector local.' : '';
  const review = data.review ? ` ${data.review} movimientos requieren revisión antes de incluirse en los gastos.` : '';
  document.querySelector('#santander-sync-status').textContent = (labels[data.status] || labels.not_connected) + age + queue + review;
  document.querySelector('#santander-sync-button').disabled = ['running', 'paused', 'session_required'].includes(data.status);
  document.querySelector('#santander-bank-summary').innerHTML = data.summaries.length
    ? data.summaries.map((s) => {
      const format = new Intl.NumberFormat('es-CL', { style: 'currency', currency: s.currency });
      if (s.accountType === 'checking') {
        return `<div class="local-bank-summary"><strong>Cuenta •••• ${escapeHtml(s.last4)} · ${escapeHtml(s.currency)}</strong><p>Saldo disponible: <strong>${s.availableBalance == null ? 'Sin confirmar' : format.format(s.availableBalance)}</strong> · Saldo contable: ${s.currentBalance == null ? 'Sin informar' : format.format(s.currentBalance)}</p></div>`;
      }
      return `<div class="local-bank-summary"><strong>Tarjeta •••• ${escapeHtml(s.last4)} · ${escapeHtml(s.currency)}</strong><p>Pendiente de pago según el banco: <strong>${s.outstanding == null ? 'Sin confirmar' : format.format(s.outstanding)}</strong><br>Total facturado: ${s.statementTotal == null ? 'Sin informar' : format.format(s.statementTotal)} · Por facturar: ${s.unbilledTotal == null ? 'Ver detalle' : format.format(s.unbilledTotal)} · Pago mínimo: ${s.minimumPayment == null ? 'Sin informar' : format.format(s.minimumPayment)}</p></div>`;
    }).join('') : '<p>Deuda pendiente de pago: <strong>sin verificar en el banco</strong>. El total de una cartola anterior puede incluir importes que ya pagaste.</p>';
  const readout = data.readout;
  if (readout?.recordCount) {
    document.querySelector('#santander-bank-summary').innerHTML += readout.cards.map((card) => {
      const format = new Intl.NumberFormat('es-CL', {style: 'currency', currency: card.currency});
      const opening = card.openingBalances.length
        ? `<p>Saldo inicial mostrado por el banco: ${card.openingBalances.map((b) => format.format(b.amount)).join(', ')}. Su relación con la deuda pendiente está por verificar.</p>` : '';
      return `<div class="local-bank-summary"><strong>Detalle confirmado · •••• ${escapeHtml(card.last4)}</strong><p>${card.unbilledCount} compras por facturar observadas: <strong>${format.format(card.unbilledPurchases)}</strong> · Abonos por facturar: ${format.format(card.unbilledRefunds)}</p><p>Pagos históricos presentes en esta vista: ${format.format(card.observedPayments)}. Falta comprobar los pagos posteriores.</p>${opening}</div>`;
    }).join('');
    if (!readout.checkingMovementsVerified) {
      document.querySelector('#santander-bank-summary').innerHTML += '<p><strong>Pendiente:</strong> movimientos de cuenta corriente y conciliación de pagos recientes. El disponible después de deudas todavía es una estimación.</p>';
    }
  }
  document.querySelector('#santander-bank-movements').innerHTML = data.records.length
    ? [...data.records].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 500).map((r) => {
      const format = new Intl.NumberFormat('es-CL', { style: 'currency', currency: r.currency });
      const recordLabel = r.accountType === 'checking' ? 'Movimiento bancario'
        : /^\s*(saldo inicial|saldo anterior|saldo al cierre)/i.test(r.description) ? 'Saldo de arranque'
        : /monto cancelado|pago (de )?tarjeta|pago recibido|abono por pago/i.test(r.description) ? 'Pago observado'
        : r.billingStatus === 'billed' ? 'Facturado' : 'Por facturar';
      return `<tr><td>${dateLabel(r.date)}</td><td>•••• ${escapeHtml(r.last4)} · ${r.accountType === 'credit' ? 'Tarjeta' : 'Cuenta'}</td><td>${escapeHtml(r.description)}</td><td>${recordLabel}</td><td class="amount-column">${format.format(r.amount)}</td></tr>`;
    }).join('') : '<tr><td colspan="5">Aún no hay una lectura directa.</td></tr>';
}

document.querySelector('#santander-sync-button').addEventListener('click', async () => {
  try {
    await api('/api/bank-sync/santander/request', { method: 'POST', body: '{}' });
    await loadSantanderLocal();
    showToast('Lectura solicitada al conector local.');
  } catch (error) { showToast(error.message, true); }
});
setInterval(() => {
  if (!elements.cardsView.hidden) loadSantanderLocal().catch(() => {});
}, 10000);

async function statementFileData(file) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    if (file.size > 4_500_000) throw new Error(`${file.name}: el PDF debe pesar menos de 4,5 MB.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 32_768) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 32_768));
    }
    return api('/api/cards/parse-statement', {
      method: 'POST',
      body: JSON.stringify({ fileBase64: btoa(binary) }),
    });
  }
  const transactions = csvTransactions(await file.text());
  return {
    transactions,
    statementBalance: Math.max(Math.round(transactions.reduce(
      (sum, item) => sum + Number(item.amount || 0), 0,
    )), 0),
    dueDate: null,
    statementDate: null,
    last4: null,
    cardName: null,
  };
}

async function ensureStatementCard(parsed, knownCards) {
  const matching = parsed.last4
    ? knownCards.find((card) => card.last4 === parsed.last4)
    : knownCards.length === 1 ? knownCards[0] : null;
  if (matching) return matching;
  if (!parsed.last4) {
    throw new Error('No pude detectar la tarjeta en el archivo. Agrégala una vez y vuelve a cargar la cartola.');
  }
  const created = await api('/api/cards', {
    method: 'POST',
    body: JSON.stringify({
      name: parsed.cardName || 'Tarjeta de crédito',
      institutionName: 'Santander',
      last4: parsed.last4,
      creditLimit: '',
      closingDay: parsed.statementDate ? Number(parsed.statementDate.slice(-2)) : '',
      dueDay: parsed.dueDate ? Number(parsed.dueDate.slice(-2)) : '',
      paymentRecipientId: '',
    }),
  });
  const card = { id: created.id, last4: parsed.last4, name: parsed.cardName || 'Tarjeta de crédito' };
  knownCards.push(card);
  return card;
}

async function importStatementFiles(files) {
  const list = [...files];
  if (!list.length) return;
  const dropzone = document.querySelector('#statement-dropzone');
  const status = document.querySelector('#statement-import-status');
  dropzone.classList.add('is-loading');
  status.textContent = `Leyendo ${list.length} estado${list.length === 1 ? '' : 's'} de cuenta…`;
  try {
    if (!state.cards) await loadCards();
    const parsedFiles = [];
    for (const file of list) {
      const parsed = await statementFileData(file);
      parsedFiles.push({ file, parsed });
    }
    parsedFiles.sort((a, b) =>
      String(a.parsed.statementDate || '').localeCompare(String(b.parsed.statementDate || '')));
    const knownCards = [...(state.cards?.cards || [])];
    let inserted = 0;
    let updated = 0;
    for (const [index, entry] of parsedFiles.entries()) {
      status.textContent = `Importando ${index + 1} de ${parsedFiles.length}: ${entry.file.name}`;
      const card = await ensureStatementCard(entry.parsed, knownCards);
      const result = await api('/api/cards/import', {
        method: 'POST',
        body: JSON.stringify({
          cardId: card.id,
          billingStatus: 'billed',
          statementBalance: entry.parsed.statementBalance,
          statementDueDate: entry.parsed.dueDate,
          statementDate: entry.parsed.statementDate,
          transactions: entry.parsed.transactions,
        }),
      });
      inserted += Number(result.inserted || 0);
      updated += Number(result.updated || 0);
    }
    await Promise.all([loadCards(), refreshDashboard(), loadStatus()]);
    const unexplained = Number(state.cards?.debtAudit?.unexplained || 0);
    status.textContent = unexplained
      ? `${inserted} compras nuevas · todavía faltan ${currency.format(unexplained)} por explicar.`
      : `${inserted} compras nuevas · estados de cuenta y pago conciliados.`;
    showToast(`${parsedFiles.length} cartola${parsedFiles.length === 1 ? '' : 's'} importada${parsedFiles.length === 1 ? '' : 's'} · ${inserted} nuevas · ${updated} ya existentes.`);
  } catch (error) {
    status.textContent = error.message;
    showToast(error.message, true);
  } finally {
    dropzone.classList.remove('is-loading', 'is-dragging');
    document.querySelector('#statement-files').value = '';
  }
}

function renderMovements(movements) {
  if (!movements.length) {
    elements.movementsBody.innerHTML = '<tr><td colspan="5" class="table-empty">No hay movimientos en este rango.</td></tr>';
    return;
  }
  elements.movementsBody.innerHTML = movements.map((movement) => {
    const income = Number(movement.amount) > 0;
    const rawDesc = movement.description || 'Movimiento bancario';
    const pendingTag = movement.pending ? ' · Pendiente' : '';
    const descHtml = movement.user_note
      ? `<div class="movement-desc-note">${escapeHtml(movement.user_note)}${pendingTag}</div><div class="movement-desc-raw">${escapeHtml(rawDesc)}</div>`
      : `${escapeHtml(rawDesc)}${pendingTag}`;
    return `
      <tr class="movement-row" data-movement-id="${escapeHtml(movement.id)}" tabindex="0">
        <td>${escapeHtml(dateLabel(movement.post_date))}</td>
        <td>${descHtml}</td>
        <td>
          <span class="category-badge" style="${categoryBadgeStyle(movement.category)}">${escapeHtml(movement.category)}</span>
          ${movement.subcategory ? `<span class="subcategory-tag">${escapeHtml(movement.subcategory)}</span>` : ''}
        </td>
        <td>${escapeHtml(movement.account_name || movement.account_id)}</td>
        <td class="movement-amount ${income ? 'movement-income' : 'movement-expense'}">${income ? '+' : '−'}${currency.format(Math.abs(movement.amount))}</td>
      </tr>`;
  }).join('');
}

async function openMovementDetail(movementId) {
  try {
    const { movement } = await api(`/api/movements/${encodeURIComponent(movementId)}`);
    const income = Number(movement.amount) > 0;
    const rawDesc = movement.description || 'Movimiento bancario';
    document.querySelector('#detail-description').textContent = movement.user_note || rawDesc;
    const bankDescEl = document.querySelector('#detail-bank-description');
    if (movement.user_note) {
      bankDescEl.textContent = `Glosa bancaria: ${rawDesc}`;
      bankDescEl.hidden = false;
    } else {
      bankDescEl.textContent = '';
      bankDescEl.hidden = true;
    }
    const amount = document.querySelector('#detail-amount');
    amount.textContent = `${income ? '+' : '−'}${currency.format(Math.abs(movement.amount))}`;
    amount.className = income ? 'movement-income' : 'movement-expense';
    document.querySelector('#detail-category').textContent = movement.subcategory
      ? `${movement.category} · ${movement.subcategory}` : movement.category;
    document.querySelector('#detail-post-date').textContent = dateLabel(movement.post_date);
    document.querySelector('#detail-transaction-date').textContent = fullDateTimeLabel(movement.transaction_date);
    document.querySelector('#detail-account').textContent = `${movement.account_name || 'Cuenta'} •••• ${movement.own_account_last4 || '—'}`;
    document.querySelector('#detail-type').textContent = movement.source_type || movement.flow_type;
    document.querySelector('#detail-reference').textContent = movement.reference_id || '—';
    document.querySelector('#detail-comment').textContent = movement.bank_comment || '—';
    document.querySelector('#detail-sender').textContent = movement.sender_name
      ? `${movement.sender_name}${movement.sender_institution ? ` · ${movement.sender_institution}` : ''}${movement.sender_account_last4 ? ` •••• ${movement.sender_account_last4}` : ''}` : '—';
    document.querySelector('#detail-recipient').textContent = movement.recipient_name
      ? `${movement.recipient_name}${movement.recipient_institution ? ` · ${movement.recipient_institution}` : ''}${movement.recipient_account_last4 ? ` •••• ${movement.recipient_account_last4}` : ''}` : '—';
    document.querySelector('#detail-balance').textContent = movement.balance_after == null ? '—' : currency.format(movement.balance_after);
    document.querySelector('#detail-status').textContent = movement.pending ? 'Pendiente' : 'Contabilizado';
    state.detailMovementId = movement.id;
    const incomeCategories = ['Sueldo', 'Transferencia recibida', 'Reembolso', 'Ahorro', 'Otros ingresos'];
    document.querySelector('#detail-category-options').innerHTML =
      (income ? incomeCategories.concat(state.categories) : reviewCategories.concat(state.categories))
        .filter((category, index, list) => list.indexOf(category) === index)
        .map((category) => `<option value="${escapeHtml(category)}"></option>`).join('');
    document.querySelector('#detail-note-input').value = movement.user_note || '';
    const detailCatInput = document.querySelector('#detail-category-input');
    const detailSubInput = document.querySelector('#detail-subcategory-input');
    detailCatInput.value =
      movement.category && movement.category !== 'Sin clasificar' ? movement.category : '';
    populateDetailSubcategoryOptions(detailCatInput.value);
    detailSubInput.value = movement.subcategory || '';
    document.querySelector('#detail-apply-similar').checked = false;
    document.querySelector('#detail-categorize-error').hidden = true;
    document.querySelector('#movement-detail-dialog').showModal();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function loadSummary() {
  const query = new URLSearchParams({ from: state.from, to: state.to, view: state.period });
  const [summary, accounts] = await Promise.all([
    api(`/api/summary?${query}`),
    api('/api/accounts'),
  ]);
  const inc = summary.monthlyAvg ? summary.monthlyAvg.income : (summary.totals.income || 0);
  const exp = summary.monthlyAvg ? summary.monthlyAvg.expenses : (summary.totals.expenses || 0);
  const months = summary.monthlyAvg?.monthsCount || 1;

  document.querySelector('#total-income').textContent = currency.format(inc);
  document.querySelector('#total-expenses').textContent = currency.format(exp);
  const cashAvailableToSave = Number(summary.savings?.cashAvailableToSave || 0);
  document.querySelector('#total-net').textContent = currency.format(cashAvailableToSave);
  document.querySelector('#savings-detail').textContent =
    `Saldo ${currency.format(summary.savings?.primaryAvailableBalance || 0)} − reserva para vivir ${currency.format(summary.savings?.reservedForLiving || 0)}`;

  const otherIncome = Math.max(Number(summary.totals.income || 0) - Number(summary.totals.salary || 0), 0);
  document.querySelector('#salary-detail').textContent = months > 1
    ? `Promedio de ${months} ciclos (${currency.format(summary.totals.income || 0)} total)`
    : `Sueldo: ${currency.format(summary.totals.salary || 0)}${otherIncome ? ` · Otros abonos: ${currency.format(otherIncome)}` : ''}`;

  document.querySelector('#expense-detail').textContent = months > 1
    ? `Promedio de ${months} ciclos (${currency.format(summary.totals.expenses || 0)} total)`
    : `${summary.totals.movement_count || 0} movimientos en el ciclo`;

  const budgetCard = document.querySelector('#budget-card');
  if (budgetCard) {
    const budget = summary.budget;
    const isCycleView = state.period === 'current' || state.period === 'last';
    budgetCard.hidden = !budget || !isCycleView;
    if (budget && isCycleView) {
      const spentPct = Math.min((budget.spent / budget.lifestyleBudget) * 100, 100);
      const overBudget = budget.remaining < 0;
      const remaining = Math.abs(budget.remaining);
      const resultLabel = document.querySelector('#budget-result-label');
      const resultValue = document.querySelector('#budget-remaining');
      resultLabel.textContent = overBudget
        ? 'Exceso sobre tu presupuesto mensual'
        : 'Disponible del presupuesto mensual';
      resultValue.textContent = currency.format(remaining);
      resultValue.classList.toggle('budget-over', overBudget);
      document.querySelector('#budget-spent').textContent = currency.format(budget.spent);
      document.querySelector('#budget-limit').textContent = currency.format(budget.lifestyleBudget);
      const bar = document.querySelector('#budget-bar');
      bar.style.width = `${spentPct}%`;
      bar.style.background = overBudget ? 'var(--negative, #d64545)' : (budget.paceDelta < 0 ? '#d69a45' : '');
      const badge = document.querySelector('#budget-pace-badge');
      badge.textContent = overBudget ? 'Presupuesto excedido' : (budget.paceDelta >= 0 ? 'A ritmo ✓' : 'Ritmo acelerado');
      const totalMessage = overBudget
        ? `Te pasaste ${currency.format(remaining)} del presupuesto completo.`
        : `Te quedan ${currency.format(remaining)} para el resto del ciclo.`;
      const paceMessage = budget.paceDelta >= 0
        ? `Al día ${budget.dayOfCycle} vas ${currency.format(budget.paceDelta)} por debajo del gasto esperado para hoy.`
        : `Al día ${budget.dayOfCycle} vas ${currency.format(Math.abs(budget.paceDelta))} por encima del gasto esperado para hoy.`;
      const cycleMessage = `Ciclo ${dateOnlyLabel(budget.cycleStart)}–${dateOnlyLabel(budget.cycleEnd)}; próximo sueldo ${dateOnlyLabel(budget.nextPayDate)}.`;
      document.querySelector('#budget-detail').textContent = `${totalMessage} ${paceMessage} ${cycleMessage}`;
    }
  }

  if (summary.coverage) {
    const pct = summary.coverage.tracking_coverage_pct || 0;
    const coverageBadge = document.querySelector('#coverage-badge');
    const coverageBar = document.querySelector('#coverage-bar');
    const coveragePct = document.querySelector('#coverage-pct');
    const coverageDetail = document.querySelector('#coverage-detail');
    if (coveragePct) coveragePct.textContent = `${pct}%`;
    if (coverageBadge) coverageBadge.textContent = pct >= 70 ? 'Meta 70% ✓' : `${pct}% / 70%`;
    if (coverageBar) coverageBar.style.width = `${Math.min(pct, 100)}%`;
    if (coverageDetail) coverageDetail.textContent = `${summary.coverage.categorized_expenses} de ${summary.coverage.total_expenses} gastos trackeados`;
  }

  const leaksContainer = document.querySelector('#top-leaks-list');
  if (leaksContainer) {
    if (summary.topLeakMerchants && summary.topLeakMerchants.length) {
      leaksContainer.innerHTML = summary.topLeakMerchants.map((item) => `
        <div class="leak-item">
          <div class="leak-item-info">
            <strong>${escapeHtml(item.name)}</strong>
            <small class="muted">${escapeHtml(item.category)} · ${item.count} compra(s)</small>
          </div>
          <strong class="leak-item-amount">−${currency.format(item.total)}</strong>
        </div>
      `).join('');
      leaksContainer.classList.remove('empty-state');
    } else {
      leaksContainer.innerHTML = 'Sin compras o fugas secundarias identificadas en el rango.';
      leaksContainer.classList.add('empty-state');
    }
  }

  renderGoals(summary.goals);
  renderMonthly(summary.monthly);
  renderCategories(summary.categories, summary.subcategories);
  renderNightlife(summary.nightlife);
  renderAccounts(accounts.accounts);
}

async function loadMovements() {
  const query = new URLSearchParams({
    from: state.from,
    to: state.to,
    type: elements.typeFilter.value,
    category: elements.categoryFilter.value,
    search: elements.searchInput.value.trim(),
    limit: '500',
  });
  const data = await api(`/api/movements?${query}`);
  renderMovements(data.movements);
}

async function refreshDashboard() {
  await Promise.all([loadSummary(), loadMovements(), loadPlan(), loadAgentStatus()]);
}

function renderPlan(plan) {
  elements.expectedSalary.value = plan.expectedSalary || '';
  document.querySelector('#profile-salary').textContent = currency.format(plan.expectedSalary || 0);
  elements.targetPercent.value = plan.targetPercent || 25;
  document.querySelector('#lifestyle-budget').value = plan.lifestyleBudget || 0;
  document.querySelector('#health-insurance-monthly').value = plan.healthInsuranceMonthly || 0;
  document.querySelector('#payday-rule').value = plan.paydayRule || 'third_last_business_day';

  const housingSel = document.querySelector('#housing-select');
  const vehicleSel = document.querySelector('#vehicle-select');
  const dependentsSel = document.querySelector('#dependents-select');

  if (housingSel && plan.housing) housingSel.value = plan.housing;
  if (vehicleSel && plan.vehicle) vehicleSel.value = plan.vehicle;
  if (dependentsSel && plan.dependents) dependentsSel.value = plan.dependents;

  const estFixed = document.querySelector('#estimated-fixed-expenses');
  if (estFixed) estFixed.textContent = currency.format(plan.estimatedFixedExpenses || 0);

  document.querySelector('#average-expenses').textContent = currency.format(plan.averageExpenses || 0);
  document.querySelector('#recommended-savings').textContent = currency.format(plan.recommendedSavings || 0);
  document.querySelector('#spending-limit').textContent = currency.format(plan.spendingLimit || 0);

  const adviceEl = document.querySelector('#savings-advice');
  if (adviceEl) adviceEl.textContent = plan.savingsAdvice || 'Define tu estilo de vida para recibir recomendaciones personalizadas.';

  document.querySelector('#months-analyzed').textContent = plan.monthsAnalyzed
    ? `Promedio de ${plan.monthsAnalyzed} ${plan.monthsAnalyzed === 1 ? 'mes completo' : 'meses completos'}`
    : 'Sin meses completos disponibles';
  document.querySelector('#saving-percent-detail').textContent = `Meta: ${plan.targetPercent || 25}% del sueldo`;
}

async function loadPlan() {
  renderPlan(await api('/api/plan'));
}

function cashflowMonthLabel(month, partial) {
  const [year, monthNumber] = month.split('-');
  const label = new Date(Number(year), Number(monthNumber) - 1, 1)
    .toLocaleDateString('es-CL', { month: 'short', year: '2-digit' });
  return partial ? `${label} *` : label;
}

function renderCashflow(data) {
  const months = data.months || [];
  const chart = document.querySelector('#cashflow-chart');
  const head = document.querySelector('#cashflow-head');
  const body = document.querySelector('#cashflow-body');
  const cycleNote = document.querySelector('#cashflow-cycle-note');
  if (cycleNote) cycleNote.innerHTML = `${escapeHtml(data.cycleRule || 'Cada columna respeta tu ciclo configurado.')} Cada celda muestra <strong>real</strong> y debajo el plan.`;
  if (!months.length) {
    chart.textContent = 'Aún no hay datos suficientes.';
    head.innerHTML = '';
    body.innerHTML = '';
    return;
  }

  const cell = (actual, planned = null, options = {}) => {
    const amount = Math.round(Number(actual) || 0);
    const planAmount = planned == null || Number(planned) === 0 ? null : Math.round(Number(planned));
    const format = (value) => options.signed && value < 0
      ? `−${currency.format(Math.abs(value))}` : currency.format(Math.abs(value));
    const cls = options.signed && amount ? (amount >= 0 ? 'cf-positive' : 'cf-negative') : '';
    const planCls = options.signed && planAmount != null
      ? (planAmount >= 0 ? 'cf-plan-positive' : 'cf-plan-negative') : '';
    return `<td class="${cls} cf-plan-cell">
      <strong>${amount ? format(amount) : '—'}</strong>
      ${planAmount == null ? '' : `<small class="${planCls}">Plan ${format(planAmount)}</small>`}
    </td>`;
  };

  // Gráfico: por mes, barra de ingreso junto a barra apilada de salidas.
  const chartMonths = months.slice(-12);
  const maxValue = Math.max(...chartMonths.map((m) =>
    Math.max(m.income, m.plan?.income || 0,
      m.fixed.total + m.variable.total + m.cardPayment + Math.max(m.savings.total, 0))), 1);
  chart.classList.remove('empty-state');
  chart.innerHTML = `
    <div class="cf-legend">
      <span><i class="cf-dot cf-dot-income"></i>Ingresos</span>
      <span><i class="cf-dot cf-dot-fixed"></i>Fijos</span>
      <span><i class="cf-dot cf-dot-variable"></i>Variables</span>
      <span><i class="cf-dot cf-dot-savings"></i>Ahorro e inversión</span>
    </div>
    <div class="cf-columns">
      ${chartMonths.map((m, idx) => {
        const pct = (value) => `${Math.max((Math.max(value, 0) / maxValue) * 100, 0)}%`;
        return `
        <div class="cf-col ${m.isFuture ? 'cf-future' : ''}" data-cf-idx="${idx}">
          <div class="cf-bars">
            <div class="cf-bar cf-bar-income" style="height:${pct(m.income)};animation-delay:${idx * 25}ms"></div>
            <div class="cf-bar cf-stack">
              <div class="cf-seg cf-seg-savings" style="height:${pct(m.savings.total)}"></div>
              <div class="cf-seg cf-seg-variable" style="height:${pct(m.variable.total)}"></div>
              <div class="cf-seg cf-seg-fixed" style="height:${pct(m.fixed.total)}"></div>
            </div>
          </div>
          <span class="cf-month">${cashflowMonthLabel(m.month, m.month === data.partialMonth)}</span>
        </div>`;
      }).join('')}
    </div>`;
  chart.querySelectorAll('.cf-col').forEach((col) => {
    const m = chartMonths[Number(col.dataset.cfIdx)];
    const tipHtml = `
      <div class="chart-tooltip-title">${escapeHtml(cashflowMonthLabel(m.month, false))} (${escapeHtml(dateOnlyLabel(m.cycleStart))}–${escapeHtml(dateOnlyLabel(m.cycleEnd))})</div>
      <div class="chart-tooltip-row"><span><i class="chart-tooltip-dot" style="background:#10b981"></i>Ingresos</span><b>${currency.format(m.income || 0)}</b></div>
      <div class="chart-tooltip-row"><span><i class="chart-tooltip-dot" style="background:#6366f1"></i>Fijos</span><b>${currency.format(m.fixed.total || 0)}</b></div>
      <div class="chart-tooltip-row"><span><i class="chart-tooltip-dot" style="background:#f43f5e"></i>Variables</span><b>${currency.format(m.variable.total || 0)}</b></div>
      <div class="chart-tooltip-row"><span><i class="chart-tooltip-dot" style="background:#0ea5e9"></i>Ahorro</span><b>${currency.format(m.savings.total || 0)}</b></div>
      <div class="chart-tooltip-row"><span>Resultado real</span><b style="color:${m.result >= 0 ? 'var(--positive)' : 'var(--negative)'}">${currency.format(m.result || 0)}</b></div>`;
    col.addEventListener('mouseenter', (e) => showChartTooltip(e, tipHtml));
    col.addEventListener('mousemove', positionChartTooltip);
    col.addEventListener('mouseleave', hideChartTooltip);
  });

  // Tabla matriz: filas = conceptos, columnas = meses.
  head.innerHTML = `<tr><th>Concepto</th>${months.map((m) =>
    `<th class="amount-column ${m.isFuture ? 'cf-future' : ''}"><button class="cf-month-plan" type="button" data-cashflow-month="${m.month}" title="${dateOnlyLabel(m.cycleStart)}–${dateOnlyLabel(m.cycleEnd)}">${cashflowMonthLabel(m.month, m.month === data.partialMonth)}</button></th>`).join('')}</tr>`;

  const fixedCategories = (data.fixedCategories || []).filter((category) =>
    months.some((m) => m.fixed.items.some((item) => item.category === category)));
  const variableTotals = new Map();
  months.forEach((m) => m.variable.items.forEach((item) => {
    variableTotals.set(item.category, (variableTotals.get(item.category) || 0) + Number(item.total));
  }));
  const topVariable = [...variableTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([category]) => category);

  const itemTotal = (m, group, category) =>
    Number(m[group].items.find((item) => item.category === category)?.total || 0);
  const rows = [];
  rows.push(`<tr class="cf-row-main"><td>Ingresos</td>${months.map((m) => cell(m.income, m.plan.income)).join('')}</tr>`);
  rows.push(`<tr class="cf-row-sub"><td>Sueldo</td>${months.map((m) => cell(m.salary, m.plan.expectedSalary)).join('')}</tr>`);
  rows.push(`<tr class="cf-row-sub"><td>Bonos y otros ingresos</td>${months.map((m) => cell(m.income - m.salary, m.plan.otherIncome)).join('')}</tr>`);
  rows.push(`<tr class="cf-row-main"><td>Compromisos fijos</td>${months.map((m) => cell(m.fixed.total, m.plan.fixedCommitments)).join('')}</tr>`);
  fixedCategories.forEach((category) => {
    rows.push(`<tr class="cf-row-sub"><td>${escapeHtml(category)}</td>${months.map((m) => cell(itemTotal(m, 'fixed', category))).join('')}</tr>`);
  });
  rows.push(`<tr class="cf-row-main"><td>Pago de deudas</td>${months.map((m) => cell(m.cardPayment, m.plan.cardPayment)).join('')}</tr>`);
  rows.push(`<tr class="cf-row-main"><td>Gasto variable</td>${months.map((m) => cell(m.variable.total, m.plan.variableBudget)).join('')}</tr>`);
  topVariable.forEach((category) => {
    rows.push(`<tr class="cf-row-sub"><td>${escapeHtml(category)}</td>${months.map((m) => cell(itemTotal(m, 'variable', category))).join('')}</tr>`);
  });
  rows.push(`<tr class="cf-row-sub"><td>Otras categorías</td>${months.map((m) => {
    const listed = topVariable.reduce((sum, category) => sum + itemTotal(m, 'variable', category), 0);
    return cell(m.variable.total - listed);
  }).join('')}</tr>`);
  rows.push(`<tr class="cf-row-main"><td>Ahorro e inversión</td>${months.map((m) => cell(m.savings.total, m.plan.savingsTarget)).join('')}</tr>`);
  rows.push(`<tr class="cf-row-main"><td>Compras planificadas</td>${months.map((m) => cell(0, m.plan.plannedPurchases)).join('')}</tr>`);
  rows.push(`<tr class="cf-row-result"><td>Exceso final</td>${months.map((m) => cell(m.result, m.plan.result, { signed: true })).join('')}</tr>`);
  body.innerHTML = rows.join('');

  const focus = data.focus || {};
  document.querySelector('#cf-focus-income').textContent = currency.format(focus.expectedIncome || 0);
  document.querySelector('#cf-focus-outflow').textContent = currency.format(focus.plannedOutflow || 0);
  document.querySelector('#cf-focus-savings').textContent = currency.format(focus.savingsTarget || 0);
  document.querySelector('#cf-focus-result').textContent = currency.format(focus.plannedResult || 0);
  document.querySelector('#cf-focus-result').classList.toggle('negative', Number(focus.plannedResult) < 0);
  const focusCycle = months.find((month) => month.month === (focus.month || data.currentMonth));
  document.querySelector('#cf-focus-month').textContent = focusCycle
    ? `${cashflowMonthLabel(focusCycle.month, false)} · ${dateOnlyLabel(focusCycle.cycleStart)}–${dateOnlyLabel(focusCycle.cycleEnd)}`
    : cashflowMonthLabel(focus.month || data.currentMonth, false);
  document.querySelector('#cf-focus-spendable').textContent = `${currency.format(focus.remainingToSpend || 0)} aún disponible en gasto variable`;
  document.querySelector('#cf-focus-savings-copy').textContent = `Ahorro actual: ${currency.format(data.savingsBalance || 0)}`;
}

async function loadCashflow() {
  const monthsBack = Number(document.querySelector('#cashflow-months')?.value) || 6;
  state.cashflow = await api(`/api/cashflow?months=${monthsBack}&future=6`);
  renderCashflow(state.cashflow);
}

function openCashflowPlan(month = state.cashflow?.currentMonth) {
  const item = state.cashflow?.months.find((entry) => entry.month === month);
  if (!item) return;
  const plan = item.plan || {};
  document.querySelector('#cashflow-plan-month').value = item.month;
  document.querySelector('#cashflow-plan-salary').value = Math.round(plan.expectedSalary || 0);
  document.querySelector('#cashflow-plan-other-income').value = Math.round(plan.otherIncome || 0);
  document.querySelector('#cashflow-plan-fixed').value = Math.round(plan.fixedCommitments || 0);
  document.querySelector('#cashflow-plan-variable').value = Math.round(plan.variableBudget || 0);
  document.querySelector('#cashflow-plan-card').value = Math.round(plan.cardPayment || 0);
  document.querySelector('#cashflow-plan-savings').value = Math.round(plan.savingsTarget || 0);
  document.querySelector('#cashflow-plan-purchases').value = Math.round(plan.plannedPurchases || 0);
  document.querySelector('#cashflow-plan-notes').value = plan.purchaseNotes || '';
  document.querySelector('#cashflow-plan-repeat').checked = false;
  document.querySelector('#cashflow-plan-error').hidden = true;
  elements.cashflowPlanDialog.showModal();
}

async function loadAgentStatus() {
  const status = await api('/api/agent/status');
  document.querySelector('#agent-classified').textContent = status.classified_by_agent || 0;
  document.querySelector('#agent-patterns').textContent = status.unified_patterns || 0;
  document.querySelector('#agent-suggested').textContent = status.suggested || 0;
}

function paymentStatusLabel(status) {
  return {
    preparing: 'Preparando', ready: 'Por confirmar', succeeded: 'Pagado',
    failed: 'No disponible', expired: 'Vencido',
  }[status] || status;
}

function renderPayments(data) {
  state.payments = data;
  document.querySelector('#payments-active').textContent = data.metrics.active;
  document.querySelector('#payments-monthly').textContent = currency.format(data.metrics.monthlyCommitted);
  document.querySelector('#payments-awaiting').textContent = data.metrics.awaitingConfirmation;
  document.querySelector('#payments-due').textContent = data.metrics.due;
  const availability = document.querySelector('#payments-availability');
  availability.classList.toggle('is-ready', data.configured);
  availability.querySelector('strong').textContent = data.configured
    ? `Fintoc Pagos configurado · ${data.publicKeyMode === 'live' ? 'Producción' : 'Pruebas'}`
    : 'Falta configurar Fintoc Pagos';
  availability.querySelector('span').textContent = data.configured
    ? 'FinSys prepara cada pago; tú confirmas el destinatario y el monto en el checkout seguro de Fintoc.'
    : 'Guarda tu Public Key. Fintoc también debe habilitar Pagos Directos para tu organización.';

  const schedules = document.querySelector('#payment-schedules');
  if (!data.schedules.length) {
    schedules.className = 'payment-list empty-state';
    schedules.textContent = 'No hay pagos programados.';
  } else {
    schedules.className = 'payment-list';
    schedules.innerHTML = data.schedules.map((schedule) => {
      const latest = data.attempts.find((attempt) => attempt.schedule_id === schedule.id);
      return `<article class="payment-item">
        <div class="payment-item-main">
          <strong>${escapeHtml(schedule.name)}</strong>
          <small>${escapeHtml(schedule.recipient_name)} · ${escapeHtml(schedule.institution_name)} •••• ${escapeHtml(schedule.account_last4)} · ${schedule.frequency === 'monthly' ? 'Mensual' : 'Una vez'} · ${dateLabel(schedule.next_run)}</small>
        </div>
        <strong class="payment-item-amount">${currency.format(schedule.amount)}</strong>
        <div class="payment-item-actions">
          ${latest?.status === 'ready' && latest.redirect_url
            ? `<button class="button button-primary mini-button" data-payment-action="open" data-attempt-id="${latest.id}">Confirmar</button>`
            : `<button class="button button-primary mini-button" data-payment-action="prepare" data-schedule-id="${schedule.id}" ${schedule.active ? '' : 'disabled'}>Preparar</button>`}
          <button class="button button-secondary mini-button" data-payment-action="toggle" data-schedule-id="${schedule.id}" data-active="${!schedule.active}">${schedule.active ? 'Pausar' : 'Activar'}</button>
        </div>
      </article>`;
    }).join('');
  }

  const recipients = document.querySelector('#payment-recipients');
  if (!data.recipients.length) {
    recipients.className = 'recipient-list empty-state';
    recipients.textContent = 'No hay destinatarios.';
  } else {
    recipients.className = 'recipient-list';
    recipients.innerHTML = data.recipients.map((recipient) => `<article class="recipient-card">
      <strong>${escapeHtml(recipient.name)}</strong>
      <span>${escapeHtml(recipient.institution_name)} · ${recipient.account_type === 'checking_account' ? 'Cuenta corriente' : 'Cuenta vista'} •••• ${escapeHtml(recipient.account_last4)}</span>
    </article>`).join('');
  }

  elements.scheduleRecipient.innerHTML = data.recipients.length
    ? data.recipients.map((recipient) => `<option value="${recipient.id}">${escapeHtml(recipient.name)} · ${escapeHtml(recipient.institution_name)} •••• ${escapeHtml(recipient.account_last4)}</option>`).join('')
    : '<option value="">Primero agrega un destinatario</option>';

  const attempts = document.querySelector('#payment-attempts');
  attempts.innerHTML = data.attempts.length ? data.attempts.map((attempt) => `<tr>
    <td>${dateLabel(attempt.scheduled_for)}</td>
    <td>${escapeHtml(attempt.name)}</td>
    <td>${escapeHtml(attempt.recipient_name)}</td>
    <td><span class="payment-status status-${escapeHtml(attempt.status)}">${escapeHtml(paymentStatusLabel(attempt.status))}</span>${attempt.error_message ? `<small class="payment-error-detail">${escapeHtml(attempt.error_message)}</small>` : ''}</td>
    <td class="amount-column">${currency.format(attempt.amount)}</td>
    <td class="amount-column">${attempt.redirect_url ? `<button class="button button-secondary mini-button" data-payment-action="open" data-attempt-id="${attempt.id}">Abrir</button> <button class="button button-secondary mini-button" data-payment-action="refresh" data-attempt-id="${attempt.id}">Verificar</button>` : ''}</td>
  </tr>`).join('') : '<tr><td colspan="6" class="table-empty">Aún no hay intentos de pago.</td></tr>';
}

async function ensureInstitutionsLoaded() {
  if (!state.institutions.length) {
    const institutions = await api('/api/payments/institutions');
    state.institutions = institutions.institutions;
  }
  return state.institutions;
}

function institutionOptions() {
  return state.institutions
    .map((institution) => `<option value="${institution.id}">${escapeHtml(institution.name)}</option>`).join('');
}

async function ensureMovementInstitutionsLoaded() {
  if (!state.movementInstitutions.length) {
    const data = await api('/api/fintoc/institutions');
    state.movementInstitutions = data.institutions || [];
  }
  return state.movementInstitutions;
}

function movementInstitutionOptions(selected = '') {
  return '<option value="">Detectar automáticamente desde Fintoc</option>'
    + state.movementInstitutions.map((institution) =>
      `<option value="${institution.id}" ${institution.id === selected ? 'selected' : ''}>${escapeHtml(institution.name)}</option>`).join('');
}

async function loadPayments() {
  const alreadyLoaded = state.institutions.length > 0;
  await ensureInstitutionsLoaded();
  if (!alreadyLoaded) document.querySelector('#recipient-bank').innerHTML = institutionOptions();
  renderPayments(await api('/api/payments'));
}

function showView(view) {
  const overview = view === 'overview';
  const profile = view === 'profile';
  const payments = view === 'payments';
  const cards = view === 'cards';
  const cashflow = view === 'cashflow';
  elements.overviewView.hidden = !overview;
  if (elements.profileView) elements.profileView.hidden = !profile;
  elements.paymentsView.hidden = !payments;
  elements.cardsView.hidden = !cards;
  if (elements.cashflowView) elements.cashflowView.hidden = !cashflow;
  document.querySelectorAll('.nav-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.view === view));
  requestAnimationFrame(updateNavSlider);
  window.history.replaceState(null, '', `#${view}`);
  if (payments) loadPayments().catch((error) => showToast(error.message, true));
  if (cards) loadCards().catch((error) => showToast(error.message, true));
  if (profile) loadPlan().catch((error) => showToast(error.message, true));
  if (cashflow) loadCashflow().catch((error) => showToast(error.message, true));
}

function paymentAttempt(id) {
  return state.payments?.attempts.find((attempt) => attempt.id === id);
}

async function handlePaymentAction(button) {
  const action = button.dataset.paymentAction;
  if (action === 'open') {
    const attempt = paymentAttempt(button.dataset.attemptId);
    if (attempt?.redirect_url) window.open(attempt.redirect_url, '_blank', 'noopener,noreferrer');
    return;
  }
  let paymentWindow = null;
  button.disabled = true;
  try {
    if (action === 'prepare') {
      const schedule = state.payments.schedules.find((item) => item.id === button.dataset.scheduleId);
      if (!window.confirm(`Preparar pago de ${currency.format(schedule.amount)} a ${schedule.recipient_name}? Aún deberás confirmarlo en Fintoc.`)) return;
      paymentWindow = window.open('about:blank', '_blank');
      const result = await api(`/api/payments/schedules/${encodeURIComponent(schedule.id)}/prepare`, { method: 'POST' });
      if (paymentWindow) paymentWindow.location.href = result.redirectUrl;
      else window.open(result.redirectUrl, '_blank', 'noopener,noreferrer');
      showToast('Pago preparado. Revisa y confirma los datos en Fintoc.');
    } else if (action === 'toggle') {
      await api(`/api/payments/schedules/${encodeURIComponent(button.dataset.scheduleId)}/toggle`, {
        method: 'POST', body: JSON.stringify({ active: button.dataset.active === 'true' }),
      });
      showToast(button.dataset.active === 'true' ? 'Programación activada.' : 'Programación pausada.');
    } else if (action === 'refresh') {
      const result = await api(`/api/payments/attempts/${encodeURIComponent(button.dataset.attemptId)}/refresh`, { method: 'POST' });
      showToast(result.paymentStatus === 'succeeded' || result.status === 'finished' ? 'Pago confirmado.' : 'Fintoc todavía está procesando el pago.');
    }
    await loadPayments();
  } catch (error) {
    if (paymentWindow) paymentWindow.close();
    showToast(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function getSalaryCycleDates(period) {
  const today = new Date().toISOString().slice(0, 10);
  const calendar = state.salaryCalendar;
  if (calendar) {
    if (period === 'current') return { from: calendar.current.from, to: calendar.current.to || today };
    if (period === 'last') return { from: calendar.last.from, to: calendar.last.to };
    if (period === '3months') return { from: calendar.threeMonths.from, to: calendar.threeMonths.to || today };
    return { from: state.analysisStartDate, to: today };
  }

  // Fallback en caso de no haber movimientos de sueldo aún
  const t = new Date();
  const year = t.getFullYear();
  const month = t.getMonth();
  const day = t.getDate();
  const baseMonth = day >= 25 ? month : month - 1;

  if (period === 'current') {
    return { from: new Date(year, baseMonth, 25).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }), to: today };
  } else if (period === 'last') {
    return {
      from: new Date(year, baseMonth - 1, 25).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }),
      to: new Date(year, baseMonth, 24).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
    };
  } else if (period === '3months') {
    return { from: new Date(year, baseMonth - 2, 25).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }), to: today };
  } else {
    return { from: state.analysisStartDate, to: today };
  }
}

async function loadStatus() {
  const status = await api('/api/config/status');
  state.salaryDates = status.salaryDates || [];
  state.salaryCalendar = status.salaryCalendar || null;
  state.analysisStartDate = status.startDate || state.analysisStartDate;
  const currentCycle = state.salaryCalendar?.current;
  const cycleNote = document.querySelector('#financial-cycle-note');
  if (cycleNote && currentCycle) {
    const monthName = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' })
      .format(new Date(`${currentCycle.month}-02T12:00:00`));
    if (state.salaryCalendar.rule === 'calendar_month') {
      cycleNote.textContent = `Mes calendario ${monthName}: ${dateOnlyLabel(currentCycle.start)}–${dateOnlyLabel(currentCycle.end)}.`;
    } else {
      const source = currentCycle.startSource === 'observed' ? 'sueldo observado' : 'fecha estimada';
      cycleNote.textContent = `Mes financiero ${monthName}: ${dateOnlyLabel(currentCycle.start)}–${dateOnlyLabel(currentCycle.end)} · próximo sueldo ${dateOnlyLabel(currentCycle.nextPayDate)} (${source}).`;
    }
  }
  elements.dateFrom.min = state.analysisStartDate;
  if (!state.historyInitialized && status.startDate) {
    const cycle = getSalaryCycleDates('current');
    const defaultFrom = cycle.from > status.startDate ? cycle.from : status.startDate;

    state.from = defaultFrom;
    elements.dateFrom.value = defaultFrom;
    state.historyInitialized = true;
  }
  state.configured = status.configured;
  state.connections = status.connections || [];
  elements.syncButton.disabled = !status.configured;
  elements.secretKey.required = !status.configured;
  elements.secretKey.placeholder = status.configured ? 'Secret Key guardada' : 'sk_live_…';
  document.querySelector('#secret-key-help').textContent = status.configured
    ? 'Ya está guardada. Déjala vacía para conservarla.'
    : 'Debe comenzar con sk_live_. La Public Key pk_live_ no consulta movimientos.';
  document.querySelector('#fintoc-dialog-copy').textContent = status.configured
    ? 'Pega el Link Token nuevo. FinSys reutilizará de forma segura la Secret Key guardada.'
    : 'Ingresa las credenciales privadas de tu Dashboard Fintoc. Se validarán y guardarán cifradas.';
  const connections = state.connections;
  const essentialConnections = connections.filter((connection) =>
    ['primary', 'savings', 'savings_transport'].includes(connection.purpose));
  const essentialIds = new Set(essentialConnections.map((connection) => connection.id));
  const reconnect = connections.find((connection) =>
    ['login_required', 'inactive'].includes(connection.link_status));
  const tokenInvalid = connections.find((connection) =>
    /Link Token no es válido/i.test(connection.last_health_error || ''));
  const interrupted = connections.find((connection) => connection.refresh_status === 'interrupted');
  const stale = connections
    .filter((connection) => Number(connection.stale_days) * 24 >= Number(status.staleHours || 24))
    .sort((a, b) => Number(b.stale_days) - Number(a.stale_days))[0];
  elements.configureButton.textContent = tokenInvalid || reconnect || interrupted
    ? 'Renovar acceso Fintoc' : 'Conectar Fintoc';
  const issue = tokenInvalid || reconnect || interrupted || stale;
  const connectionIssues = connections.filter((connection) =>
    /Link Token no es válido/i.test(connection.last_health_error || '')
      || ['login_required', 'inactive'].includes(connection.link_status)
      || connection.refresh_status === 'interrupted'
      || Number(connection.stale_days) * 24 >= Number(status.staleHours || 24));
  const essentialIssues = connectionIssues.filter((connection) => essentialIds.has(connection.id));
  elements.healthBanner.hidden = !issue;
  if (issue) {
    elements.healthBanner.dataset.connectionId = issue.id;
    elements.healthTitle.textContent = `${issue.name} no está entregando movimientos nuevos`;
    if (/Link Token no es válido/i.test(issue.last_health_error || '')) {
      elements.healthCopy.textContent = 'Fintoc rotó el Link Token. Vincula nuevamente el banco para que FinSys capture y guarde el token nuevo.';
    } else if (['login_required', 'inactive'].includes(issue.link_status)) {
      elements.healthCopy.textContent = 'El banco exige volver a autenticar la conexión.';
    } else if (issue.refresh_status === 'interrupted') {
      elements.healthCopy.textContent = issue.refresh_capability === 'unavailable'
        ? 'La actualización quedó interrumpida y tu plan no permite que FinSys la fuerce.'
        : 'La actualización quedó interrumpida. FinSys seguirá intentando recuperarla.';
    } else {
      elements.healthCopy.textContent = `Fintoc lleva ${Math.floor(Number(issue.stale_days) * 24)} horas sin refrescar esta cuenta.`;
    }
    elements.healthActions.innerHTML = connectionIssues.map((connection) => {
      const pendingValid = connection.has_pending_exchange
        && (!connection.pending_exchange_expires_at
          || new Date(connection.pending_exchange_expires_at).getTime() > Date.now());
      return pendingValid
        ? `<button class="button button-secondary" type="button" data-retry-exchange="${escapeHtml(connection.id)}">Reintentar ${escapeHtml(connection.name)}</button>`
        : `<button class="button button-secondary" type="button" data-health-reconnect="${escapeHtml(connection.id)}">Vincular ${escapeHtml(connection.name)} de nuevo</button>`;
    }).join('');
  } else {
    elements.healthActions.innerHTML = '';
  }
  if (!status.configured) {
    setSyncStatus('offline', 'Sin configurar');
    setTimeout(() => {
      if (!elements.dialog.open) elements.dialog.showModal();
    }, 350);
  } else if (status.lastRun?.status === 'error') {
    setSyncStatus('error', 'Última actualización falló');
  } else if (essentialIssues.length) {
    const essentialIssue = essentialIssues[0];
    const accessExpired = /Link Token no es válido/i.test(essentialIssue.last_health_error || '')
      || ['login_required', 'inactive'].includes(essentialIssue.link_status);
    setSyncStatus('error', accessExpired
      ? `Reconecta ${essentialIssue.name}`
      : `${essentialIssue.name}: actualización pendiente`);
  } else {
    const hasPrimary = essentialConnections.some((connection) => connection.purpose === 'primary');
    const hasSavings = essentialConnections.some((connection) =>
      ['savings', 'savings_transport'].includes(connection.purpose));
    const accessLabel = hasPrimary && hasSavings
      ? 'Principal + ahorro conectados'
      : hasPrimary ? 'Banco principal conectado' : 'Fintoc conectado';
    setSyncStatus('online', status.syncing ? 'Actualizando bancos…' : accessLabel);
  }
  document.querySelector('#last-sync').textContent = dateTimeLabel(status.lastRun?.finished_at);
  elements.reviewCount.textContent = String(status.reviewCount || 0);
  elements.reviewButton.hidden = !status.reviewCount;
  if (status.configured && status.recentReviewCount > 0
      && status.recentReviewCount <= 5 && !state.reviewPromptShown) {
    state.reviewPromptShown = true;
    setTimeout(() => openReview(), 500);
  }
}

function chosenCategory() {
  return elements.customCategory.value.trim() || state.selectedCategory;
}

function chosenSubcategory() {
  return (elements.reviewSubcategory?.value || '').trim() || state.selectedSubcategory;
}

function populateDetailSubcategoryOptions(category) {
  const datalist = document.querySelector('#detail-subcategory-options');
  if (!datalist) return;
  const list = subcategoriesByCategory[category] || [];
  datalist.innerHTML = list.map((sub) => `<option value="${escapeHtml(sub)}"></option>`).join('');
}

function renderSubcategoryChoices(category) {
  if (!elements.reviewSubcategoryBox || !elements.subcategoryOptions) return;
  if (!category) {
    elements.reviewSubcategoryBox.hidden = true;
    elements.subcategoryOptions.innerHTML = '';
    return;
  }
  elements.reviewSubcategoryBox.hidden = false;
  const list = subcategoriesByCategory[category] || [];
  elements.subcategoryOptions.innerHTML = list.map((sub) =>
    `<button class="subcategory-choice${state.selectedSubcategory === sub ? ' selected' : ''}" type="button" data-subcategory="${escapeHtml(sub)}">${escapeHtml(sub)}</button>`,
  ).join('');
  elements.subcategoryOptions.querySelectorAll('.subcategory-choice').forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.dataset.subcategory;
      state.selectedSubcategory = state.selectedSubcategory === next ? '' : next;
      if (elements.reviewSubcategory) elements.reviewSubcategory.value = state.selectedSubcategory;
      elements.subcategoryOptions.querySelectorAll('.subcategory-choice').forEach((item) => {
        item.classList.toggle('selected', item.dataset.subcategory === state.selectedSubcategory);
      });
    });
  });
}

function updateReviewSubmit() {
  elements.saveCategory.disabled = !chosenCategory();
}

function renderReviewItem() {
  const movement = state.reviewQueue[state.reviewIndex];
  if (!movement) {
    elements.reviewDialog.close();
    showToast('Todos los gastos quedaron organizados.');
    loadStatus().catch(() => {});
    refreshDashboard().catch(() => {});
    return;
  }
  state.selectedCategory = '';
  state.selectedSubcategory = movement.subcategory || '';
  elements.customCategory.value = '';
  if (elements.reviewSubcategory) elements.reviewSubcategory.value = movement.subcategory || '';
  if (elements.reviewNote) elements.reviewNote.value = movement.user_note || '';
  if (elements.customCategoryDisclosure) elements.customCategoryDisclosure.open = false;
  renderSubcategoryChoices('');
  elements.reviewError.hidden = true;
  elements.splitSection.hidden = true;
  elements.splitUserAmount.value = '';
  elements.reviewPosition.textContent = `${state.reviewIndex + 1} de ${state.reviewQueue.length}`;
  elements.reviewDescription.textContent = movement.description || 'Movimiento bancario';
  elements.reviewAmount.textContent = currency.format(Math.abs(movement.amount));
  elements.reviewMeta.textContent = `${dateLabel(movement.post_date)} · ${movement.account_name || 'Cuenta'}`;
  const suggestion = document.querySelector('#review-suggestion');
  if (movement.suggested_category) {
    suggestion.hidden = false;
    suggestion.textContent = `Sugerencia del agente: ${movement.suggested_category} · ${Math.round(Number(movement.classification_confidence || 0) * 100)}% · Aceptar`;
    suggestion.onclick = () => {
      state.selectedCategory = movement.suggested_category;
      state.selectedSubcategory = '';
      if (elements.reviewSubcategory) elements.reviewSubcategory.value = '';
      elements.customCategory.value = '';
      elements.categoryOptions.querySelectorAll('.category-choice').forEach((item) => {
        item.classList.toggle('selected', item.dataset.category === movement.suggested_category);
      });
      renderSubcategoryChoices(state.selectedCategory);
      updateReviewSubmit();
    };
  } else {
    suggestion.hidden = true;
    suggestion.onclick = null;
  }
  elements.categoryOptions.innerHTML = reviewCategories
    .map((category) => `<button class="category-choice" type="button" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`)
    .join('');
  elements.categoryOptions.querySelectorAll('.category-choice').forEach((button) => {
    button.addEventListener('click', () => {
      state.selectedCategory = button.dataset.category;
      state.selectedSubcategory = '';
      if (elements.reviewSubcategory) elements.reviewSubcategory.value = '';
      elements.customCategory.value = '';
      elements.categoryOptions.querySelectorAll('.category-choice').forEach((item) => item.classList.remove('selected'));
      button.classList.add('selected');
      renderSubcategoryChoices(state.selectedCategory);
      updateReviewSubmit();
    });
  });
  updateReviewSubmit();
}

async function openReview() {
  try {
    const data = await api('/api/review?limit=500');
    state.reviewQueue = data.movements;
    state.reviewIndex = 0;
    if (!state.reviewQueue.length) {
      showToast('No quedan gastos por clasificar.');
      await loadStatus();
      return;
    }
    renderReviewItem();
    if (!elements.reviewDialog.open) elements.reviewDialog.showModal();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function openManualConnectionReconnect(connection) {
  if (!connection) {
    elements.dialog.showModal();
    return;
  }
  await ensureMovementInstitutionsLoaded();
  state.reconnectConnectionId = connection.id;
  const institution = document.querySelector('#connection-institution');
  institution.innerHTML = movementInstitutionOptions(connection.institution_id || '');
  institution.value = connection.institution_id || '';
  document.querySelector('#connection-name').value = connection.name || '';
  document.querySelector('#connection-purpose').value = connection.purpose || 'general';
  [institution, document.querySelector('#connection-name'), document.querySelector('#connection-purpose')]
    .forEach((field) => { field.disabled = true; });
  document.querySelector('#connection-dialog-title').textContent = `Reconecta ${connection.name}`;
  document.querySelector('#connection-dialog-copy').textContent = 'Pega el Link Token nuevo. La Secret Key guardada se reutilizará automáticamente.';
  elements.connectionForm.querySelector('button[type="submit"]').textContent = 'Validar y reemplazar conexión';
  elements.connectionDialog.showModal();
}

async function openConnectionReconnect(connection) {
  if (!connection) {
    elements.dialog.showModal();
    return;
  }
  try {
    if (!window.Fintoc?.create) throw new Error('El Widget de Fintoc no cargó.');
    const config = await api(`/api/connections/${encodeURIComponent(connection.id)}/widget-config`);
    if (state.fintocWidget) state.fintocWidget.destroy();
    const options = {
      publicKey: config.publicKey,
      widgetToken: config.widgetToken,
      appearance: { theme: 'light' },
      onSuccess: async (linkIntent) => {
        try {
          const exchangeToken = linkIntent?.exchangeToken || linkIntent?.exchange_token;
          showToast(`${config.name} conectado. Importando sus movimientos…`);
          const result = await api(`/api/connections/${encodeURIComponent(connection.id)}/exchange`, {
            method: 'POST', body: JSON.stringify({ exchangeToken }),
          });
          if (state.fintocWidget) state.fintocWidget.destroy();
          state.fintocWidget = null;
          await Promise.all([refreshDashboard(), loadStatus()]);
          showToast(`${result.name}: ${result.sync.insertedCount} movimientos nuevos recuperados.`);
        } catch (error) {
          showToast(error.message, true);
        }
      },
      onExit: () => {
        if (state.fintocWidget) state.fintocWidget.destroy();
        state.fintocWidget = null;
      },
    };
    state.fintocWidget = window.Fintoc.create(options);
    state.fintocWidget.open();
  } catch (error) {
    showToast('No se pudo abrir la reautenticación automática; usa el Link Token completo.', true);
    await openManualConnectionReconnect(connection);
  }
}

function resetConnectionDialog() {
  state.reconnectConnectionId = null;
  elements.connectionForm.reset();
  document.querySelector('#connection-purpose').value = 'general';
  [document.querySelector('#connection-institution'), document.querySelector('#connection-name'),
    document.querySelector('#connection-purpose')].forEach((field) => { field.disabled = false; });
  document.querySelector('#connection-dialog-title').textContent = 'Agrega una cuenta bancaria';
  document.querySelector('#connection-dialog-copy').textContent = 'Crea la conexión en Fintoc y pega el Link Token completo. Usaremos la Secret Key que ya está guardada; el token nuevo también quedará cifrado.';
  elements.connectionForm.querySelector('button[type="submit"]').textContent = 'Validar y agregar cuenta';
}

function currentConnectionIssue() {
  return state.connections.find((connection) => connection.id === elements.healthBanner.dataset.connectionId);
}

elements.configureButton.addEventListener('click', () => openConnectionReconnect(currentConnectionIssue()));
elements.healthActions.addEventListener('click', (event) => {
  const retryButton = event.target.closest('[data-retry-exchange]');
  if (retryButton) {
    retryButton.disabled = true;
    api(`/api/connections/${encodeURIComponent(retryButton.dataset.retryExchange)}/retry-exchange`, { method: 'POST' })
      .then(async (result) => {
        await Promise.all([refreshDashboard(), loadStatus()]);
        showToast(`${result.name}: intercambio recuperado correctamente.`);
      })
      .catch((error) => showToast(error.message, true))
      .finally(() => { retryButton.disabled = false; });
    return;
  }
  const button = event.target.closest('[data-health-reconnect]');
  if (!button) return;
  openConnectionReconnect(state.connections.find((connection) => connection.id === button.dataset.healthReconnect));
});
elements.closeDialog.addEventListener('click', () => elements.dialog.close());
elements.reviewButton.addEventListener('click', openReview);
elements.closeReview.addEventListener('click', () => elements.reviewDialog.close());
elements.skipReview.addEventListener('click', () => elements.reviewDialog.close());
elements.customCategory.addEventListener('input', () => {
  if (elements.customCategory.value.trim()) {
    state.selectedCategory = '';
    elements.categoryOptions.querySelectorAll('.category-choice').forEach((item) => item.classList.remove('selected'));
    renderSubcategoryChoices(elements.customCategory.value.trim());
  }
  updateReviewSubmit();
});
if (elements.reviewSubcategory) {
  elements.reviewSubcategory.addEventListener('input', () => {
    const val = elements.reviewSubcategory.value.trim();
    state.selectedSubcategory = val;
    elements.subcategoryOptions?.querySelectorAll('.subcategory-choice').forEach((item) => {
      item.classList.toggle('selected', item.dataset.subcategory === val);
    });
  });
}
document.querySelector('#detail-category-input')?.addEventListener('input', (event) => {
  populateDetailSubcategoryOptions(event.target.value.trim());
});

elements.toggleSplit.addEventListener('click', () => {
  elements.splitSection.hidden = !elements.splitSection.hidden;
  if (!elements.splitSection.hidden) {
    elements.splitUserAmount.focus();
  }
});

elements.saveSplit.addEventListener('click', async () => {
  const userAmount = elements.splitUserAmount.value;
  if (!userAmount) return;
  const movement = state.reviewQueue[state.reviewIndex];

  elements.saveSplit.disabled = true;
  elements.saveSplit.textContent = 'Dividiendo...';
  elements.reviewError.hidden = true;

  try {
    await api(`/api/movements/${movement.id}/split`, {
      method: 'POST',
      body: JSON.stringify({ userAmount, category: chosenCategory() || 'Otros gastos' })
    });
    showToast('Gasto dividido exitosamente.');
    
    state.reviewIndex++;
    if (state.reviewIndex >= state.reviewQueue.length) {
      elements.reviewDialog.close();
      await loadStatus();
      await refreshDashboard();
      showToast('¡Has clasificado todos los movimientos!');
    } else {
      renderReviewItem();
    }
  } catch (error) {
    elements.reviewError.textContent = error.message;
    elements.reviewError.hidden = false;
  } finally {
    elements.saveSplit.disabled = false;
    elements.saveSplit.textContent = 'Dividir Gasto';
  }
});

elements.reviewForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const movement = state.reviewQueue[state.reviewIndex];
  const category = chosenCategory();
  if (!movement || !category) return;
  elements.reviewError.hidden = true;
  elements.saveCategory.disabled = true;
  elements.saveCategory.textContent = 'Guardando…';
  try {
    const subcategory = chosenSubcategory();
    const note = elements.reviewNote ? elements.reviewNote.value.trim() : '';
    const result = await api(`/api/movements/${encodeURIComponent(movement.id)}/category`, {
      method: 'POST',
      body: JSON.stringify({ category, subcategory, note, applySimilar: elements.applySimilar.checked }),
    });
    const currentKey = movement.description_key;
    if (elements.applySimilar.checked && currentKey) {
      state.reviewQueue = state.reviewQueue.filter((item, index) => index <= state.reviewIndex || item.description_key !== currentKey);
    }
    state.reviewIndex += 1;
    if (result.affected > 1) showToast(`${result.affected} movimientos similares organizados.`);
    renderReviewItem();
  } catch (error) {
    elements.reviewError.textContent = error.message;
    elements.reviewError.hidden = false;
  } finally {
    elements.saveCategory.textContent = 'Guardar';
    updateReviewSubmit();
  }
});

elements.fintocForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  elements.credentialError.hidden = true;
  elements.saveCredentials.disabled = true;
  elements.saveCredentials.textContent = 'Validando y sincronizando…';
  try {
    const result = await api('/api/config/fintoc', {
      method: 'POST',
      body: JSON.stringify({
        secretKey: elements.secretKey.value,
        linkToken: elements.linkToken.value,
        name: document.querySelector('#initial-connection-name').value,
        purpose: document.querySelector('#initial-connection-purpose').value,
      }),
    });
    elements.secretKey.value = '';
    elements.linkToken.value = '';
    document.querySelector('#initial-connection-name').value = '';
    state.configured = true;
    elements.dialog.close();
    showToast(`Fintoc conectado: ${result.sync.insertedCount} movimientos nuevos.`);
    await loadStatus();
    await refreshDashboard();
    await openReview();
  } catch (error) {
    elements.credentialError.textContent = error.message;
    elements.credentialError.hidden = false;
  } finally {
    elements.saveCredentials.disabled = false;
    elements.saveCredentials.textContent = 'Validar, guardar y sincronizar';
  }
});

elements.syncButton.addEventListener('click', async () => {
  setSyncing(true);
  try {
    let bankRefreshRequested = false;
    try {
      const refresh = await api('/api/fintoc/refresh', { method: 'POST' });
      bankRefreshRequested = refresh.requested;
    } catch {
      bankRefreshRequested = false;
    }
    const result = await api('/api/sync', { method: 'POST' });
    showToast(bankRefreshRequested
      ? 'Fintoc está solicitando datos nuevos al banco. La conciliación puede tardar unos minutos.'
      : `Actualización lista: ${result.insertedCount} nuevos, ${result.updatedCount} revisados.`);
    await refreshDashboard();
    await loadStatus();
    await openReview();
  } catch (error) {
    showToast(error.message, true);
    setSyncStatus('error', 'Error de actualización');
  } finally {
    setSyncing(false);
  }
});

elements.planForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submitButton = elements.planForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const housingSel = document.querySelector('#housing-select');
    const vehicleSel = document.querySelector('#vehicle-select');
    const dependentsSel = document.querySelector('#dependents-select');

    const plan = await api('/api/plan', {
      method: 'POST',
      body: JSON.stringify({
        expectedSalary: Number(elements.expectedSalary.value),
        targetPercent: Number(elements.targetPercent.value),
        housing: housingSel ? housingSel.value : 'padres',
        vehicle: vehicleSel ? vehicleSel.value : 'transporte',
        dependents: dependentsSel ? dependentsSel.value : 'sin_cargas',
        lifestyleBudget: Number(document.querySelector('#lifestyle-budget').value) || 0,
        healthInsuranceMonthly: Number(document.querySelector('#health-insurance-monthly').value),
        paydayRule: document.querySelector('#payday-rule').value,
      }),
    });
    renderPlan(plan);
    await loadStatus();
    if (state.period !== 'custom') {
      const cycle = getSalaryCycleDates(state.period);
      state.from = cycle.from > state.analysisStartDate ? cycle.from : state.analysisStartDate;
      state.to = cycle.to;
      elements.dateFrom.value = state.from;
      elements.dateTo.value = state.to;
    }
    await loadSummary();
    showToast(`Perfil actualizado: Ahorro objetivo de ${currency.format(plan.recommendedSavings)} al mes.`);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelectorAll('.month-quick-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    document.querySelectorAll('.month-quick-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.period = btn.dataset.period;

    const cycle = getSalaryCycleDates(btn.dataset.period);
    state.from = cycle.from;
    state.to = cycle.to;
    elements.dateFrom.value = cycle.from;
    elements.dateTo.value = cycle.to;

    try {
      await refreshDashboard();
    } catch (error) {
      showToast(error.message, true);
    }
  });
});

elements.dateForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  document.querySelectorAll('.month-quick-btn').forEach((b) => b.classList.remove('active'));
  state.period = 'custom';
  const requestedFrom = elements.dateFrom.value || state.analysisStartDate;
  state.from = requestedFrom < state.analysisStartDate ? state.analysisStartDate : requestedFrom;
  elements.dateFrom.value = state.from;
  state.to = elements.dateTo.value || new Date().toISOString().slice(0, 10);
  try {
    await refreshDashboard();
  } catch (error) {
    showToast(error.message, true);
  }
});

elements.typeFilter.addEventListener('change', () => loadMovements().catch((error) => showToast(error.message, true)));
elements.categoryFilter.addEventListener('change', () => loadMovements().catch((error) => showToast(error.message, true)));
elements.searchInput.addEventListener('input', () => {
  clearTimeout(elements.searchInput.timer);
  elements.searchInput.timer = setTimeout(() => loadMovements().catch((error) => showToast(error.message, true)), 300);
});

document.querySelector('#accounts-list').addEventListener('change', async (event) => {
  const select = event.target.closest('[data-account-purpose]');
  if (!select) return;
  select.disabled = true;
  try {
    await api(`/api/accounts/${encodeURIComponent(select.dataset.accountPurpose)}/purpose`, {
      method: 'PATCH',
      body: JSON.stringify({ purpose: select.value }),
    });
    showToast(`Cuenta configurada como “${accountPurposeLabel(select.value)}”.`);
    await Promise.all([refreshDashboard(), loadStatus()]);
  } catch (error) {
    showToast(error.message, true);
    await refreshDashboard();
  }
});

elements.movementsBody.addEventListener('click', (event) => {
  const row = event.target.closest('[data-movement-id]');
  if (row) openMovementDetail(row.dataset.movementId);
});
elements.movementsBody.addEventListener('keydown', (event) => {
  const row = event.target.closest('[data-movement-id]');
  if (row && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    openMovementDetail(row.dataset.movementId);
  }
});

document.querySelectorAll('.nav-tab').forEach((tab) => {
  tab.addEventListener('click', () => showView(tab.dataset.view));
});

document.querySelector('#cashflow-months').addEventListener('change', () => {
  loadCashflow().catch((error) => showToast(error.message, true));
});
document.querySelector('#cashflow-plan-button').addEventListener('click', () => openCashflowPlan());
elements.cashflowView.addEventListener('click', (event) => {
  const button = event.target.closest('[data-cashflow-month]');
  if (button) openCashflowPlan(button.dataset.cashflowMonth);
});
elements.cashflowPlanForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errorBox = document.querySelector('#cashflow-plan-error');
  const button = event.currentTarget.querySelector('button[type="submit"]');
  errorBox.hidden = true;
  button.disabled = true;
  try {
    await api('/api/cashflow/plan', { method: 'POST', body: JSON.stringify({
      month: document.querySelector('#cashflow-plan-month').value,
      expectedSalary: Number(document.querySelector('#cashflow-plan-salary').value),
      otherIncome: Number(document.querySelector('#cashflow-plan-other-income').value),
      fixedCommitments: Number(document.querySelector('#cashflow-plan-fixed').value),
      variableBudget: Number(document.querySelector('#cashflow-plan-variable').value),
      cardPayment: Number(document.querySelector('#cashflow-plan-card').value),
      savingsTarget: Number(document.querySelector('#cashflow-plan-savings').value),
      plannedPurchases: Number(document.querySelector('#cashflow-plan-purchases').value),
      purchaseNotes: document.querySelector('#cashflow-plan-notes').value,
      repeatBase: document.querySelector('#cashflow-plan-repeat').checked,
    }) });
    elements.cashflowPlanDialog.close();
    await loadCashflow();
    showToast('Plan mensual guardado. La columna real seguirá actualizándose sola.');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#payment-config-button').addEventListener('click', () => elements.paymentConfigDialog.showModal());
document.querySelector('#new-recipient-button').addEventListener('click', () => elements.recipientDialog.showModal());
document.querySelector('#new-schedule-button').addEventListener('click', async () => {
  if (!state.payments?.recipients.length) {
    showToast('Primero guarda la cuenta del destinatario.');
    elements.recipientDialog.showModal();
    return;
  }
  document.querySelector('#schedule-date').value = new Date().toLocaleDateString('en-CA');
  elements.scheduleDialog.showModal();
});

document.querySelectorAll('[data-close-dialog]').forEach((button) => {
  button.addEventListener('click', () => document.querySelector(`#${button.dataset.closeDialog}`).close());
});

elements.paymentConfigForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = elements.paymentConfigForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/payments/config', {
      method: 'POST', body: JSON.stringify({ publicKey: elements.paymentPublicKey.value.trim() }),
    });
    elements.paymentPublicKey.value = '';
    elements.paymentConfigDialog.close();
    await loadPayments();
    showToast('Fintoc Pagos quedó configurado.');
  } catch (error) {
    showToast(error.message, true);
  } finally {
    button.disabled = false;
  }
});

elements.recipientForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errorBox = document.querySelector('#recipient-error');
  const button = elements.recipientForm.querySelector('button[type="submit"]');
  errorBox.hidden = true;
  button.disabled = true;
  try {
    await api('/api/payments/recipients', {
      method: 'POST',
      body: JSON.stringify({
        name: document.querySelector('#recipient-name').value,
        holderId: document.querySelector('#recipient-rut').value,
        institutionId: document.querySelector('#recipient-bank').value,
        accountType: document.querySelector('#recipient-account-type').value,
        accountNumber: document.querySelector('#recipient-account-number').value,
      }),
    });
    elements.recipientForm.reset();
    elements.recipientDialog.close();
    await loadPayments();
    showToast('Destinatario guardado de forma segura.');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});

elements.scheduleForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errorBox = document.querySelector('#schedule-error');
  const button = elements.scheduleForm.querySelector('button[type="submit"]');
  errorBox.hidden = true;
  button.disabled = true;
  try {
    await api('/api/payments/schedules', {
      method: 'POST',
      body: JSON.stringify({
        name: document.querySelector('#schedule-name').value,
        recipientId: elements.scheduleRecipient.value,
        amount: Number(document.querySelector('#schedule-amount').value),
        nextRun: document.querySelector('#schedule-date').value,
        frequency: document.querySelector('#schedule-frequency').value,
        autoPrepare: document.querySelector('#schedule-auto').checked,
      }),
    });
    elements.scheduleForm.reset();
    elements.scheduleDialog.close();
    await loadPayments();
    showToast('Pago programado. Se preparará al llegar la fecha.');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#payments-view').addEventListener('click', (event) => {
  const button = event.target.closest('[data-payment-action]');
  if (button) handlePaymentAction(button);
});

document.querySelector('#run-agent-button').addEventListener('click', async (event) => {
  event.currentTarget.disabled = true;
  try {
    const result = await api('/api/agent/reprocess', { method: 'POST' });
    showToast(`Agente listo: ${result.classified} movimientos organizados.`);
    await Promise.all([refreshDashboard(), loadStatus()]);
  } catch (error) { showToast(error.message, true); }
  finally { event.currentTarget.disabled = false; }
});

document.querySelector('#add-connection-button').addEventListener('click', async () => {
  resetConnectionDialog();
  await ensureMovementInstitutionsLoaded();
  document.querySelector('#connection-institution').innerHTML = movementInstitutionOptions();
  elements.connectionDialog.showModal();
});
elements.connectionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = elements.connectionForm.querySelector('button[type="submit"]');
  const errorBox = document.querySelector('#connection-error');
  errorBox.hidden = true;
  button.disabled = true;
  button.textContent = 'Validando y trayendo historial…';
  try {
    const reconnecting = state.reconnectConnectionId;
    const result = await api(reconnecting
      ? `/api/connections/${encodeURIComponent(reconnecting)}` : '/api/connections', {
      method: reconnecting ? 'PUT' : 'POST', body: JSON.stringify({
        name: document.querySelector('#connection-name').value,
        institutionId: document.querySelector('#connection-institution').value,
        purpose: document.querySelector('#connection-purpose').value,
        linkToken: document.querySelector('#connection-link-token').value,
      }) });
    elements.connectionDialog.close();
    showToast(reconnecting
      ? `${result.name} reconectado: ${result.sync.insertedCount} movimientos nuevos.`
      : `Cuenta agregada: ${result.sync.insertedCount} movimientos nuevos.`);
    resetConnectionDialog();
    await Promise.all([refreshDashboard(), loadStatus()]);
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
  finally {
    button.disabled = false;
    button.textContent = state.reconnectConnectionId ? 'Validar y reemplazar conexión' : 'Validar y agregar cuenta';
  }
});

document.querySelector('#detail-categorize-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]');
  const errorBox = document.querySelector('#detail-categorize-error');
  const category = document.querySelector('#detail-category-input').value.trim();
  const subcategory = (document.querySelector('#detail-subcategory-input')?.value || '').trim();
  const note = document.querySelector('#detail-note-input').value.trim();
  errorBox.hidden = true;
  if (!category) { errorBox.textContent = 'Escribe o selecciona una categoría.'; errorBox.hidden = false; return; }
  button.disabled = true;
  try {
    const result = await api(`/api/movements/${encodeURIComponent(state.detailMovementId)}/category`, {
      method: 'POST',
      body: JSON.stringify({ category, subcategory, note, applySimilar: document.querySelector('#detail-apply-similar').checked }),
    });
    document.querySelector('#movement-detail-dialog').close();
    showToast(result.affected > 1
      ? `Guardado: ${result.affected} movimientos actualizados.`
      : 'Categoría, subcategoría y detalle guardados.');
    await refreshDashboard();
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
  finally { button.disabled = false; }
});

document.querySelector('#goal-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errorBox = document.querySelector('#goal-error');
  const button = event.currentTarget.querySelector('button[type="submit"]');
  errorBox.hidden = true;
  button.disabled = true;
  try {
    const id = document.querySelector('#goal-id').value;
    await api(`/api/goals/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: document.querySelector('#goal-name').value.trim(),
        horizon: document.querySelector('#goal-horizon').value,
        currentAmount: Number(document.querySelector('#goal-current').value),
        targetAmount: Number(document.querySelector('#goal-target').value),
        monthlyContribution: Number(document.querySelector('#goal-monthly').value),
        notes: document.querySelector('#goal-notes').value.trim(),
      }),
    });
    document.querySelector('#goal-dialog').close();
    showToast('Meta de ahorro actualizada.');
    await refreshDashboard();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#new-card-button').addEventListener('click', () => {
  elements.cardDialog.showModal();
});
const statementDropzone = document.querySelector('#statement-dropzone');
const statementFiles = document.querySelector('#statement-files');
const cardImportKind = document.querySelector('#card-import-kind');
const cardStatementFields = document.querySelector('#card-statement-fields');
const updateCardImportKind = () => {
  cardStatementFields.hidden = cardImportKind.value !== 'billed';
};
document.querySelectorAll('[data-card-billing-filter]').forEach((button) => {
  button.addEventListener('click', () => {
    state.cardBillingFilter = button.dataset.cardBillingFilter;
    document.querySelectorAll('[data-card-billing-filter]').forEach((item) =>
      item.classList.toggle('is-active', item === button));
    renderCardTransactions();
  });
});
document.querySelector('#card-transactions').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-card-billing-id]');
  if (!button) return;
  button.disabled = true;
  try {
    await api(`/api/movements/${encodeURIComponent(button.dataset.cardBillingId)}/billing-status`, {
      method: 'PATCH',
      body: JSON.stringify({ billingStatus: button.dataset.cardBillingNext }),
    });
    await loadCards();
    showToast(button.dataset.cardBillingNext === 'billed'
      ? 'Movimiento marcado como facturado.' : 'Movimiento movido a por facturar.');
  } catch (error) {
    showToast(error.message, true);
    button.disabled = false;
  }
});
cardImportKind.addEventListener('change', updateCardImportKind);
document.querySelector('#statement-files-button').addEventListener('click', (event) => {
  event.stopPropagation();
  statementFiles.click();
});
statementDropzone.addEventListener('click', () => statementFiles.click());
statementDropzone.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    statementFiles.click();
  }
});
statementFiles.addEventListener('change', () => importStatementFiles(statementFiles.files));
statementDropzone.addEventListener('dragover', (event) => {
  event.preventDefault();
  statementDropzone.classList.add('is-dragging');
});
statementDropzone.addEventListener('dragleave', () => statementDropzone.classList.remove('is-dragging'));
statementDropzone.addEventListener('drop', (event) => {
  event.preventDefault();
  statementDropzone.classList.remove('is-dragging');
  importStatementFiles(event.dataTransfer.files);
});
document.querySelector('#import-card-button').addEventListener('click', async () => {
  if (!state.cards?.cards.length) { showToast('Primero agrega una tarjeta.'); elements.cardDialog.showModal(); return; }
  elements.cardImportForm.reset();
  cardImportKind.value = 'unbilled';
  updateCardImportKind();
  document.querySelector('#card-purchase-date').value = new Date().toLocaleDateString('en-CA');
  elements.cardImportDialog.showModal();
});

elements.cardForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errorBox = document.querySelector('#card-error'); errorBox.hidden = true;
  try {
    await api('/api/cards', { method: 'POST', body: JSON.stringify({
      name: document.querySelector('#card-name').value, institutionName: document.querySelector('#card-bank').value,
      last4: document.querySelector('#card-last4').value, creditLimit: document.querySelector('#card-limit').value,
      closingDay: document.querySelector('#card-closing-day').value, dueDay: document.querySelector('#card-due-day').value,
      paymentRecipientId: document.querySelector('#card-payment-recipient').value,
    }) });
    elements.cardForm.reset(); elements.cardDialog.close(); await loadCards(); showToast('Tarjeta agregada.');
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
});

function csvTransactions(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];
  const delimiter = lines.slice(0, 8).reduce((best, line) => {
    const semicolons = (line.match(/;/g) || []).length;
    const commas = (line.match(/,/g) || []).length;
    return semicolons > best.count ? { value: ';', count: semicolons }
      : commas > best.count ? { value: ',', count: commas } : best;
  }, { value: ';', count: -1 }).value;
  const split = (line) => {
    const values = []; let value = ''; let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (char === '"' && quoted && line[index + 1] === '"') { value += '"'; index += 1; }
      else if (char === '"') quoted = !quoted;
      else if (char === delimiter && !quoted) { values.push(value.trim()); value = ''; }
      else value += char;
    }
    values.push(value.trim());
    return values;
  };
  const normalize = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const headerIndex = lines.findIndex((line) => {
    const cells = split(line).map(normalize);
    return cells.some((cell) => cell.includes('fecha'))
      && cells.some((cell) => ['monto', 'cargo', 'importe', 'amount'].some((name) => cell.includes(name)));
  });
  if (headerIndex < 0) throw new Error('No encontré la fila de encabezados de la cartola. Debe incluir fecha y monto/cargo.');
  const headers = split(lines[headerIndex]).map(normalize);
  const find = (...names) => headers.findIndex((header) => names.some((name) => header.includes(name)));
  const dateIndex = find('fecha transaccion', 'fecha compra', 'fecha');
  const descriptionIndex = find('descripcion', 'detalle', 'comercio', 'glosa', 'establecimiento');
  const chargeIndex = find('cargo', 'debito');
  const creditIndex = find('abono', 'credito');
  const amountIndex = find('monto', 'importe', 'amount');
  const installmentIndex = find('cuota');
  if (dateIndex < 0 || descriptionIndex < 0 || (chargeIndex < 0 && amountIndex < 0)) {
    throw new Error('La cartola debe incluir fecha, descripción/comercio y monto o cargo.');
  }
  const parseAmount = (raw) => {
    const source = String(raw || '').trim();
    if (!source) return 0;
    const negative = /^-/.test(source) || /^\(.*\)$/.test(source);
    const digits = source.replace(/[^0-9,.-]/g, '');
    let normalized = digits;
    if (digits.includes(',') && digits.includes('.')) normalized = digits.replace(/\./g, '').replace(',', '.');
    else if (digits.includes(',')) normalized = digits.replace(',', '.');
    else normalized = digits.replace(/\.(?=\d{3}(?:\D|$))/g, '');
    const number = Math.abs(Number(normalized));
    return negative ? -number : number;
  };
  const transactions = [];
  for (const line of lines.slice(headerIndex + 1)) {
    const row = split(line);
    const rawDate = row[dateIndex] || '';
    const match = rawDate.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2}|\d{4})$/);
    const year = match && match[3].length === 2 ? `20${match[3]}` : match?.[3];
    const date = match ? `${year}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}` : rawDate.slice(0, 10);
    const charge = chargeIndex >= 0 ? parseAmount(row[chargeIndex]) : 0;
    const credit = creditIndex >= 0 ? parseAmount(row[creditIndex]) : 0;
    const generic = amountIndex >= 0 ? parseAmount(row[amountIndex]) : 0;
    const amount = credit ? -Math.abs(credit) : (charge || generic);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !row[descriptionIndex] || !amount) continue;
    transactions.push({ date, description: row[descriptionIndex], amount,
      installments: installmentIndex >= 0 ? row[installmentIndex] : null });
  }
  if (!transactions.length) throw new Error('No encontré compras válidas en la cartola. Revisa que sea el detalle de movimientos de la tarjeta.');
  return transactions;
}

elements.cardImportForm.addEventListener('submit', async (event) => {
  event.preventDefault(); const errorBox = document.querySelector('#card-import-error'); errorBox.hidden = true;
  try {
    let transactions = [];
    let billingStatus = cardImportKind.value;
    let statementDate = document.querySelector('#card-statement-date').value;
    const file = document.querySelector('#card-csv-file').files[0];
    if (file && (/\.pdf$/i.test(file.name) || file.type === 'application/pdf')) {
      if (file.size > 4_500_000) throw new Error('El PDF debe pesar menos de 4,5 MB.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 32_768) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 32_768));
      }
      const parsed = await api('/api/cards/parse-statement', {
        method: 'POST',
        body: JSON.stringify({ fileBase64: btoa(binary) }),
      });
      transactions = parsed.transactions;
      billingStatus = 'billed';
      cardImportKind.value = 'billed';
      updateCardImportKind();
      if (parsed.statementBalance) {
        document.querySelector('#card-statement-balance').value = parsed.statementBalance;
      }
      if (parsed.dueDate) document.querySelector('#card-statement-due-date').value = parsed.dueDate;
      if (parsed.statementDate) {
        statementDate = parsed.statementDate;
        document.querySelector('#card-statement-date').value = parsed.statementDate;
      }
    } else if (file) transactions = csvTransactions(await file.text());
    else transactions = [{ date: document.querySelector('#card-purchase-date').value, amount: document.querySelector('#card-purchase-amount').value, description: document.querySelector('#card-purchase-description').value }];
    const result = await api('/api/cards/import', { method: 'POST', body: JSON.stringify({
      cardId: document.querySelector('#card-import-card').value,
      billingStatus,
      statementBalance: document.querySelector('#card-statement-balance').value,
      statementDueDate: document.querySelector('#card-statement-due-date').value,
      statementDate,
      transactions,
    }) });
    elements.cardImportForm.reset(); elements.cardImportDialog.close(); await Promise.all([loadCards(), refreshDashboard(), loadStatus()]);
    showToast(result.billingStatus === 'unbilled'
      ? `${result.inserted} movimiento(s) registrado(s) por facturar.`
      : result.difference
      ? `${result.inserted} movimientos · faltan ${currency.format(result.difference)} para cuadrar la cartola.`
      : `${result.inserted} movimientos incorporados y cartola conciliada.`);
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
});

document.querySelector('#cards-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-card-pay]'); if (!button) return;
  const card = state.cards.cards.find((item) => item.id === button.dataset.cardPay);
  if (!card.payment_recipient_id) { showToast('Edita o vuelve a agregar la tarjeta vinculando un destinatario de pago.'); return; }
  document.querySelector('#card-payment-card-id').value = card.id;
  document.querySelector('#card-payment-title').textContent = `Pagar ${card.name}`;
  document.querySelector('#card-payment-date').value = card.nextDueDate || new Date().toLocaleDateString('en-CA');
  document.querySelector('#card-payment-amount').value = Math.round(card.month_spending);
  elements.cardPaymentDialog.showModal();
});

elements.cardPaymentForm.addEventListener('submit', async (event) => {
  event.preventDefault(); const errorBox = document.querySelector('#card-payment-error'); errorBox.hidden = true;
  try {
    const id = document.querySelector('#card-payment-card-id').value;
    await api(`/api/cards/${encodeURIComponent(id)}/schedule-payment`, { method: 'POST', body: JSON.stringify({ amount: Number(document.querySelector('#card-payment-amount').value), nextRun: document.querySelector('#card-payment-date').value, frequency: document.querySelector('#card-payment-frequency').value }) });
    elements.cardPaymentDialog.close(); showView('payments'); await loadPayments(); showToast('Pago de tarjeta programado.');
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
});

const themeToggleBtn = document.querySelector('#theme-toggle');
if (themeToggleBtn) {
  themeToggleBtn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('finsys-theme', next); } catch {}
  });
}

window.addEventListener('resize', () => requestAnimationFrame(updateNavSlider));
window.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    showView('overview');
    const search = document.querySelector('#search-input');
    if (search) {
      search.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => { search.focus(); search.select(); }, 180);
    }
  }
});

async function boot() {
  try {
    requestAnimationFrame(updateNavSlider);
    await loadStatus();
    await refreshDashboard();
    showView(['#overview', '#cashflow', '#profile', '#payments', '#cards'].includes(window.location.hash)
      ? window.location.hash.slice(1) : 'overview');
  } catch (error) {
    setSyncStatus('error', 'Servicio no disponible');
    showToast(error.message, true);
  }
}

boot();
