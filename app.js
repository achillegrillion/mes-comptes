(() => {
  'use strict';

  const STORAGE_KEY = 'mes_comptes_v1';
  const THEME_KEY = 'mes_comptes_theme';

  const CATEGORY_COLORS = [
    'var(--cat-0)',
    'var(--cat-1)',
    'var(--cat-2)',
    'var(--cat-3)',
    'var(--cat-4)',
    'var(--cat-5)'
  ];

  const COLOR_LABELS = [
    'Émeraude',
    'Terracotta',
    'Océan',
    'Ocre',
    'Framboise',
    'Olive'
  ];

  const euroFormatter = new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR'
  });

  const monthFormatter = new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric'
  });

  const shortDateFormatter = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short'
  });

  let memoryFallback = null;

  function createEmptyState() {
    return {
      version: 1,
      categories: [],
      months: {}
    };
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyState();
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch {
      return memoryFallback ? normalizeState(memoryFallback) : createEmptyState();
    }
  }

  function saveState(nextState) {
    memoryFallback = nextState;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // Fallback already retained in memoryFallback
    }
  }

  function normalizeState(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.categories) || typeof data.months !== 'object' || data.months === null) {
      return createEmptyState();
    }
    const categories = data.categories
      .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && c.name.trim().length > 0)
      .map((c) => ({
        id: c.id,
        name: c.name.trim(),
        colorIndex: Number.isInteger(c.colorIndex) && c.colorIndex >= 0 && c.colorIndex < CATEGORY_COLORS.length ? c.colorIndex : 0,
        createdAt: typeof c.createdAt === 'number' ? c.createdAt : Date.now()
      }));

    const catIds = new Set(categories.map((c) => c.id));
    const months = {};

    for (const [key, m] of Object.entries(data.months)) {
      if (!/^\d{4}-\d{2}$/.test(key) || !m || typeof m !== 'object') continue;
      const initialBudgetCents =
        m.initialBudgetCents === null || m.initialBudgetCents === undefined
          ? null
          : Number.isInteger(m.initialBudgetCents) && m.initialBudgetCents >= 0
            ? m.initialBudgetCents
            : null;

      const topUps = Array.isArray(m.topUps)
        ? m.topUps
            .filter((t) => t && typeof t.id === 'string' && Number.isInteger(t.amountCents) && t.amountCents > 0)
            .map((t) => ({
              id: t.id,
              amountCents: t.amountCents,
              note: typeof t.note === 'string' ? t.note.trim() : '',
              date: typeof t.date === 'string' ? t.date : `${key}-01`,
              createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now()
            }))
        : [];

      const expenses = Array.isArray(m.expenses)
        ? m.expenses
            .filter(
              (e) =>
                e &&
                typeof e.id === 'string' &&
                typeof e.categoryId === 'string' &&
                catIds.has(e.categoryId) &&
                Number.isInteger(e.amountCents) &&
                e.amountCents > 0
            )
            .map((e) => ({
              id: e.id,
              categoryId: e.categoryId,
              amountCents: e.amountCents,
              note: typeof e.note === 'string' ? e.note.trim() : '',
              date: typeof e.date === 'string' ? e.date : `${key}-01`,
              createdAt: typeof e.createdAt === 'number' ? e.createdAt : Date.now()
            }))
        : [];

      months[key] = { initialBudgetCents, topUps, expenses };
    }

    return { version: 1, categories, months };
  }

  function makeId(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `${prefix}_${window.crypto.randomUUID()}`;
    }
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function getCurrentMonthKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  function shiftMonthKey(monthKey, delta) {
    const [yStr, mStr] = monthKey.split('-');
    const date = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  function formatMonthLabel(monthKey) {
    const [yStr, mStr] = monthKey.split('-');
    const date = new Date(Number(yStr), Number(mStr) - 1, 1);
    return monthFormatter.format(date);
  }

  function getDefaultDateForMonth(monthKey) {
    if (monthKey === getCurrentMonthKey()) {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return `${monthKey}-01`;
  }

  function formatShortDate(isoDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
    const [y, m, d] = isoDate.split('-').map(Number);
    return shortDateFormatter.format(new Date(y, m - 1, d));
  }

  function formatCents(cents) {
    return euroFormatter.format(cents / 100);
  }

  function formatCentsForInput(cents) {
    return (cents / 100).toFixed(2).replace('.', ',');
  }

  function parseEuroToCents(raw, allowZero = false) {
    if (typeof raw !== 'string') return null;
    const cleaned = raw
      .replace(/[\s\u00A0\u202F€]/g, '')
      .replace(',', '.');

    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(cleaned)) {
      return null;
    }

    const [eurosPart = '0', centsPart = ''] = cleaned.split('.');
    const euros = eurosPart === '' ? 0 : Number.parseInt(eurosPart, 10);
    const cents = Number.parseInt(centsPart.padEnd(2, '0'), 10);
    if (!Number.isFinite(euros) || !Number.isFinite(cents)) return null;

    const total = euros * 100 + cents;
    if (!allowZero && total <= 0) return null;
    if (allowZero && total < 0) return null;
    if (total > 1000000000) return null;
    return total;
  }

  function getMonthData(monthKey) {
    return state.months[monthKey] || {
      initialBudgetCents: null,
      topUps: [],
      expenses: []
    };
  }

  function ensureMonthData(monthKey) {
    if (!state.months[monthKey]) {
      state.months[monthKey] = {
        initialBudgetCents: null,
        topUps: [],
        expenses: []
      };
    }
    return state.months[monthKey];
  }

  function computeMonthStats(monthKey) {
    const month = getMonthData(monthKey);
    const initialCents = month.initialBudgetCents ?? 0;
    const topUpsCents = month.topUps.reduce((sum, item) => sum + item.amountCents, 0);
    const totalAvailableCents = initialCents + topUpsCents;
    const totalSpentCents = month.expenses.reduce((sum, item) => sum + item.amountCents, 0);
    const remainingCents = totalAvailableCents - totalSpentCents;

    const spentByCategory = {};
    const countByCategory = {};
    for (const cat of state.categories) {
      spentByCategory[cat.id] = 0;
      countByCategory[cat.id] = 0;
    }
    for (const exp of month.expenses) {
      if (spentByCategory[exp.categoryId] === undefined) {
        spentByCategory[exp.categoryId] = 0;
        countByCategory[exp.categoryId] = 0;
      }
      spentByCategory[exp.categoryId] += exp.amountCents;
      countByCategory[exp.categoryId] += 1;
    }

    return {
      month,
      hasInitialBudget: month.initialBudgetCents !== null,
      initialCents,
      topUpsCents,
      totalAvailableCents,
      totalSpentCents,
      remainingCents,
      spentByCategory,
      countByCategory
    };
  }

  // App state
  let state = loadState();
  let activeMonth = getCurrentMonthKey();
  let activeTab = 'categories';
  let historyFilter = 'all';

  // Modal editing context
  let editingCategoryId = null;
  let selectedColorIndex = 0;
  let editingExpenseId = null;
  let selectedExpenseCategoryId = null;
  let editingTopUpId = null;
  let detailCategoryId = null;
  let pendingDeleteCategoryId = null;
  let pendingImportState = null;
  let lastUndoAction = null;
  let toastTimer = null;
  let deferredInstallPrompt = null;

  // DOM refs
  const els = {
    prevMonthBtn: document.getElementById('prevMonthBtn'),
    nextMonthBtn: document.getElementById('nextMonthBtn'),
    currentMonthLabel: document.getElementById('currentMonthLabel'),
    todayJumpBtn: document.getElementById('todayJumpBtn'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),

    desktopTabCategories: document.getElementById('desktopTabCategories'),
    desktopTabHistory: document.getElementById('desktopTabHistory'),
    desktopAddExpenseBtn: document.getElementById('desktopAddExpenseBtn'),
    mobileTabCategories: document.getElementById('mobileTabCategories'),
    mobileTabHistory: document.getElementById('mobileTabHistory'),
    mobileFabBtn: document.getElementById('mobileFabBtn'),
    mobileFabLabel: document.getElementById('mobileFabLabel'),

    remainingAmount: document.getElementById('remainingAmount'),
    budgetStatusPill: document.getElementById('budgetStatusPill'),
    budgetProgressFill: document.getElementById('budgetProgressFill'),
    availableAmount: document.getElementById('availableAmount'),
    availableDetail: document.getElementById('availableDetail'),
    spentAmount: document.getElementById('spentAmount'),
    spentDetail: document.getElementById('spentDetail'),
    setBudgetBtn: document.getElementById('setBudgetBtn'),
    topUpBtn: document.getElementById('topUpBtn'),

    categoriesView: document.getElementById('categoriesView'),
    categoriesSubtitle: document.getElementById('categoriesSubtitle'),
    newCategoryBtn: document.getElementById('newCategoryBtn'),
    distributionCard: document.getElementById('distributionCard'),
    distributionBar: document.getElementById('distributionBar'),
    distributionLegend: document.getElementById('distributionLegend'),
    categoriesContainer: document.getElementById('categoriesContainer'),

    historyView: document.getElementById('historyView'),
    historySubtitle: document.getElementById('historySubtitle'),
    filterAllBtn: document.getElementById('filterAllBtn'),
    filterExpensesBtn: document.getElementById('filterExpensesBtn'),
    filterTopUpsBtn: document.getElementById('filterTopUpsBtn'),
    historyContainer: document.getElementById('historyContainer'),

    budgetModal: document.getElementById('budgetModal'),
    budgetModalTitle: document.getElementById('budgetModalTitle'),
    budgetForm: document.getElementById('budgetForm'),
    budgetInput: document.getElementById('budgetInput'),
    budgetError: document.getElementById('budgetError'),
    copyPrevBudgetBtn: document.getElementById('copyPrevBudgetBtn'),

    topUpModal: document.getElementById('topUpModal'),
    topUpModalTitle: document.getElementById('topUpModalTitle'),
    topUpForm: document.getElementById('topUpForm'),
    topUpAmountInput: document.getElementById('topUpAmountInput'),
    topUpNoteInput: document.getElementById('topUpNoteInput'),
    topUpDateInput: document.getElementById('topUpDateInput'),
    topUpError: document.getElementById('topUpError'),

    categoryModal: document.getElementById('categoryModal'),
    categoryModalTitle: document.getElementById('categoryModalTitle'),
    categoryForm: document.getElementById('categoryForm'),
    categoryNameInput: document.getElementById('categoryNameInput'),
    categorySwatches: document.getElementById('categorySwatches'),
    categoryError: document.getElementById('categoryError'),
    categorySubmitBtn: document.getElementById('categorySubmitBtn'),

    expenseModal: document.getElementById('expenseModal'),
    expenseModalTitle: document.getElementById('expenseModalTitle'),
    expenseForm: document.getElementById('expenseForm'),
    expenseCategoryChips: document.getElementById('expenseCategoryChips'),
    expenseAmountInput: document.getElementById('expenseAmountInput'),
    expenseNoteInput: document.getElementById('expenseNoteInput'),
    expenseDateInput: document.getElementById('expenseDateInput'),
    expenseError: document.getElementById('expenseError'),
    expenseSubmitBtn: document.getElementById('expenseSubmitBtn'),

    detailModal: document.getElementById('detailModal'),
    detailDot: document.getElementById('detailDot'),
    detailModalTitle: document.getElementById('detailModalTitle'),
    detailTotal: document.getElementById('detailTotal'),
    detailAddExpenseBtn: document.getElementById('detailAddExpenseBtn'),
    detailEditCategoryBtn: document.getElementById('detailEditCategoryBtn'),
    detailDeleteCategoryBtn: document.getElementById('detailDeleteCategoryBtn'),
    detailExpensesList: document.getElementById('detailExpensesList'),

    confirmDeleteCatModal: document.getElementById('confirmDeleteCatModal'),
    confirmDeleteCatMsg: document.getElementById('confirmDeleteCatMsg'),
    confirmDeleteCatBtn: document.getElementById('confirmDeleteCatBtn'),

    settingsModal: document.getElementById('settingsModal'),
    installPwaBtn: document.getElementById('installPwaBtn'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    copyJsonBtn: document.getElementById('copyJsonBtn'),
    importFileInput: document.getElementById('importFileInput'),
    importPasteInput: document.getElementById('importPasteInput'),
    preparePasteImportBtn: document.getElementById('preparePasteImportBtn'),
    importError: document.getElementById('importError'),
    importConfirmBox: document.getElementById('importConfirmBox'),
    cancelImportBtn: document.getElementById('cancelImportBtn'),
    confirmImportBtn: document.getElementById('confirmImportBtn'),
    startResetBtn: document.getElementById('startResetBtn'),
    resetStep1: document.getElementById('resetStep1'),
    resetStep2: document.getElementById('resetStep2'),
    cancelResetBtn: document.getElementById('cancelResetBtn'),
    confirmResetBtn: document.getElementById('confirmResetBtn'),

    toast: document.getElementById('toast'),
    toastText: document.getElementById('toastText'),
    toastUndoBtn: document.getElementById('toastUndoBtn')
  };

  function applyTheme(theme) {
    const root = document.documentElement;
    if (theme === 'light' || theme === 'dark') {
      root.setAttribute('data-theme', theme);
    } else {
      root.removeAttribute('data-theme');
      theme = 'auto';
    }
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage failures
    }
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.themeChoice === theme);
    });
  }

  function initTheme() {
    let saved = 'auto';
    try {
      saved = window.localStorage.getItem(THEME_KEY) || 'auto';
    } catch {
      saved = 'auto';
    }
    applyTheme(saved);
  }

  function showToast(message, undoFn = null) {
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    lastUndoAction = undoFn;
    els.toastText.textContent = message;
    els.toastUndoBtn.hidden = !undoFn;
    els.toast.hidden = false;
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
      lastUndoAction = null;
    }, undoFn ? 4500 : 2600);
  }

  function openModal(modalEl, focusEl = null) {
    modalEl.hidden = false;
    document.body.style.overflow = 'hidden';
    if (focusEl) {
      window.requestAnimationFrame(() => {
        focusEl.focus();
        if (typeof focusEl.select === 'function' && focusEl.tagName === 'INPUT') {
          focusEl.select();
        }
      });
    }
  }

  function closeModal(modalEl) {
    modalEl.hidden = true;
    const anyOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some((m) => !m.hidden);
    if (!anyOpen) {
      document.body.style.overflow = '';
    }
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((m) => {
      m.hidden = true;
    });
    document.body.style.overflow = '';
  }

  function setActiveTab(tab) {
    activeTab = tab;
    const isCat = tab === 'categories';
    els.categoriesView.hidden = !isCat;
    els.historyView.hidden = isCat;

    els.desktopTabCategories.classList.toggle('is-active', isCat);
    els.desktopTabCategories.setAttribute('aria-selected', String(isCat));
    els.desktopTabHistory.classList.toggle('is-active', !isCat);
    els.desktopTabHistory.setAttribute('aria-selected', String(!isCat));

    els.mobileTabCategories.classList.toggle('is-active', isCat);
    els.mobileTabHistory.classList.toggle('is-active', !isCat);
  }

  function render() {
    const stats = computeMonthStats(activeMonth);
    const isCurrentMonth = activeMonth === getCurrentMonthKey();

    // Header
    els.currentMonthLabel.textContent = formatMonthLabel(activeMonth);
    els.todayJumpBtn.hidden = isCurrentMonth;

    // Quick-add expense CTA visibility / label
    const hasCategories = state.categories.length > 0;
    els.desktopAddExpenseBtn.hidden = !hasCategories;
    els.mobileFabLabel.textContent = hasCategories ? 'Dépense' : 'Catégorie';

    // Budget Hero
    els.remainingAmount.textContent = formatCents(stats.remainingCents);
    els.availableAmount.textContent = formatCents(stats.totalAvailableCents);
    els.spentAmount.textContent = formatCents(stats.totalSpentCents);

    if (stats.topUpsCents > 0) {
      els.availableDetail.textContent = `Initial ${formatCents(stats.initialCents)} + ${formatCents(stats.topUpsCents)} ajoutés`;
    } else if (stats.hasInitialBudget) {
      els.availableDetail.textContent = 'Budget de départ du mois';
    } else {
      els.availableDetail.textContent = 'Aucun budget défini';
    }

    const ratio = stats.totalAvailableCents > 0
      ? stats.totalSpentCents / stats.totalAvailableCents
      : stats.totalSpentCents > 0
        ? 1
        : 0;
    const pct = Math.round(ratio * 100);
    const barPct = Math.min(100, Math.max(0, Math.round(ratio * 100)));
    els.budgetProgressFill.style.width = `${barPct}%`;

    els.spentDetail.textContent = stats.totalAvailableCents > 0
      ? `${pct} % du budget utilisé`
      : stats.month.expenses.length === 1
        ? '1 dépense enregistrée'
        : `${stats.month.expenses.length} dépenses enregistrées`;

    // Status coloring
    els.remainingAmount.classList.remove('is-positive', 'is-warning', 'is-danger');
    els.budgetStatusPill.classList.remove('is-positive', 'is-warning', 'is-danger');
    els.budgetProgressFill.classList.remove('is-warning', 'is-danger');

    if (!stats.hasInitialBudget && stats.topUpsCents === 0 && stats.totalSpentCents === 0) {
      els.budgetStatusPill.textContent = 'Budget à définir';
    } else if (stats.remainingCents < 0) {
      els.remainingAmount.classList.add('is-danger');
      els.budgetStatusPill.classList.add('is-danger');
      els.budgetProgressFill.classList.add('is-danger');
      els.budgetStatusPill.textContent = `Dépassement de ${formatCents(Math.abs(stats.remainingCents))}`;
    } else if (stats.totalAvailableCents > 0 && stats.remainingCents <= stats.totalAvailableCents * 0.15) {
      els.remainingAmount.classList.add('is-warning');
      els.budgetStatusPill.classList.add('is-warning');
      els.budgetProgressFill.classList.add('is-warning');
      els.budgetStatusPill.textContent = 'Budget bientôt épuisé';
    } else {
      els.remainingAmount.classList.add('is-positive');
      els.budgetStatusPill.classList.add('is-positive');
      els.budgetStatusPill.textContent = 'Sous contrôle';
    }

    els.setBudgetBtn.textContent = stats.hasInitialBudget
      ? 'Modifier le budget'
      : 'Définir le budget du mois';

    renderDistribution(stats);
    renderCategories(stats);
    renderHistory(stats);

    if (detailCategoryId && !els.detailModal.hidden) {
      renderDetailModal(detailCategoryId);
    }
  }

  function renderDistribution(stats) {
    if (stats.totalSpentCents <= 0 || state.categories.length === 0) {
      els.distributionCard.hidden = true;
      els.distributionBar.replaceChildren();
      els.distributionLegend.replaceChildren();
      return;
    }

    const activeCats = state.categories
      .map((cat) => ({
        cat,
        spent: stats.spentByCategory[cat.id] || 0
      }))
      .filter((item) => item.spent > 0)
      .sort((a, b) => b.spent - a.spent);

    if (activeCats.length === 0) {
      els.distributionCard.hidden = true;
      return;
    }

    els.distributionCard.hidden = false;
    const barFragments = document.createDocumentFragment();
    const legendFragments = document.createDocumentFragment();

    for (const { cat, spent } of activeCats) {
      const share = (spent / stats.totalSpentCents) * 100;
      const color = CATEGORY_COLORS[cat.colorIndex] || CATEGORY_COLORS[0];

      const seg = document.createElement('div');
      seg.className = 'distribution-segment';
      seg.style.width = `${share}%`;
      seg.style.backgroundColor = color;
      seg.title = `${cat.name} : ${formatCents(spent)} (${Math.round(share)} %)`;
      barFragments.appendChild(seg);

      const leg = document.createElement('span');
      leg.className = 'legend-item';
      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.backgroundColor = color;
      const text = document.createElement('span');
      text.textContent = `${cat.name} · ${Math.round(share)} %`;
      leg.append(dot, text);
      legendFragments.appendChild(leg);
    }

    els.distributionBar.replaceChildren(barFragments);
    els.distributionLegend.replaceChildren(legendFragments);
  }

  function renderCategories(stats) {
    els.categoriesContainer.replaceChildren();

    if (state.categories.length === 0) {
      els.categoriesSubtitle.textContent = 'Aucune catégorie pour l\'instant — créez les vôtres librement';
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      empty.innerHTML = `
        <span class="empty-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>
            <path d="M12 10v6M9 13h6"/>
          </svg>
        </span>
        <h3 class="empty-title">Aucune catégorie créée</h3>
        <p class="empty-desc">Ajoutez vos propres catégories (ex. Courses, Loyer, Abonnements, Utilitaires) pour y ranger vos dépenses.</p>
      `;
      const cta = document.createElement('button');
      cta.type = 'button';
      cta.id = 'emptyCreateCategoryBtn';
      cta.className = 'btn btn-primary';
      cta.textContent = '+ Créer une catégorie';
      cta.addEventListener('click', () => openCategoryModal(null));
      empty.appendChild(cta);
      els.categoriesContainer.appendChild(empty);
      return;
    }

    els.categoriesSubtitle.textContent =
      state.categories.length === 1
        ? '1 catégorie personnelle · touchez + pour ajouter une dépense'
        : `${state.categories.length} catégories personnelles · touchez + pour ajouter une dépense`;

    const grid = document.createElement('div');
    grid.className = 'categories-grid';

    for (const cat of state.categories) {
      const spent = stats.spentByCategory[cat.id] || 0;
      const count = stats.countByCategory[cat.id] || 0;
      const color = CATEGORY_COLORS[cat.colorIndex] || CATEGORY_COLORS[0];
      const share = stats.totalSpentCents > 0 ? Math.round((spent / stats.totalSpentCents) * 100) : 0;

      const card = document.createElement('article');
      card.className = 'category-card';
      card.dataset.categoryId = cat.id;

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'category-main';
      mainBtn.setAttribute('aria-label', `Voir le détail de ${cat.name}`);

      const headRow = document.createElement('div');
      headRow.className = 'category-head-row';
      const dot = document.createElement('span');
      dot.className = 'category-dot';
      dot.style.backgroundColor = color;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'category-name';
      nameSpan.textContent = cat.name;
      headRow.append(dot, nameSpan);

      const amountsRow = document.createElement('div');
      amountsRow.className = 'category-amounts';
      const totalSpan = document.createElement('span');
      totalSpan.className = 'category-total tabular';
      totalSpan.textContent = formatCents(spent);
      const metaSpan = document.createElement('span');
      metaSpan.className = 'category-meta tabular';
      if (count === 0) {
        metaSpan.textContent = 'Aucune dépense';
      } else {
        const labelCount = count === 1 ? '1 dépense' : `${count} dépenses`;
        metaSpan.textContent = stats.totalSpentCents > 0 ? `${labelCount} · ${share} %` : labelCount;
      }
      amountsRow.append(totalSpan, metaSpan);

      const track = document.createElement('div');
      track.className = 'category-mini-track';
      const fill = document.createElement('div');
      fill.className = 'category-mini-fill';
      fill.style.width = `${share}%`;
      fill.style.backgroundColor = color;
      track.appendChild(fill);

      mainBtn.append(headRow, amountsRow, track);
      mainBtn.addEventListener('click', () => openCategoryDetail(cat.id));

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'quick-add-btn';
      addBtn.setAttribute('aria-label', `Ajouter une dépense dans ${cat.name}`);
      addBtn.innerHTML = `
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14"/>
        </svg>
      `;
      addBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openExpenseModal({ categoryId: cat.id });
      });

      card.append(mainBtn, addBtn);
      grid.appendChild(card);
    }

    els.categoriesContainer.appendChild(grid);
  }

  function renderHistory(stats) {
    els.historyContainer.replaceChildren();
    const catMap = new Map(state.categories.map((c) => [c.id, c]));

    const entries = [];
    if (historyFilter === 'all' || historyFilter === 'expenses') {
      for (const exp of stats.month.expenses) {
        entries.push({
          kind: 'expense',
          id: exp.id,
          categoryId: exp.categoryId,
          amountCents: exp.amountCents,
          note: exp.note,
          date: exp.date,
          createdAt: exp.createdAt
        });
      }
    }
    if (historyFilter === 'all' || historyFilter === 'topups') {
      for (const top of stats.month.topUps) {
        entries.push({
          kind: 'topup',
          id: top.id,
          amountCents: top.amountCents,
          note: top.note,
          date: top.date,
          createdAt: top.createdAt
        });
      }
    }

    entries.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt - a.createdAt;
    });

    const totalOps = stats.month.expenses.length + stats.month.topUps.length;
    els.historySubtitle.textContent =
      totalOps === 0
        ? `Aucune opération en ${formatMonthLabel(activeMonth)}`
        : `${entries.length} opération${entries.length > 1 ? 's' : ''} affichée${entries.length > 1 ? 's' : ''}`;

    els.filterAllBtn.classList.toggle('is-active', historyFilter === 'all');
    els.filterExpensesBtn.classList.toggle('is-active', historyFilter === 'expenses');
    els.filterTopUpsBtn.classList.toggle('is-active', historyFilter === 'topups');

    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      empty.innerHTML = `
        <h3 class="empty-title">Aucune opération ce mois-ci</h3>
        <p class="empty-desc">Vos dépenses et vos ajouts au budget apparaîtront ici par ordre chronologique.</p>
      `;
      els.historyContainer.appendChild(empty);
      return;
    }

    const list = document.createElement('div');
    list.className = 'ledger-list';

    for (const item of entries) {
      const row = document.createElement('div');
      row.className = 'ledger-item';

      const left = document.createElement('div');
      left.className = 'ledger-left';

      const dot = document.createElement('span');
      dot.className = 'ledger-badge-dot';

      const info = document.createElement('div');
      info.className = 'ledger-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'ledger-title-row';

      if (item.kind === 'topup') {
        dot.style.backgroundColor = 'var(--success)';
        const title = document.createElement('span');
        title.className = 'ledger-cat';
        title.textContent = 'Ajout au budget';
        const tag = document.createElement('span');
        tag.className = 'ledger-type-tag';
        tag.textContent = 'Crédit';
        titleRow.append(title, tag);
      } else {
        const cat = catMap.get(item.categoryId);
        const color = cat ? CATEGORY_COLORS[cat.colorIndex] : 'var(--text-muted)';
        dot.style.backgroundColor = color;
        const title = document.createElement('span');
        title.className = 'ledger-cat';
        title.textContent = cat ? cat.name : 'Catégorie supprimée';
        titleRow.appendChild(title);
      }

      info.appendChild(titleRow);

      if (item.note) {
        const note = document.createElement('span');
        note.className = 'ledger-note';
        note.textContent = item.note;
        info.appendChild(note);
      }

      const dateEl = document.createElement('span');
      dateEl.className = 'ledger-date';
      dateEl.textContent = formatShortDate(item.date);
      info.appendChild(dateEl);

      left.append(dot, info);

      const right = document.createElement('div');
      right.className = 'ledger-right';

      const amountEl = document.createElement('span');
      amountEl.className = `ledger-amount tabular${item.kind === 'topup' ? ' is-topup' : ''}`;
      amountEl.textContent =
        item.kind === 'topup' ? `+ ${formatCents(item.amountCents)}` : `- ${formatCents(item.amountCents)}`;

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'row-action-btn';
      editBtn.setAttribute('aria-label', 'Modifier');
      editBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
        </svg>
      `;
      editBtn.addEventListener('click', () => {
        if (item.kind === 'topup') {
          openTopUpModal(item.id);
        } else {
          openExpenseModal({ expenseId: item.id });
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'row-action-btn is-delete';
      delBtn.setAttribute('aria-label', 'Supprimer');
      delBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
        </svg>
      `;
      delBtn.addEventListener('click', () => {
        if (item.kind === 'topup') {
          deleteTopUp(activeMonth, item.id);
        } else {
          deleteExpense(activeMonth, item.id);
        }
      });

      right.append(amountEl, editBtn, delBtn);
      row.append(left, right);
      list.appendChild(row);
    }

    els.historyContainer.appendChild(list);
  }

  // Modal openers
  function openBudgetModal() {
    const month = getMonthData(activeMonth);
    els.budgetModalTitle.textContent =
      month.initialBudgetCents === null
        ? `Budget initial — ${formatMonthLabel(activeMonth)}`
        : `Modifier le budget — ${formatMonthLabel(activeMonth)}`;
    els.budgetInput.value = month.initialBudgetCents !== null ? formatCentsForInput(month.initialBudgetCents) : '';
    els.budgetError.hidden = true;

    const prevKey = shiftMonthKey(activeMonth, -1);
    const prevMonth = getMonthData(prevKey);
    if (prevMonth.initialBudgetCents !== null) {
      els.copyPrevBudgetBtn.hidden = false;
      els.copyPrevBudgetBtn.textContent = `Reprendre ${formatCents(prevMonth.initialBudgetCents)} du mois précédent`;
      els.copyPrevBudgetBtn.onclick = () => {
        els.budgetInput.value = formatCentsForInput(prevMonth.initialBudgetCents);
        els.budgetError.hidden = true;
      };
    } else {
      els.copyPrevBudgetBtn.hidden = true;
    }

    openModal(els.budgetModal, els.budgetInput);
  }

  function openTopUpModal(topUpId = null) {
    editingTopUpId = topUpId;
    const month = getMonthData(activeMonth);
    const existing = topUpId ? month.topUps.find((t) => t.id === topUpId) : null;

    els.topUpModalTitle.textContent = existing ? 'Modifier l\'ajout' : 'Remettre de l\'argent';
    els.topUpAmountInput.value = existing ? formatCentsForInput(existing.amountCents) : '';
    els.topUpNoteInput.value = existing ? existing.note : '';
    els.topUpDateInput.value = existing ? existing.date : getDefaultDateForMonth(activeMonth);
    els.topUpError.hidden = true;

    openModal(els.topUpModal, els.topUpAmountInput);
  }

  function renderCategorySwatches() {
    els.categorySwatches.replaceChildren();
    CATEGORY_COLORS.forEach((colorVar, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch-btn${index === selectedColorIndex ? ' is-selected' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(index === selectedColorIndex));
      btn.setAttribute('aria-label', COLOR_LABELS[index]);

      const inner = document.createElement('span');
      inner.className = 'swatch-btn-inner';
      inner.style.backgroundColor = colorVar;
      btn.appendChild(inner);

      btn.addEventListener('click', () => {
        selectedColorIndex = index;
        renderCategorySwatches();
      });

      els.categorySwatches.appendChild(btn);
    });
  }

  function openCategoryModal(categoryId = null) {
    editingCategoryId = categoryId;
    const existing = categoryId ? state.categories.find((c) => c.id === categoryId) : null;

    els.categoryModalTitle.textContent = existing ? 'Modifier la catégorie' : 'Nouvelle catégorie';
    els.categorySubmitBtn.textContent = existing ? 'Enregistrer' : 'Créer';
    els.categoryNameInput.value = existing ? existing.name : '';
    selectedColorIndex = existing ? existing.colorIndex : state.categories.length % CATEGORY_COLORS.length;
    els.categoryError.hidden = true;

    renderCategorySwatches();
    openModal(els.categoryModal, els.categoryNameInput);
  }

  function renderExpenseCategoryChips() {
    els.expenseCategoryChips.replaceChildren();
    for (const cat of state.categories) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cat-chip${cat.id === selectedExpenseCategoryId ? ' is-selected' : ''}`;

      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.backgroundColor = CATEGORY_COLORS[cat.colorIndex] || CATEGORY_COLORS[0];

      const label = document.createElement('span');
      label.textContent = cat.name;

      btn.append(dot, label);
      btn.addEventListener('click', () => {
        selectedExpenseCategoryId = cat.id;
        renderExpenseCategoryChips();
      });
      els.expenseCategoryChips.appendChild(btn);
    }
  }

  function openExpenseModal({ categoryId = null, expenseId = null } = {}) {
    if (state.categories.length === 0) {
      openCategoryModal(null);
      return;
    }

    editingExpenseId = expenseId;
    const month = getMonthData(activeMonth);
    const existing = expenseId ? month.expenses.find((e) => e.id === expenseId) : null;

    selectedExpenseCategoryId = existing
      ? existing.categoryId
      : categoryId && state.categories.some((c) => c.id === categoryId)
        ? categoryId
        : state.categories[0].id;

    els.expenseModalTitle.textContent = existing ? 'Modifier la dépense' : 'Nouvelle dépense';
    els.expenseSubmitBtn.textContent = existing ? 'Enregistrer' : 'Ajouter';
    els.expenseAmountInput.value = existing ? formatCentsForInput(existing.amountCents) : '';
    els.expenseNoteInput.value = existing ? existing.note : '';
    els.expenseDateInput.value = existing ? existing.date : getDefaultDateForMonth(activeMonth);
    els.expenseError.hidden = true;

    renderExpenseCategoryChips();
    openModal(els.expenseModal, els.expenseAmountInput);
  }

  function openCategoryDetail(categoryId) {
    detailCategoryId = categoryId;
    renderDetailModal(categoryId);
    openModal(els.detailModal);
  }

  function renderDetailModal(categoryId) {
    const cat = state.categories.find((c) => c.id === categoryId);
    if (!cat) {
      closeModal(els.detailModal);
      return;
    }

    const month = getMonthData(activeMonth);
    const catExpenses = month.expenses
      .filter((e) => e.categoryId === categoryId)
      .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt));

    const total = catExpenses.reduce((sum, e) => sum + e.amountCents, 0);

    els.detailDot.style.backgroundColor = CATEGORY_COLORS[cat.colorIndex] || CATEGORY_COLORS[0];
    els.detailModalTitle.textContent = cat.name;
    els.detailTotal.textContent = formatCents(total);

    els.detailExpensesList.replaceChildren();
    if (catExpenses.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'field-hint';
      empty.style.textAlign = 'center';
      empty.style.padding = '16px 0';
      empty.textContent = `Aucune dépense dans « ${cat.name} » pour ${formatMonthLabel(activeMonth)}.`;
      els.detailExpensesList.appendChild(empty);
      return;
    }

    const list = document.createElement('div');
    list.className = 'ledger-list';

    for (const exp of catExpenses) {
      const row = document.createElement('div');
      row.className = 'ledger-item';

      const info = document.createElement('div');
      info.className = 'ledger-info';

      const noteEl = document.createElement('span');
      noteEl.className = 'ledger-cat';
      noteEl.textContent = exp.note || 'Dépense';

      const dateEl = document.createElement('span');
      dateEl.className = 'ledger-date';
      dateEl.textContent = formatShortDate(exp.date);

      info.append(noteEl, dateEl);

      const right = document.createElement('div');
      right.className = 'ledger-right';

      const amtEl = document.createElement('span');
      amtEl.className = 'ledger-amount tabular';
      amtEl.textContent = formatCents(exp.amountCents);

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'row-action-btn';
      editBtn.setAttribute('aria-label', 'Modifier la dépense');
      editBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
        </svg>
      `;
      editBtn.addEventListener('click', () => {
        openExpenseModal({ expenseId: exp.id });
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'row-action-btn is-delete';
      delBtn.setAttribute('aria-label', 'Supprimer la dépense');
      delBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
        </svg>
      `;
      delBtn.addEventListener('click', () => {
        deleteExpense(activeMonth, exp.id);
      });

      right.append(amtEl, editBtn, delBtn);
      row.append(info, right);
      list.appendChild(row);
    }

    els.detailExpensesList.appendChild(list);
  }

  function deleteExpense(monthKey, expenseId) {
    const month = state.months[monthKey];
    if (!month) return;
    const index = month.expenses.findIndex((e) => e.id === expenseId);
    if (index === -1) return;
    const [removed] = month.expenses.splice(index, 1);
    saveState(state);
    render();
    showToast('Dépense supprimée', () => {
      ensureMonthData(monthKey).expenses.splice(index, 0, removed);
      saveState(state);
      render();
    });
  }

  function deleteTopUp(monthKey, topUpId) {
    const month = state.months[monthKey];
    if (!month) return;
    const index = month.topUps.findIndex((t) => t.id === topUpId);
    if (index === -1) return;
    const [removed] = month.topUps.splice(index, 1);
    saveState(state);
    render();
    showToast('Ajout supprimé', () => {
      ensureMonthData(monthKey).topUps.splice(index, 0, removed);
      saveState(state);
      render();
    });
  }

  function openConfirmDeleteCategory(categoryId) {
    const cat = state.categories.find((c) => c.id === categoryId);
    if (!cat) return;
    pendingDeleteCategoryId = categoryId;

    let totalExpensesCount = 0;
    for (const m of Object.values(state.months)) {
      if (!m || !Array.isArray(m.expenses)) continue;
      totalExpensesCount += m.expenses.filter((e) => e.categoryId === categoryId).length;
    }

    if (totalExpensesCount > 0) {
      els.confirmDeleteCatMsg.textContent = `Supprimer « ${cat.name} » effacera également ${totalExpensesCount} dépense${totalExpensesCount > 1 ? 's' : ''} associée${totalExpensesCount > 1 ? 's' : ''} dans vos mois.`;
    } else {
      els.confirmDeleteCatMsg.textContent = `La catégorie « ${cat.name} » ne contient aucune dépense et sera supprimée.`;
    }

    openModal(els.confirmDeleteCatModal);
  }

  // Event bindings
  els.prevMonthBtn.addEventListener('click', () => {
    activeMonth = shiftMonthKey(activeMonth, -1);
    render();
  });

  els.nextMonthBtn.addEventListener('click', () => {
    activeMonth = shiftMonthKey(activeMonth, 1);
    render();
  });

  els.currentMonthLabel.addEventListener('click', () => {
    activeMonth = getCurrentMonthKey();
    render();
  });

  els.todayJumpBtn.addEventListener('click', () => {
    activeMonth = getCurrentMonthKey();
    render();
  });

  els.desktopTabCategories.addEventListener('click', () => setActiveTab('categories'));
  els.desktopTabHistory.addEventListener('click', () => setActiveTab('history'));
  els.mobileTabCategories.addEventListener('click', () => setActiveTab('categories'));
  els.mobileTabHistory.addEventListener('click', () => setActiveTab('history'));

  els.desktopAddExpenseBtn.addEventListener('click', () => openExpenseModal());
  els.mobileFabBtn.addEventListener('click', () => {
    if (state.categories.length === 0) {
      openCategoryModal(null);
    } else {
      openExpenseModal();
    }
  });

  els.setBudgetBtn.addEventListener('click', openBudgetModal);
  els.topUpBtn.addEventListener('click', () => openTopUpModal(null));
  els.newCategoryBtn.addEventListener('click', () => openCategoryModal(null));

  els.filterAllBtn.addEventListener('click', () => {
    historyFilter = 'all';
    renderHistory(computeMonthStats(activeMonth));
  });
  els.filterExpensesBtn.addEventListener('click', () => {
    historyFilter = 'expenses';
    renderHistory(computeMonthStats(activeMonth));
  });
  els.filterTopUpsBtn.addEventListener('click', () => {
    historyFilter = 'topups';
    renderHistory(computeMonthStats(activeMonth));
  });

  // Form submissions
  els.budgetForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const cents = parseEuroToCents(els.budgetInput.value, true);
    if (cents === null) {
      els.budgetError.textContent = 'Entrez un montant valide (ex. 1500 ou 1500,50).';
      els.budgetError.hidden = false;
      els.budgetInput.focus();
      return;
    }
    ensureMonthData(activeMonth).initialBudgetCents = cents;
    saveState(state);
    closeModal(els.budgetModal);
    render();
    showToast('Budget du mois enregistré');
  });

  els.topUpForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const cents = parseEuroToCents(els.topUpAmountInput.value, false);
    if (cents === null) {
      els.topUpError.textContent = 'Entrez un montant positif valide (ex. 200 ou 50,50).';
      els.topUpError.hidden = false;
      els.topUpAmountInput.focus();
      return;
    }

    const note = els.topUpNoteInput.value.trim();
    const date = els.topUpDateInput.value || getDefaultDateForMonth(activeMonth);
    const month = ensureMonthData(activeMonth);

    if (editingTopUpId) {
      const existing = month.topUps.find((t) => t.id === editingTopUpId);
      if (existing) {
        existing.amountCents = cents;
        existing.note = note;
        existing.date = date;
      }
      showToast('Ajout modifié');
    } else {
      month.topUps.push({
        id: makeId('top'),
        amountCents: cents,
        note,
        date,
        createdAt: Date.now()
      });
      showToast(`${formatCents(cents)} ajoutés au budget`);
    }

    saveState(state);
    closeModal(els.topUpModal);
    render();
  });

  els.categoryForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const rawName = els.categoryNameInput.value.trim();
    if (!rawName) {
      els.categoryError.textContent = 'Le nom de la catégorie ne peut pas être vide.';
      els.categoryError.hidden = false;
      els.categoryNameInput.focus();
      return;
    }

    const normalized = rawName.toLocaleLowerCase('fr-FR');
    const duplicate = state.categories.find(
      (c) => c.id !== editingCategoryId && c.name.trim().toLocaleLowerCase('fr-FR') === normalized
    );
    if (duplicate) {
      els.categoryError.textContent = `La catégorie « ${duplicate.name} » existe déjà.`;
      els.categoryError.hidden = false;
      els.categoryNameInput.focus();
      return;
    }

    if (editingCategoryId) {
      const cat = state.categories.find((c) => c.id === editingCategoryId);
      if (cat) {
        cat.name = rawName;
        cat.colorIndex = selectedColorIndex;
      }
      showToast('Catégorie mise à jour');
    } else {
      state.categories.push({
        id: makeId('cat'),
        name: rawName,
        colorIndex: selectedColorIndex,
        createdAt: Date.now()
      });
      showToast(`Catégorie « ${rawName} » créée`);
    }

    saveState(state);
    closeModal(els.categoryModal);
    render();
  });

  els.expenseForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const cents = parseEuroToCents(els.expenseAmountInput.value, false);
    if (cents === null) {
      els.expenseError.textContent = 'Entrez un montant positif valide (ex. 12,50).';
      els.expenseError.hidden = false;
      els.expenseAmountInput.focus();
      return;
    }

    if (!selectedExpenseCategoryId || !state.categories.some((c) => c.id === selectedExpenseCategoryId)) {
      els.expenseError.textContent = 'Sélectionnez une catégorie.';
      els.expenseError.hidden = false;
      return;
    }

    const note = els.expenseNoteInput.value.trim();
    const date = els.expenseDateInput.value || getDefaultDateForMonth(activeMonth);
    const month = ensureMonthData(activeMonth);

    if (editingExpenseId) {
      const existing = month.expenses.find((e) => e.id === editingExpenseId);
      if (existing) {
        existing.categoryId = selectedExpenseCategoryId;
        existing.amountCents = cents;
        existing.note = note;
        existing.date = date;
      }
      showToast('Dépense modifiée');
    } else {
      month.expenses.push({
        id: makeId('exp'),
        categoryId: selectedExpenseCategoryId,
        amountCents: cents,
        note,
        date,
        createdAt: Date.now()
      });
      showToast(`Dépense de ${formatCents(cents)} ajoutée`);
    }

    saveState(state);
    closeModal(els.expenseModal);
    render();
  });

  // Detail modal buttons
  els.detailAddExpenseBtn.addEventListener('click', () => {
    if (detailCategoryId) {
      openExpenseModal({ categoryId: detailCategoryId });
    }
  });

  els.detailEditCategoryBtn.addEventListener('click', () => {
    if (detailCategoryId) {
      openCategoryModal(detailCategoryId);
    }
  });

  els.detailDeleteCategoryBtn.addEventListener('click', () => {
    if (detailCategoryId) {
      openConfirmDeleteCategory(detailCategoryId);
    }
  });

  els.confirmDeleteCatBtn.addEventListener('click', () => {
    if (!pendingDeleteCategoryId) return;
    const catId = pendingDeleteCategoryId;
    state.categories = state.categories.filter((c) => c.id !== catId);
    for (const m of Object.values(state.months)) {
      if (m && Array.isArray(m.expenses)) {
        m.expenses = m.expenses.filter((e) => e.categoryId !== catId);
      }
    }
    pendingDeleteCategoryId = null;
    detailCategoryId = null;
    saveState(state);
    closeModal(els.confirmDeleteCatModal);
    closeModal(els.detailModal);
    render();
    showToast('Catégorie supprimée');
  });

  // Settings & Backup
  els.openSettingsBtn.addEventListener('click', () => {
    els.importError.hidden = true;
    els.importConfirmBox.hidden = true;
    els.resetStep1.hidden = false;
    els.resetStep2.hidden = true;
    els.importFileInput.value = '';
    els.importPasteInput.value = '';
    pendingImportState = null;
    openModal(els.settingsModal);
  });

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.themeChoice));
  });

  els.exportJsonBtn.addEventListener('click', () => {
    const payload = JSON.stringify(state, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `mes-comptes-sauvegarde-${today}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Sauvegarde téléchargée');
  });

  els.copyJsonBtn.addEventListener('click', async () => {
    const payload = JSON.stringify(state, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      showToast('Sauvegarde copiée dans le presse-papiers');
    } catch {
      els.importPasteInput.value = payload;
      els.importPasteInput.select();
      showToast('JSON affiché dans la zone ci-dessous');
    }
  });

  function stageJsonImport(rawText) {
    els.importError.hidden = true;
    els.importConfirmBox.hidden = true;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.categories) || typeof parsed.months !== 'object' || parsed.months === null) {
        throw new Error('Format invalide');
      }
      pendingImportState = normalizeState(parsed);
      els.importConfirmBox.hidden = false;
    } catch {
      pendingImportState = null;
      els.importError.textContent = 'Fichier ou texte JSON invalide. Vérifiez votre sauvegarde.';
      els.importError.hidden = false;
    }
  }

  els.importFileInput.addEventListener('change', (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => stageJsonImport(String(reader.result || ''));
    reader.onerror = () => {
      els.importError.textContent = 'Impossible de lire ce fichier.';
      els.importError.hidden = false;
    };
    reader.readAsText(file);
  });

  els.preparePasteImportBtn.addEventListener('click', () => {
    const text = els.importPasteInput.value.trim();
    if (!text) {
      els.importError.textContent = 'Collez d\'abord un texte JSON valide.';
      els.importError.hidden = false;
      return;
    }
    stageJsonImport(text);
  });

  els.cancelImportBtn.addEventListener('click', () => {
    pendingImportState = null;
    els.importConfirmBox.hidden = true;
  });

  els.confirmImportBtn.addEventListener('click', () => {
    if (!pendingImportState) return;
    state = pendingImportState;
    pendingImportState = null;
    saveState(state);
    closeModal(els.settingsModal);
    render();
    showToast('Sauvegarde importée');
  });

  els.startResetBtn.addEventListener('click', () => {
    els.resetStep1.hidden = true;
    els.resetStep2.hidden = false;
  });

  els.cancelResetBtn.addEventListener('click', () => {
    els.resetStep2.hidden = true;
    els.resetStep1.hidden = false;
  });

  els.confirmResetBtn.addEventListener('click', () => {
    state = createEmptyState();
    saveState(state);
    closeModal(els.settingsModal);
    render();
    showToast('Toutes les données ont été effacées');
  });

  // Toast undo
  els.toastUndoBtn.addEventListener('click', () => {
    if (typeof lastUndoAction === 'function') {
      const fn = lastUndoAction;
      lastUndoAction = null;
      els.toast.hidden = true;
      fn();
      showToast('Action annulée');
    }
  });

  // Close modal bindings
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.closeModal);
      if (target) closeModal(target);
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        closeModal(backdrop);
      }
    });
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      closeAllModals();
    }
  });

  // Clear inline error when typing
  els.budgetInput.addEventListener('input', () => {
    els.budgetError.hidden = true;
  });
  els.topUpAmountInput.addEventListener('input', () => {
    els.topUpError.hidden = true;
  });
  els.categoryNameInput.addEventListener('input', () => {
    els.categoryError.hidden = true;
  });
  els.expenseAmountInput.addEventListener('input', () => {
    els.expenseError.hidden = true;
  });

  // PWA Install Prompt & Service Worker
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    deferredInstallPrompt = ev;
    els.installPwaBtn.hidden = false;
  });

  els.installPwaBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    els.installPwaBtn.hidden = true;
  });

  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore registration failure in restricted environments
      });
    });
  }

  // Boot
  initTheme();
  setActiveTab('categories');
  render();
})();
