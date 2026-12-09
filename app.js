/* ==========================================================================
   Konfigurasi Koneksi Backend MATLAB / Simulasi Lokal
   ========================================================================== */
const USE_LIVE_API = true;
const API_URL = "http://localhost:8000/hitung";

/* ==========================================================================
   Definisi Metadata Himpunan & 16 Aturan Fuzzy (AF1 – AF16)
   Sinkron 100% dengan hitung_tsukamoto.m (JKPTB Vol. 10 No. 2, 2022)
   ========================================================================== */
const SUHU_SETS = [
  { key: "sangat_dingin", label: "Sangat Dingin", range: "15–20°C" },
  { key: "dingin",        label: "Dingin",        range: "15–30°C" },
  { key: "hangat",        label: "Hangat",        range: "25–35°C" },
  { key: "panas",         label: "Panas",         range: "30–35+°C" },
];

function getKelembapanSets(mode) {
  const isJournal = mode === "replikasi_jurnal";
  return [
    { key: "sangat_kering", label: "Sangat Kering", range: isJournal ? "25–30% (DZ 30%)" : "25–35%" },
    { key: "kering",        label: "Kering",        range: "30–60%" },
    { key: "lembap",        label: "Lembap",        range: "55–85%" },
    { key: "sangat_lembap", label: "Sangat Lembap", range: "70–85+%" },
  ];
}

// Urutan persis Tabel 1 & pasangan_mu pada hitung_tsukamoto.m (baris 38–58)
const RULE_CATALOG = [
  { kode: "AF1",  suhuKey: "sangat_dingin", suhuLabel: "Sangat Dingin", rhKey: "sangat_kering", rhLabel: "Sangat Kering", konsekuen: "PWM Cepat",  isCepat: true  },
  { kode: "AF2",  suhuKey: "dingin",        suhuLabel: "Dingin",        rhKey: "sangat_kering", rhLabel: "Sangat Kering", konsekuen: "PWM Cepat",  isCepat: true  },
  { kode: "AF3",  suhuKey: "hangat",        suhuLabel: "Hangat",        rhKey: "sangat_kering", rhLabel: "Sangat Kering", konsekuen: "PWM Cepat",  isCepat: true  },
  { kode: "AF4",  suhuKey: "panas",         suhuLabel: "Panas",         rhKey: "sangat_kering", rhLabel: "Sangat Kering", konsekuen: "PWM Cepat",  isCepat: true  },
  { kode: "AF5",  suhuKey: "sangat_dingin", suhuLabel: "Sangat Dingin", rhKey: "kering",        rhLabel: "Kering",        konsekuen: "PWM Lambat", isCepat: false },
  { kode: "AF6",  suhuKey: "dingin",        suhuLabel: "Dingin",        rhKey: "kering",        rhLabel: "Kering",        konsekuen: "PWM Lambat", isCepat: false },
  { kode: "AF7",  suhuKey: "hangat",        suhuLabel: "Hangat",        rhKey: "kering",        rhLabel: "Kering",        konsekuen: "PWM Cepat",  isCepat: true  },
  { kode: "AF8",  suhuKey: "panas",         suhuLabel: "Panas",         rhKey: "kering",        rhLabel: "Kering",        konsekuen: "PWM Cepat",  isCepat: true  },
  { kode: "AF9",  suhuKey: "sangat_dingin", suhuLabel: "Sangat Dingin", rhKey: "lembap",        rhLabel: "Lembap",        konsekuen: "PWM Lambat", isCepat: false },
  { kode: "AF10", suhuKey: "dingin",        suhuLabel: "Dingin",        rhKey: "lembap",        rhLabel: "Lembap",        konsekuen: "PWM Lambat", isCepat: false },
  { kode: "AF11", suhuKey: "hangat",        suhuLabel: "Hangat",        rhKey: "lembap",        rhLabel: "Lembap",        konsekuen: "PWM Cepat",  isCepat: true  },
  { kode: "AF12", suhuKey: "panas",         suhuLabel: "Panas",         rhKey: "lembap",        rhLabel: "Lembap",        konsekuen: "PWM Cepat",  isCepat: true  },
  { kode: "AF13", suhuKey: "sangat_dingin", suhuLabel: "Sangat Dingin", rhKey: "sangat_lembap", rhLabel: "Sangat Lembap", konsekuen: "PWM Lambat", isCepat: false },
  { kode: "AF14", suhuKey: "dingin",        suhuLabel: "Dingin",        rhKey: "sangat_lembap", rhLabel: "Sangat Lembap", konsekuen: "PWM Lambat", isCepat: false },
  { kode: "AF15", suhuKey: "hangat",        suhuLabel: "Hangat",        rhKey: "sangat_lembap", rhLabel: "Sangat Lembap", konsekuen: "PWM Lambat", isCepat: false },
  { kode: "AF16", suhuKey: "panas",         suhuLabel: "Panas",         rhKey: "sangat_lembap", rhLabel: "Sangat Lembap", konsekuen: "PWM Cepat",  isCepat: true  },
];

const RULE_MAP = Object.fromEntries(RULE_CATALOG.map((r) => [r.kode, r]));

/* ==========================================================================
   State Aplikasi
   ========================================================================== */
const state = {
  suhu: 27.0,
  kelembapan: 70,
  mode: "tsukamoto_murni", // "tsukamoto_murni" | "replikasi_jurnal"
  ruleFilter: "all",       // "all" | "active"
  lastResult: null,
  activeRequestController: null,
  debounceTimer: null,
};

/* ==========================================================================
   Referensi Elemen DOM
   ========================================================================== */
const dom = {
  // Header status
  modeHeaderPill: document.getElementById("mode-header-pill"),
  modeHeaderDot: document.getElementById("mode-header-dot"),
  modeHeaderText: document.getElementById("mode-header-text"),
  engineStatusDot: document.getElementById("engine-status-dot"),
  engineStatusText: document.getElementById("engine-status-text"),

  // Error banner
  apiErrorBanner: document.getElementById("api-error-banner"),
  apiErrorMessage: document.getElementById("api-error-message"),
  btnRetryApi: document.getElementById("btn-retry-api"),

  // Mode tabs
  modeTabs: document.querySelectorAll(".mode-tab"),

  // Inputs & Sliders
  inputSuhu: document.getElementById("input-suhu"),
  sliderSuhu: document.getElementById("slider-suhu"),
  inputKelembapan: document.getElementById("input-kelembapan"),
  sliderKelembapan: document.getElementById("slider-kelembapan"),
  presetBtns: document.querySelectorAll(".preset-btn"),

  // Defuzzification card
  pwmValue: document.getElementById("pwm-value"),
  pwmDuty: document.getElementById("pwm-duty"),
  pwmBarFill: document.getElementById("pwm-bar-fill"),
  actuatorBadge: document.getElementById("actuator-badge"),
  summarySumAz: document.getElementById("summary-sum-az"),
  summarySumAlpha: document.getElementById("summary-sum-alpha"),
  summaryActiveCount: document.getElementById("summary-active-count"),

  // Journal anomaly callout
  journalAnomalyBox: document.getElementById("journal-anomaly-box"),
  journalDeltaText: document.getElementById("journal-delta-text"),

  // Membership lists
  muSuhuReadout: document.getElementById("mu-suhu-readout"),
  muKelembapanReadout: document.getElementById("mu-kelembapan-readout"),
  muSuhuList: document.getElementById("mu-suhu-list"),
  muKelembapanList: document.getElementById("mu-kelembapan-list"),

  // Rules table
  ruleFilterBtns: document.querySelectorAll(".rule-filter-btn"),
  filterActiveBadge: document.getElementById("filter-active-badge"),
  headerAzCol: document.getElementById("header-az-col"),
  rulesTableBody: document.getElementById("rules-table-body"),
  footerModeLabel: document.getElementById("footer-mode-label"),
  footerFormulaLabel: document.getElementById("footer-formula-label"),
  footerTotalAlpha: document.getElementById("footer-total-alpha"),
  footerTotalAz: document.getElementById("footer-total-az"),

  // Charts
  chartMuSuhu: document.getElementById("chart-mu-suhu"),
  chartMuSuhuSummary: document.getElementById("chart-mu-suhu-summary"),
  chartMuRh: document.getElementById("chart-mu-rh"),
  chartMuRhSummary: document.getElementById("chart-mu-rh-summary"),
  chartDefuzz: document.getElementById("chart-defuzz"),
  chartDefuzzBadge: document.getElementById("chart-defuzz-badge"),
  chartContribTotal: document.getElementById("chart-contrib-total"),
  chartContribBars: document.getElementById("chart-contrib-bars"),
  chartResponseCurve: document.getElementById("chart-response-curve"),
  chartSweepRhLabel: document.getElementById("chart-sweep-rh-label"),
  chartSweepPureVal: document.getElementById("chart-sweep-pure-val"),
  chartSweepJournalVal: document.getElementById("chart-sweep-journal-val"),
};

/* ==========================================================================
   Porting 1:1 Engine MATLAB hitung_tsukamoto.m (saat USE_LIVE_API = false)
   ========================================================================== */
function clamp(val, min, max) {
  return Math.min(Math.max(val, min), max);
}

function roundTo(val, decimals) {
  const factor = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

/** bahu_kiri(x, a, b) */
function bahuKiri(x, a, b) {
  if (x <= a) return 1.0;
  if (x >= b) return 0.0;
  return (b - x) / (b - a);
}

/** segitiga(x, a, b, c) */
function segitiga(x, a, b, c) {
  if (x <= a || x >= c) return 0.0;
  if (x <= b) return (x - a) / (b - a);
  return (c - x) / (c - b);
}

/** bahu_kanan(x, a, b) */
function bahuKanan(x, a, b) {
  if (x <= a) return 0.0;
  if (x >= b) return 1.0;
  return (x - a) / (b - a);
}

/** tentukan_kategori(pwm) — persis hitung_tsukamoto.m baris 167–177 */
function tentukanKategori(pwm) {
  if (pwm <= 0) return "Mati";
  if (Math.abs(pwm - 511.5) < 1e-6) return "Seimbang (Normal)";
  if (pwm < 511.5) return "Lambat";
  return "Cepat";
}

/**
 * Generator Simulasi Lokal FIS Tsukamoto — Porting Persis hitung_tsukamoto.m
 * Struktur output identik 100% dengan struct MATLAB -> FastAPI JSON:
 * { mu_suhu, mu_kelembapan, aturan[{kode, konsekuen, aktif, alpha, z}], pwm_akhir, duty_cycle, kategori_aktuator }
 */
function simulateTsukamotoLocal(suhu, kelembapan, mode) {
  const s = Number(suhu);
  const k = Number(kelembapan);
  const isReplikasi = mode === "replikasi_jurnal";

  // 1. Fuzzifikasi Input Suhu (Persamaan 3–6 Bersih)
  const mu_suhu = {
    sangat_dingin: bahuKiri(s, 15, 20),
    dingin: segitiga(s, 15, 22.5, 30),
    hangat: segitiga(s, 25, 30, 35),
    panas: bahuKanan(s, 30, 35),
  };

  // 2. Fuzzifikasi Input Kelembapan (Persamaan 7–10 Bersih)
  const mu_kelembapan = {
    sangat_kering: isReplikasi ? bahuKiri(k, 25, 30) : bahuKiri(k, 25, 35),
    kering: segitiga(k, 30, 45, 60),
    lembap: segitiga(k, 55, 70, 85),
    sangat_lembap: bahuKanan(k, 70, 85),
  };

  // Mereplikasi anomali jurnal hlm. 151: mu_K = 1 dan mu_L = 1 bersamaan saat RH = 70%
  if (isReplikasi && k === 70) {
    mu_kelembapan.kering = 1.0;
  }

  // 3. Evaluasi 16 Aturan Fuzzy (AF1–AF16) dengan Operator MIN
  let sumAlpha = 0;
  let sumNumerator = 0;

  const aturan = RULE_CATALOG.map((rule) => {
    const muT = mu_suhu[rule.suhuKey];
    const muRH = mu_kelembapan[rule.rhKey];
    const alpha = Math.min(muT, muRH);
    const aktif = alpha > 0;
    let z = 0;

    if (aktif) {
      sumAlpha += alpha;
      if (isReplikasi) {
        // Mode A: Replikasi Jurnal (Hlm. 151–152)
        z = alpha * 1023;
        const alphaBaru = (1023 - z) / 1023;
        sumNumerator += alphaBaru * z;
      } else {
        // Mode B: Tsukamoto Murni
        z = rule.isCepat ? 1023 * alpha : 1023 - 1023 * alpha;
        sumNumerator += alpha * z;
      }
    }

    return {
      kode: rule.kode,
      konsekuen: rule.konsekuen,
      aktif,
      alpha,
      z,
    };
  });

  // 4. Defuzzifikasi (Weighted Average)
  const pwmAkhir = sumAlpha === 0 ? 0 : sumNumerator / sumAlpha;
  const dutyCycle = (pwmAkhir / 1023) * 100;

  return {
    mu_suhu,
    mu_kelembapan,
    aturan,
    pwm_akhir: pwmAkhir,
    duty_cycle: dutyCycle,
    kategori_aktuator: tentukanKategori(pwmAkhir),
  };
}

/* ==========================================================================
   Lapisan Data (Simulated Local vs Live MATLAB FastAPI)
   ========================================================================== */
function setEngineStatus(statusKind, text) {
  dom.engineStatusText.textContent = text;
  dom.engineStatusDot.className = "w-2 h-2 rounded-full";

  if (statusKind === "connected") {
    dom.engineStatusDot.classList.add("bg-[#059669]");
  } else if (statusKind === "loading") {
    dom.engineStatusDot.classList.add("bg-[#D97706]");
  } else if (statusKind === "error") {
    dom.engineStatusDot.classList.add("bg-[#DC2626]");
  } else {
    dom.engineStatusDot.classList.add("bg-[#64748B]");
  }
}

function showApiError(message) {
  dom.apiErrorMessage.textContent = message;
  dom.apiErrorBanner.classList.remove("hidden");
}

function hideApiError() {
  dom.apiErrorBanner.classList.add("hidden");
}

async function computeInference() {
  const payload = {
    suhu: state.suhu,
    kelembapan: state.kelembapan,
    mode: state.mode,
  };

  if (!USE_LIVE_API) {
    hideApiError();
    setEngineStatus("simulated", "Simulated Mode");
    const result = simulateTsukamotoLocal(payload.suhu, payload.kelembapan, payload.mode);
    state.lastResult = result;
    renderUI(result);
    return;
  }

  // Live API Mode: POST JSON { suhu, kelembapan, mode } ke API_URL (FastAPI + MATLAB)
  if (state.activeRequestController) {
    state.activeRequestController.abort();
  }
  const controller = new AbortController();
  state.activeRequestController = controller;

  setEngineStatus("loading", "Menghubungi MATLAB...");

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    hideApiError();
    setEngineStatus("connected", "MATLAB Engine Connected");
    state.lastResult = data;
    renderUI(data);
  } catch (err) {
    if (err.name === "AbortError") return;
    setEngineStatus("error", "MATLAB Disconnected");
    showApiError(
      `Tidak dapat terhubung ke ${API_URL} (${err.message}). Pastikan backend FastAPI berjalan (uvicorn main:app --port 8000) atau set USE_LIVE_API = false untuk mode simulasi.`
    );
  }
}

function scheduleInference() {
  if (!USE_LIVE_API) {
    computeInference();
    return;
  }
  clearTimeout(state.debounceTimer);
  state.debounceTimer = setTimeout(() => {
    computeInference();
  }, 120);
}

/* ==========================================================================
   Renderer UI (Kompatibel Penuh dengan Output Struct hitung_tsukamoto.m)
   ========================================================================== */
function renderModeChrome() {
  const isJournal = state.mode === "replikasi_jurnal";

  // Header mode indicator pill
  dom.modeHeaderText.textContent = isJournal ? "Replikasi Jurnal" : "Tsukamoto Murni";
  if (isJournal) {
    dom.modeHeaderPill.className =
      "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] text-[11px] font-medium text-[#B45309] transition-colors";
    dom.modeHeaderDot.className = "w-1.5 h-1.5 rounded-full bg-[#D97706]";
  } else {
    dom.modeHeaderPill.className =
      "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#A7F3D0] bg-[#ECFDF5] text-[11px] font-medium text-[#047857] transition-colors";
    dom.modeHeaderDot.className = "w-1.5 h-1.5 rounded-full bg-[#059669]";
  }

  // Segmented tabs styling
  dom.modeTabs.forEach((tab) => {
    const tabMode = tab.dataset.mode;
    const isActive = tabMode === state.mode;
    const dot = tab.querySelector(".tab-dot");

    tab.setAttribute("aria-selected", String(isActive));

    if (isActive) {
      if (tabMode === "replikasi_jurnal") {
        tab.className =
          "mode-tab flex items-center justify-center gap-2 py-2 px-3 rounded-md text-[12px] font-semibold bg-[#FFFFFF] text-[#B45309] border border-[#FDE68A] shadow-xs transition-all cursor-pointer";
        dot.className = "tab-dot w-2 h-2 rounded-full bg-[#D97706]";
      } else {
        tab.className =
          "mode-tab flex items-center justify-center gap-2 py-2 px-3 rounded-md text-[12px] font-semibold bg-[#FFFFFF] text-[#047857] border border-[#A7F3D0] shadow-xs transition-all cursor-pointer";
        dot.className = "tab-dot w-2 h-2 rounded-full bg-[#059669]";
      }
    } else {
      tab.className =
        "mode-tab flex items-center justify-center gap-2 py-2 px-3 rounded-md text-[12px] font-medium text-[#64748B] border border-transparent hover:text-[#0F172A] transition-all cursor-pointer";
      dot.className = "tab-dot w-2 h-2 rounded-full bg-[#CBD5E1]";
    }
  });

  // Table column header & footer formula adapt cleanly to active mode
  dom.headerAzCol.textContent = isJournal ? "α_baru × z" : "α × z";
  dom.footerModeLabel.textContent = isJournal ? "Replikasi Jurnal (Hlm. 151–152)" : "Tsukamoto Murni";
  dom.footerFormulaLabel.textContent = isJournal ? "Z = Σ(α_baru·z)/Σα" : "Z = Σ(α·z)/Σα";

  // Toggle analytical callout box strictly for replikasi_jurnal
  if (isJournal) {
    dom.journalAnomalyBox.classList.remove("hidden");
  } else {
    dom.journalAnomalyBox.classList.add("hidden");
  }
}

function renderPresetHighlight() {
  dom.presetBtns.forEach((btn) => {
    const presetSuhu = parseFloat(btn.dataset.suhu);
    const presetRh = parseFloat(btn.dataset.kelembapan);
    const matched = Math.abs(state.suhu - presetSuhu) < 0.001 && Math.abs(state.kelembapan - presetRh) < 0.001;
    btn.classList.toggle("is-active", matched);
  });
}

function getActuatorBadgeClasses(kategori, isJournal) {
  if (isJournal) {
    return "inline-flex items-center px-2.5 py-1 rounded-md text-[12px] font-semibold border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]";
  }

  switch (kategori) {
    case "Mati":
      return "inline-flex items-center px-2.5 py-1 rounded-md text-[12px] font-semibold border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]";
    case "Lambat":
    case "Pelan":
    case "Sedang":
    case "Seimbang (Normal)":
      return "inline-flex items-center px-2.5 py-1 rounded-md text-[12px] font-semibold border border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]";
    case "Cepat":
      return "inline-flex items-center px-2.5 py-1 rounded-md text-[12px] font-semibold border border-[#059669] bg-[#059669] text-[#FFFFFF]";
    default:
      return "inline-flex items-center px-2.5 py-1 rounded-md text-[12px] font-semibold border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]";
  }
}

function renderMembershipGroup(container, definitions, muObj, highlightAnomalyKey = null) {
  const fragment = document.createDocumentFragment();

  definitions.forEach((item) => {
    const rawVal = muObj && typeof muObj[item.key] === "number" ? muObj[item.key] : 0;
    const val = clamp(rawVal, 0, 1);
    const pct = (val * 100).toFixed(1);
    const isActive = val > 0;
    const isAnomaly = highlightAnomalyKey === item.key && isActive;

    const valueColor = isAnomaly
      ? "font-semibold text-[#D97706]"
      : isActive
      ? "font-semibold text-[#059669]"
      : "text-[#94A3B8]";

    const barColor = isAnomaly
      ? "bg-[#D97706]"
      : isActive
      ? "bg-[#059669]"
      : "bg-transparent";

    const anomalyTag = isAnomaly
      ? `<span class="text-[9px] font-mono font-semibold px-1 py-0.2 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309]">anomali</span>`
      : "";

    const row = document.createElement("div");
    row.className = "space-y-1.5";
    row.innerHTML = `
      <div class="flex items-baseline justify-between gap-2">
        <div class="flex items-baseline gap-1.5 min-w-0">
          <span class="text-[12px] ${isActive ? "font-semibold text-[#0F172A]" : "font-normal text-[#64748B]"} truncate">
            ${item.label}
          </span>
          ${anomalyTag}
          <span class="text-[10px] font-mono text-[#94A3B8] hidden sm:inline">
            ${item.range}
          </span>
        </div>
        <span class="text-[12px] font-mono tabular-nums ${valueColor}">
          ${val.toFixed(3)}
        </span>
      </div>
      <div class="w-full h-[6px] bg-[#E2E8F0] rounded-full overflow-hidden">
        <div
          class="h-full ${barColor} transition-all duration-150"
          style="width: ${pct}%"
        ></div>
      </div>
    `;

    fragment.appendChild(row);
  });

  container.innerHTML = "";
  container.appendChild(fragment);
}

/** Hitung suku pembilang per aturan aktif sesuai mode (konsisten dengan hitung_tsukamoto.m) */
function computeRuleNumerator(rule, isJournal) {
  if (!rule.aktif) return 0.0;
  if (isJournal) {
    const alphaBaru = (1023 - rule.z) / 1023;
    return alphaBaru * rule.z;
  }
  return rule.alpha * rule.z;
}

function renderRulesTable(aturanList) {
  const isJournal = state.mode === "replikasi_jurnal";

  // Indeks data aturan dari kontrak JSON berdasarkan kode (AF1 – AF16)
  const incomingMap = new Map();
  if (Array.isArray(aturanList)) {
    aturanList.forEach((item) => {
      incomingMap.set(item.kode, item);
    });
  }

  // Gabungkan dengan katalog 16 aturan agar seluruh AF1–AF16 selalu terurut rapi
  const mergedRules = RULE_CATALOG.map((meta) => {
    const apiItem = incomingMap.get(meta.kode);
    return {
      kode: meta.kode,
      suhuLabel: meta.suhuLabel,
      rhLabel: meta.rhLabel,
      konsekuen: (apiItem && apiItem.konsekuen) ? apiItem.konsekuen : meta.konsekuen,
      aktif: apiItem ? Boolean(apiItem.aktif) : false,
      alpha: apiItem && typeof apiItem.alpha === "number" ? apiItem.alpha : 0.0,
      z: apiItem && typeof apiItem.z === "number" ? apiItem.z : 0.0,
    };
  });

  let sumAlpha = 0;
  let sumNumerator = 0;
  let activeCount = 0;

  mergedRules.forEach((r) => {
    if (r.aktif) {
      activeCount += 1;
      sumAlpha += r.alpha;
      sumNumerator += computeRuleNumerator(r, isJournal);
    }
  });

  const rowsToDisplay =
    state.ruleFilter === "active"
      ? mergedRules.filter((r) => r.aktif)
      : mergedRules;

  const fragment = document.createDocumentFragment();

  if (rowsToDisplay.length === 0) {
    const emptyRow = document.createElement("tr");
    emptyRow.innerHTML = `
      <td colspan="6" class="py-8 px-5 text-center text-[12px] text-[#64748B]">
        Tidak ada aturan fuzzy yang aktif pada kombinasi input saat ini${
          isJournal && Math.round(state.kelembapan) === 30
            ? ' (<span class="font-semibold text-[#B45309]">Dead Zone Jurnal RH = 30%</span>).'
            : "."
        }
      </td>
    `;
    fragment.appendChild(emptyRow);
  } else {
    rowsToDisplay.forEach((rule) => {
      const termVal = computeRuleNumerator(rule, isJournal);
      const tr = document.createElement("tr");

      if (rule.aktif) {
        tr.className = "rule-row-active bg-[#ECFDF5] text-[#0F172A] transition-colors";
      } else {
        tr.className = "bg-[#FFFFFF] text-[#64748B] opacity-50 transition-colors";
      }

      const statusBadge = rule.aktif
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-[#D1FAE5] text-[#047857] border border-[#A7F3D0]">
             <span class="w-1.5 h-1.5 rounded-full bg-[#059669]"></span>
             Aktif
           </span>`
        : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#F8FAFC] text-[#64748B] border border-[#E2E8F0]">
             <span class="w-1.5 h-1.5 rounded-full bg-[#CBD5E1]"></span>
             Non-Aktif
           </span>`;

      const konsekuenTag = rule.konsekuen === "PWM Cepat"
        ? `<span class="font-mono text-[10px] px-1.5 py-0.5 rounded ${rule.aktif ? "bg-[#FFFFFF] border border-[#A7F3D0] text-[#047857] font-semibold" : "text-[#94A3B8]"}">→ ${rule.konsekuen}</span>`
        : `<span class="font-mono text-[10px] px-1.5 py-0.5 rounded ${rule.aktif ? "bg-[#FFFFFF] border border-[#E2E8F0] text-[#0F172A] font-medium" : "text-[#94A3B8]"}">→ ${rule.konsekuen}</span>`;

      tr.innerHTML = `
        <td class="py-2.5 pl-5 pr-3 font-mono tabular-nums text-[12px] ${rule.aktif ? "font-bold text-[#047857]" : "font-medium text-[#64748B]"} whitespace-nowrap">
          ${rule.kode}
        </td>
        <td class="py-2.5 px-3">
          <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
            <span class="font-mono text-[10px] uppercase text-[#64748B]">IF</span>
            <span class="${rule.aktif ? "font-semibold text-[#0F172A]" : "font-medium"}">${rule.suhuLabel}</span>
            <span class="text-[#94A3B8]">&amp;</span>
            <span class="${rule.aktif ? "font-semibold text-[#0F172A]" : "font-medium"}">${rule.rhLabel}</span>
            ${konsekuenTag}
          </div>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap">
          ${statusBadge}
        </td>
        <td class="py-2.5 px-3 text-right font-mono tabular-nums text-[12px] ${rule.aktif ? "font-semibold text-[#0F172A]" : ""}">
          ${rule.alpha.toFixed(3)}
        </td>
        <td class="py-2.5 px-3 text-right font-mono tabular-nums text-[12px] ${rule.aktif ? "font-semibold text-[#0F172A]" : ""}">
          ${rule.z.toFixed(2)}
        </td>
        <td class="py-2.5 pl-3 pr-5 text-right font-mono tabular-nums text-[12px] ${rule.aktif ? "font-bold text-[#047857]" : ""}">
          ${termVal.toFixed(2)}
        </td>
      `;

      fragment.appendChild(tr);
    });
  }

  dom.rulesTableBody.innerHTML = "";
  dom.rulesTableBody.appendChild(fragment);

  // Update summary & table footer metrics
  dom.filterActiveBadge.textContent = String(activeCount);
  dom.summaryActiveCount.textContent = `${activeCount} / 16`;
  dom.summarySumAlpha.textContent = sumAlpha.toFixed(3);
  dom.summarySumAz.textContent = sumNumerator.toFixed(2);
  dom.footerTotalAlpha.textContent = sumAlpha.toFixed(3);
  dom.footerTotalAz.textContent = sumNumerator.toFixed(2);

  return { sumAlpha, sumNumerator, activeCount, mergedRules };
}

function renderRuleFilterButtons() {
  dom.ruleFilterBtns.forEach((btn) => {
    const isSelected = btn.dataset.filter === state.ruleFilter;
    if (isSelected) {
      btn.className =
        "rule-filter-btn px-2.5 py-1 text-[11px] font-semibold rounded bg-[#FFFFFF] text-[#0F172A] shadow-xs cursor-pointer";
    } else {
      btn.className =
        "rule-filter-btn px-2.5 py-1 text-[11px] font-medium rounded text-[#64748B] hover:text-[#0F172A] cursor-pointer";
    }
  });
}

/**
 * Render seluruh tampilan berdasarkan kontrak JSON hitung_tsukamoto.m:
 * { mu_suhu, mu_kelembapan, aturan, pwm_akhir, duty_cycle, kategori_aktuator }
 */
function renderUI(data) {
  if (!data) return;

  const isJournal = state.mode === "replikasi_jurnal";
  const pwm = typeof data.pwm_akhir === "number" ? clamp(data.pwm_akhir, 0, 1023) : 0;
  const dutyPct = typeof data.duty_cycle === "number" ? clamp(data.duty_cycle, 0, 100) : (pwm / 1023) * 100;
  const kategori = data.kategori_aktuator || tentukanKategori(pwm);

  // 1. Update Defuzzification Card
  dom.pwmValue.textContent = pwm.toFixed(2);
  dom.pwmDuty.textContent = `${dutyPct.toFixed(1)}%`;
  dom.pwmBarFill.style.width = `${dutyPct.toFixed(2)}%`;
  dom.pwmBarFill.className = `h-full transition-all duration-150 ${
    isJournal ? "bg-[#D97706]" : "bg-[#059669]"
  }`;

  dom.actuatorBadge.textContent = kategori;
  dom.actuatorBadge.className = getActuatorBadgeClasses(kategori, isJournal);

  // 2. Update Membership Bars
  dom.muSuhuReadout.textContent = `${state.suhu.toFixed(1)}°C`;
  dom.muKelembapanReadout.textContent = `${Math.round(state.kelembapan)}%`;
  renderMembershipGroup(dom.muSuhuList, SUHU_SETS, data.mu_suhu);
  const rhAnomalyKey = isJournal && Math.round(state.kelembapan) === 70 ? "kering" : null;
  renderMembershipGroup(dom.muKelembapanList, getKelembapanSets(state.mode), data.mu_kelembapan, rhAnomalyKey);

  // 3. Update 16-Rule Evaluation Table
  const { sumAlpha, sumNumerator, mergedRules } = renderRulesTable(data.aturan);

  // 4. Update Live Journal Comparison (Tsukamoto Murni vs Replikasi Jurnal pada input saat ini)
  const pureRef = simulateTsukamotoLocal(state.suhu, state.kelembapan, "tsukamoto_murni");
  if (isJournal) {
    const purePwm = pureRef.pwm_akhir;
    const delta = pwm - purePwm;
    const sign = delta >= 0 ? "+" : "";
    dom.journalDeltaText.textContent = `${purePwm.toFixed(2)} → ${pwm.toFixed(2)} (${sign}${delta.toFixed(2)} PWM)`;
  }

  // 5. Render Visualisasi Grafik Perhitungan (Flat Solid SVG)
  renderCharts(data, sumAlpha, sumNumerator, mergedRules, pureRef.pwm_akhir);

  renderModeChrome();
  renderPresetHighlight();
  renderRuleFilterButtons();
}

/* ==========================================================================
   Visualisasi Grafik Perhitungan FIS Tsukamoto (Flat Solid Inline SVG)
   Persamaan 3–10 persis hitung_tsukamoto.m · Zero Gradients · Swiss Grid
   ========================================================================== */
const SUHU_CURVE_CONFIG = {
  min: 15,
  max: 38,
  unit: "°C",
  ticks: [15, 20, 22.5, 25, 30, 35, 38],
  deadZoneX: null,
  anomalyKey: null,
  sets: [
    { key: "sangat_dingin", shortLabel: "S. Dingin", labelX: 16.8, points: [[15, 1], [20, 0]] },
    { key: "dingin",        shortLabel: "Dingin",    labelX: 22.5, points: [[15, 0], [22.5, 1], [30, 0]] },
    { key: "hangat",        shortLabel: "Hangat",    labelX: 30.0, points: [[25, 0], [30, 1], [35, 0]] },
    { key: "panas",         shortLabel: "Panas",     labelX: 36.2, points: [[30, 0], [35, 1], [38, 1]] },
  ],
};

function getRhCurveConfig(isJournal) {
  return {
    min: 25,
    max: 95,
    unit: "%",
    ticks: isJournal ? [25, 30, 45, 60, 70, 85, 95] : [25, 35, 45, 60, 70, 85, 95],
    deadZoneX: isJournal ? 30 : null,
    anomalyKey: isJournal && Math.round(state.kelembapan) === 70 ? "kering" : null,
    sets: [
      { key: "sangat_kering", shortLabel: "S. Kering", labelX: 28, points: [[25, 1], [isJournal ? 30 : 35, 0]] },
      { key: "kering",        shortLabel: "Kering",    labelX: 45, points: [[30, 0], [45, 1], [60, 0]] },
      { key: "lembap",        shortLabel: "Lembap",    labelX: 70, points: [[55, 0], [70, 1], [85, 0]] },
      { key: "sangat_lembap", shortLabel: "S. Lembap", labelX: 89, points: [[70, 0], [85, 1], [95, 1]] },
    ],
  };
}

function renderMembershipCurveChart(container, summaryEl, config, currentValue, muObj) {
  const W = 520;
  const H = 152;
  const pad = { top: 22, right: 16, bottom: 24, left: 34 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const mapX = (x) => pad.left + ((x - config.min) / (config.max - config.min)) * plotW;
  const mapY = (y) => pad.top + (1 - y) * plotH;

  const activeItems = [];
  config.sets.forEach((s) => {
    const v = muObj && typeof muObj[s.key] === "number" ? clamp(muObj[s.key], 0, 1) : 0;
    if (v > 0) activeItems.push(`${s.shortLabel}: ${v.toFixed(2)}`);
  });
  summaryEl.textContent = activeItems.length > 0
    ? activeItems.join(" · ")
    : config.deadZoneX === Math.round(currentValue)
    ? "Dead Zone (μ = 0.00)"
    : "μ = 0.00";

  // Gridlines Y (0.0, 0.5, 1.0)
  const yGrid = [0, 0.5, 1].map((val) => {
    const y = mapY(val).toFixed(1);
    return `
      <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="#E2E8F0" stroke-width="1" />
      <text x="${pad.left - 6}" y="${(mapY(val) + 3.5).toFixed(1)}" text-anchor="end" fill="#64748B" font-size="9.5" font-family="JetBrains Mono, monospace">${val.toFixed(1)}</text>
    `;
  }).join("");

  // X ticks
  const xTicks = config.ticks.map((t) => {
    const x = mapX(t).toFixed(1);
    const isDZ = config.deadZoneX != null && t === config.deadZoneX;
    return `
      <line x1="${x}" y1="${pad.top + plotH}" x2="${x}" y2="${pad.top + plotH + 4}" stroke="${isDZ ? "#D97706" : "#CBD5E1"}" stroke-width="1" />
      <text x="${x}" y="${H - 7}" text-anchor="middle" fill="${isDZ ? "#B45309" : "#64748B"}" font-size="9" font-weight="${isDZ ? "600" : "400"}" font-family="JetBrains Mono, monospace">${t}${config.unit}</text>
    `;
  }).join("");

  // Dead zone indicator at RH 30% in replikasi_jurnal mode
  const dzSvg = config.deadZoneX != null
    ? `<line x1="${mapX(config.deadZoneX).toFixed(1)}" y1="${pad.top}" x2="${mapX(config.deadZoneX).toFixed(1)}" y2="${(pad.top + plotH).toFixed(1)}" stroke="#FDE68A" stroke-width="2" />`
    : "";

  // Membership curves (inactive first, then active on top)
  const sortedSets = [...config.sets].sort((a, b) => {
    const va = muObj && muObj[a.key] > 0 ? 1 : 0;
    const vb = muObj && muObj[b.key] > 0 ? 1 : 0;
    return va - vb;
  });

  const curvesSvg = sortedSets.map((set) => {
    const muVal = muObj && typeof muObj[set.key] === "number" ? clamp(muObj[set.key], 0, 1) : 0;
    const isActive = muVal > 0;
    const isAnomaly = config.anomalyKey === set.key && isActive;
    const polylinePts = set.points.map(([px, py]) => `${mapX(px).toFixed(1)},${mapY(py).toFixed(1)}`).join(" ");

    const firstX = set.points[0][0];
    const lastX = set.points[set.points.length - 1][0];
    const polygonPts = `${mapX(firstX).toFixed(1)},${mapY(0).toFixed(1)} ${polylinePts} ${mapX(lastX).toFixed(1)},${mapY(0).toFixed(1)}`;

    const fillEl = isActive
      ? `<polygon points="${polygonPts}" fill="${isAnomaly ? "#FEF3C7" : "#D1FAE5"}" fill-opacity="0.45" />`
      : "";

    const strokeColor = isAnomaly ? "#D97706" : isActive ? "#059669" : "#CBD5E1";
    const strokeWidth = isActive ? "2.25" : "1.4";
    const labelColor = isAnomaly ? "#B45309" : isActive ? "#047857" : "#94A3B8";
    const labelWeight = isActive ? "600" : "500";
    const lx = clamp(mapX(set.labelX), pad.left + 26, W - pad.right - 26).toFixed(1);

    return `
      ${fillEl}
      <polyline points="${polylinePts}" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" />
      <text x="${lx}" y="${pad.top - 7}" text-anchor="middle" fill="${labelColor}" font-size="9.5" font-weight="${labelWeight}" font-family="Inter, sans-serif">${set.shortLabel}</text>
    `;
  }).join("");

  // Vertical crosshair for current sensor input
  const cx = mapX(clamp(currentValue, config.min, config.max));
  const pillText = `${config.unit === "°C" ? currentValue.toFixed(1) : Math.round(currentValue)}${config.unit}`;
  const pillW = 46;
  const pillX = clamp(cx - pillW / 2, pad.left, W - pad.right - pillW);

  // Active intersection dots
  const dotsSvg = config.sets.map((set) => {
    const muVal = muObj && typeof muObj[set.key] === "number" ? clamp(muObj[set.key], 0, 1) : 0;
    if (muVal <= 0) return "";
    const cy = mapY(muVal);
    const isAnomaly = config.anomalyKey === set.key;
    const dx = isAnomaly ? cx - 4 : cx;
    return `
      <circle cx="${dx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" fill="${isAnomaly ? "#D97706" : "#059669"}" stroke="#FFFFFF" stroke-width="1.75" />
    `;
  }).join("");

  container.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto block" role="img" aria-label="Grafik Kurva Keanggotaan ${config.unit}">
      <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" />
      ${dzSvg}
      ${yGrid}
      ${curvesSvg}
      <line x1="${cx.toFixed(1)}" y1="${pad.top}" x2="${cx.toFixed(1)}" y2="${(pad.top + plotH).toFixed(1)}" stroke="#0F172A" stroke-width="1.25" stroke-dasharray="3 3" />
      ${dotsSvg}
      <rect x="${pillX.toFixed(1)}" y="${(pad.top + plotH - 18).toFixed(1)}" width="${pillW}" height="15" rx="3" fill="#0F172A" />
      <text x="${(pillX + pillW / 2).toFixed(1)}" y="${(pad.top + plotH - 7.5).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-size="9" font-weight="600" font-family="JetBrains Mono, monospace">${pillText}</text>
      ${xTicks}
    </svg>
  `;
}

function renderDefuzzificationChart(data, sumAlpha, sumNumerator, mergedRules, pureRefPwm) {
  const isJournal = state.mode === "replikasi_jurnal";
  const pwm = typeof data.pwm_akhir === "number" ? clamp(data.pwm_akhir, 0, 1023) : 0;
  const kategori = data.kategori_aktuator || tentukanKategori(pwm);

  dom.chartDefuzzBadge.textContent = `PWM: ${pwm.toFixed(2)} (${kategori})`;
  dom.chartDefuzzBadge.className = isJournal
    ? "text-[11px] font-mono tabular-nums font-semibold px-2 py-0.5 rounded border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] shrink-0"
    : "text-[11px] font-mono tabular-nums font-semibold px-2 py-0.5 rounded border border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] shrink-0";

  const activeRules = mergedRules
    .filter((r) => r.aktif)
    .map((r) => ({
      ...r,
      termVal: computeRuleNumerator(r, isJournal),
    }));

  const W = 540;
  const rowH = 34;
  const pad = { top: 38, right: 20, bottom: 32, left: 54 };
  const plotH = Math.max(activeRules.length, 2) * rowH + 22;
  const H = pad.top + plotH + pad.bottom;
  const plotW = W - pad.left - pad.right;

  const mapX = (v) => pad.left + (clamp(v, 0, 1023) / 1023) * plotW;

  // 2 main flat zones split at 511.5 (Seimbang/Normal) matching tentukan_kategori
  const midX = mapX(511.5);
  const zonesSvg = `
    <rect x="${pad.left}" y="${pad.top}" width="${(midX - pad.left).toFixed(1)}" height="${plotH}" fill="#FFFFFF" />
    <rect x="${midX.toFixed(1)}" y="${pad.top}" width="${(pad.left + plotW - midX).toFixed(1)}" height="${plotH}" fill="#F8FAFC" />
    <line x1="${midX.toFixed(1)}" y1="${pad.top}" x2="${midX.toFixed(1)}" y2="${pad.top + plotH}" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="3 3" />
    <text x="${((pad.left + midX) / 2).toFixed(1)}" y="${pad.top + plotH - 6}" text-anchor="middle" fill="#94A3B8" font-size="9" font-family="Inter, sans-serif">Lambat (&lt; 511.5)</text>
    <text x="${((midX + pad.left + plotW) / 2).toFixed(1)}" y="${pad.top + plotH - 6}" text-anchor="middle" fill="#94A3B8" font-size="9" font-family="Inter, sans-serif">Cepat (&gt; 511.5)</text>
  `;

  // X-axis PWM ticks
  const xTicks = [0, 255.75, 511.5, 767.25, 1023].map((val) => {
    const x = mapX(val).toFixed(1);
    const lbl = val === 511.5 ? "511.5" : String(Math.round(val));
    return `
      <line x1="${x}" y1="${pad.top + plotH}" x2="${x}" y2="${pad.top + plotH + 4}" stroke="#CBD5E1" stroke-width="1" />
      <text x="${x}" y="${H - 10}" text-anchor="middle" fill="${val === 511.5 ? "#0F172A" : "#64748B"}" font-size="9.5" font-weight="${val === 511.5 ? "600" : "400"}" font-family="JetBrains Mono, monospace">${lbl}</text>
    `;
  }).join("");

  // Active rule horizontal stems
  const rulesSvg = activeRules.length === 0
    ? `<text x="${(pad.left + plotW / 2).toFixed(1)}" y="${(pad.top + plotH / 2).toFixed(1)}" text-anchor="middle" fill="#64748B" font-size="11" font-family="Inter, sans-serif">Tidak ada aturan aktif (PWM = 0.00)</text>`
    : activeRules.map((rule, i) => {
        const cy = pad.top + 22 + i * rowH;
        const zx = mapX(rule.z);
        const radius = (4.5 + clamp(rule.alpha, 0, 1) * 3).toFixed(1);
        const labelText = `z=${rule.z.toFixed(1)} · α=${rule.alpha.toFixed(2)}`;
        const placeLeft = rule.z > 700;
        const textX = placeLeft ? zx - 11 : zx + 11;
        const anchor = placeLeft ? "end" : "start";

        return `
          <text x="${pad.left - 8}" y="${(cy + 3.5).toFixed(1)}" text-anchor="end" fill="#047857" font-size="10.5" font-weight="700" font-family="JetBrains Mono, monospace">${rule.kode}</text>
          <line x1="${pad.left}" y1="${cy.toFixed(1)}" x2="${zx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="#059669" stroke-width="3" stroke-linecap="round" />
          <circle cx="${zx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius}" fill="#059669" stroke="#FFFFFF" stroke-width="1.75" />
          <text x="${textX.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="${anchor}" fill="#0F172A" font-size="9.5" font-weight="600" font-family="JetBrains Mono, monospace">${labelText}</text>
        `;
      }).join("");

  // Vertical Defuzzification Marker(s)
  const pwmX = mapX(pwm);
  const pureX = mapX(pureRefPwm);
  const primaryColor = isJournal ? "#D97706" : "#059669";
  const primaryLabel = isJournal ? `Jurnal ${pwm.toFixed(2)}` : `PWM ${pwm.toFixed(2)}`;
  const primaryPillW = isJournal ? 92 : 82;
  const primaryPillX = clamp(pwmX - primaryPillW / 2, pad.left, W - pad.right - primaryPillW);

  let referenceSvg = "";
  if (isJournal) {
    const purePillW = 86;
    let purePillX = clamp(pureX - purePillW / 2, pad.left, W - pad.right - purePillW);
    if (Math.abs(purePillX - primaryPillX) < purePillW + 4) {
      if (pureX <= pwmX) {
        purePillX = Math.max(pad.left, primaryPillX - purePillW - 6);
      } else {
        purePillX = Math.min(W - pad.right - purePillW, primaryPillX + primaryPillW + 6);
      }
    }

    const delta = pwm - pureRefPwm;
    const shiftBar = Math.abs(pwmX - pureX) >= 12
      ? `
        <line x1="${pureX.toFixed(1)}" y1="${(pad.top + 7).toFixed(1)}" x2="${pwmX.toFixed(1)}" y2="${(pad.top + 7).toFixed(1)}" stroke="#D97706" stroke-width="2" />
        <text x="${((pureX + pwmX) / 2).toFixed(1)}" y="${(pad.top + 16).toFixed(1)}" text-anchor="middle" fill="#B45309" font-size="8.5" font-weight="700" font-family="JetBrains Mono, monospace">${delta >= 0 ? "+" : ""}${delta.toFixed(1)}</text>
      `
      : "";

    referenceSvg = `
      <line x1="${pureX.toFixed(1)}" y1="${pad.top}" x2="${pureX.toFixed(1)}" y2="${pad.top + plotH}" stroke="#059669" stroke-width="1.5" stroke-dasharray="4 3" />
      <rect x="${purePillX.toFixed(1)}" y="8" width="${purePillW}" height="18" rx="3" fill="#ECFDF5" stroke="#A7F3D0" stroke-width="1" />
      <text x="${(purePillX + purePillW / 2).toFixed(1)}" y="20" text-anchor="middle" fill="#047857" font-size="9" font-weight="600" font-family="JetBrains Mono, monospace">Murni ${pureRefPwm.toFixed(2)}</text>
      ${shiftBar}
    `;
  }

  dom.chartDefuzz.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto block" role="img" aria-label="Grafik Kontribusi Aturan Aktif dan Titik Defuzzifikasi PWM">
      ${zonesSvg}
      <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="#E2E8F0" stroke-width="1" />
      ${rulesSvg}
      ${referenceSvg}
      <line x1="${pwmX.toFixed(1)}" y1="${pad.top - 4}" x2="${pwmX.toFixed(1)}" y2="${pad.top + plotH}" stroke="${primaryColor}" stroke-width="2.25" />
      <rect x="${primaryPillX.toFixed(1)}" y="8" width="${primaryPillW}" height="18" rx="3" fill="${primaryColor}" />
      <text x="${(primaryPillX + primaryPillW / 2).toFixed(1)}" y="20" text-anchor="middle" fill="#FFFFFF" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">${primaryLabel}</text>
      ${xTicks}
    </svg>
  `;

  // Render proportional contribution bars for numerator
  dom.chartContribTotal.textContent = `Total: ${sumNumerator.toFixed(2)}`;
  if (activeRules.length === 0 || sumNumerator <= 0) {
    dom.chartContribBars.innerHTML = `<div class="text-[12px] text-[#64748B]">Tidak ada kontribusi aturan aktif.</div>`;
    return;
  }

  dom.chartContribBars.innerHTML = activeRules.map((rule) => {
    const share = (rule.termVal / sumNumerator) * 100;
    return `
      <div class="space-y-1">
        <div class="flex items-center justify-between text-[11px]">
          <span class="font-mono font-semibold text-[#0F172A]">
            ${rule.kode}
            <span class="font-sans font-normal text-[#64748B] ml-1">(${rule.konsekuen})</span>
          </span>
          <span class="font-mono tabular-nums text-[#0F172A]">
            ${rule.termVal.toFixed(2)} <span class="text-[#64748B]">(${share.toFixed(1)}%)</span>
          </span>
        </div>
        <div class="w-full h-[6px] bg-[#E2E8F0] rounded-full overflow-hidden">
          <div class="h-full ${isJournal ? "bg-[#D97706]" : "bg-[#059669]"}" style="width: ${share.toFixed(1)}%"></div>
        </div>
      </div>
    `;
  }).join("");
}

function renderResponseCurveChart(data) {
  const isJournal = state.mode === "replikasi_jurnal";
  const currentSuhu = state.suhu;
  const currentRh = Math.round(state.kelembapan);

  dom.chartSweepRhLabel.textContent = `RH ${currentRh}%`;

  // Sweep suhu 15.0°C – 38.0°C (step 0.5) at active kelembapan
  const purePts = [];
  const journalPts = [];

  for (let t = 15; t <= 38.001; t += 0.5) {
    const temp = roundTo(t, 1);
    const resPure = simulateTsukamotoLocal(temp, currentRh, "tsukamoto_murni");
    const resJurnal = simulateTsukamotoLocal(temp, currentRh, "replikasi_jurnal");
    purePts.push([temp, resPure.pwm_akhir]);
    journalPts.push([temp, resJurnal.pwm_akhir]);
  }

  const currentPure = simulateTsukamotoLocal(currentSuhu, currentRh, "tsukamoto_murni").pwm_akhir;
  const currentJournal = simulateTsukamotoLocal(currentSuhu, currentRh, "replikasi_jurnal").pwm_akhir;

  const displayPure = USE_LIVE_API && !isJournal && typeof data.pwm_akhir === "number" ? data.pwm_akhir : currentPure;
  const displayJournal = USE_LIVE_API && isJournal && typeof data.pwm_akhir === "number" ? data.pwm_akhir : currentJournal;

  dom.chartSweepPureVal.textContent = displayPure.toFixed(2);
  dom.chartSweepJournalVal.textContent = displayJournal.toFixed(2);

  const W = 960;
  const H = 228;
  const pad = { top: 22, right: 78, bottom: 30, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const mapX = (t) => pad.left + ((t - 15) / (38 - 15)) * plotW;
  const mapY = (pwm) => pad.top + (1 - clamp(pwm, 0, 1023) / 1023) * plotH;

  // Horizontal PWM gridlines & right-side actuator labels matching tentukan_kategori
  const yTicks = [0, 255.75, 511.5, 767.25, 1023];
  const yGridSvg = yTicks.map((val) => {
    const y = mapY(val).toFixed(1);
    const isMid = val === 511.5;
    const lbl = isMid ? "511.5" : String(Math.round(val));
    return `
      <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="${isMid ? "#CBD5E1" : "#E2E8F0"}" stroke-width="1" ${isMid ? 'stroke-dasharray="4 3"' : ""} />
      <text x="${pad.left - 8}" y="${(mapY(val) + 3.5).toFixed(1)}" text-anchor="end" fill="${isMid ? "#0F172A" : "#64748B"}" font-size="10" font-weight="${isMid ? "600" : "400"}" font-family="JetBrains Mono, monospace">${lbl}</text>
    `;
  }).join("");

  const rightZones = [
    { val: 255.75, label: "Lambat" },
    { val: 511.5,  label: "Seimbang" },
    { val: 767.25, label: "Cepat" },
  ].map((z) => `
    <text x="${W - pad.right + 10}" y="${(mapY(z.val) + 3.5).toFixed(1)}" text-anchor="start" fill="${z.val === 511.5 ? "#0F172A" : "#94A3B8"}" font-size="10" font-weight="${z.val === 511.5 ? "600" : "500"}" font-family="Inter, sans-serif">${z.label}</text>
  `).join("");

  // Vertical Temperature ticks (highlight Set Poin 27°C subtly)
  const xTicks = [15, 20, 24, 27, 30, 35, 38];
  const xGridSvg = xTicks.map((t) => {
    const x = mapX(t).toFixed(1);
    const isSP = t === 27;
    return `
      <line x1="${x}" y1="${pad.top}" x2="${x}" y2="${pad.top + plotH}" stroke="${isSP ? "#CBD5E1" : "#F1F5F9"}" stroke-width="1" ${isSP ? 'stroke-dasharray="2 3"' : ""} />
      <text x="${x}" y="${H - 10}" text-anchor="middle" fill="${isSP ? "#0F172A" : "#64748B"}" font-size="10" font-weight="${isSP ? "600" : "400"}" font-family="JetBrains Mono, monospace">${t}°C${isSP ? " (SP)" : ""}</text>
    `;
  }).join("");

  // Flat solid difference polygon between pure & journal curves (no gradient)
  const forwardJournal = journalPts.map(([t, p]) => `${mapX(t).toFixed(1)},${mapY(p).toFixed(1)}`).join(" ");
  const reversePure = [...purePts].reverse().map(([t, p]) => `${mapX(t).toFixed(1)},${mapY(p).toFixed(1)}`).join(" ");
  const diffBandSvg = `<polygon points="${forwardJournal} ${reversePure}" fill="#FEF3C7" fill-opacity="0.4" />`;

  const pureLinePts = purePts.map(([t, p]) => `${mapX(t).toFixed(1)},${mapY(p).toFixed(1)}`).join(" ");
  const journalLinePts = journalPts.map(([t, p]) => `${mapX(t).toFixed(1)},${mapY(p).toFixed(1)}`).join(" ");

  // Current suhu vertical crosshair & point markers
  const cx = mapX(currentSuhu);
  const pureY = mapY(displayPure);
  const journalY = mapY(displayJournal);

  const labelOnLeft = currentSuhu > 32.5;
  const lx = labelOnLeft ? cx - 10 : cx + 10;
  const lAnchor = labelOnLeft ? "end" : "start";

  let pureLabelY = pureY + 4;
  let journalLabelY = journalY - 7;
  if (Math.abs(pureLabelY - journalLabelY) < 14) {
    if (displayJournal >= displayPure) {
      journalLabelY = Math.max(pad.top + 11, journalY - 9);
      pureLabelY = Math.min(pad.top + plotH - 4, pureY + 13);
    } else {
      pureLabelY = Math.max(pad.top + 11, pureY - 9);
      journalLabelY = Math.min(pad.top + plotH - 4, journalY + 13);
    }
  }

  dom.chartResponseCurve.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto block" role="img" aria-label="Kurva Respon Output PWM terhadap Suhu">
      <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" />
      ${xGridSvg}
      ${yGridSvg}
      ${rightZones}
      ${diffBandSvg}

      <!-- Kurva Replikasi Jurnal (Hlm. 151–152) -->
      <polyline
        points="${journalLinePts}"
        fill="none"
        stroke="#D97706"
        stroke-width="${isJournal ? "2.5" : "1.75"}"
        ${isJournal ? "" : 'stroke-dasharray="5 4"'}
        stroke-linejoin="round"
      />

      <!-- Kurva Tsukamoto Murni -->
      <polyline
        points="${pureLinePts}"
        fill="none"
        stroke="#059669"
        stroke-width="${isJournal ? "1.75" : "2.5"}"
        stroke-linejoin="round"
      />

      <!-- Crosshair Suhu Aktif -->
      <line x1="${cx.toFixed(1)}" y1="${pad.top}" x2="${cx.toFixed(1)}" y2="${(pad.top + plotH).toFixed(1)}" stroke="#0F172A" stroke-width="1.25" stroke-dasharray="3 3" />

      <!-- Titik & Label Jurnal -->
      <circle cx="${cx.toFixed(1)}" cy="${journalY.toFixed(1)}" r="${isJournal ? "5.5" : "4"}" fill="#D97706" stroke="#FFFFFF" stroke-width="1.75" />
      <text x="${lx.toFixed(1)}" y="${journalLabelY.toFixed(1)}" text-anchor="${lAnchor}" fill="#B45309" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">Jurnal: ${displayJournal.toFixed(2)}</text>

      <!-- Titik & Label Murni -->
      <circle cx="${cx.toFixed(1)}" cy="${pureY.toFixed(1)}" r="${isJournal ? "4" : "5.5"}" fill="#059669" stroke="#FFFFFF" stroke-width="1.75" />
      <text x="${lx.toFixed(1)}" y="${pureLabelY.toFixed(1)}" text-anchor="${lAnchor}" fill="#047857" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">Murni: ${displayPure.toFixed(2)}</text>
    </svg>
  `;
}

function renderCharts(data, sumAlpha, sumNumerator, mergedRules, pureRefPwm) {
  const isJournal = state.mode === "replikasi_jurnal";
  renderMembershipCurveChart(
    dom.chartMuSuhu,
    dom.chartMuSuhuSummary,
    SUHU_CURVE_CONFIG,
    state.suhu,
    data.mu_suhu
  );
  renderMembershipCurveChart(
    dom.chartMuRh,
    dom.chartMuRhSummary,
    getRhCurveConfig(isJournal),
    state.kelembapan,
    data.mu_kelembapan
  );
  renderDefuzzificationChart(data, sumAlpha, sumNumerator, mergedRules, pureRefPwm);
  renderResponseCurveChart(data);
}

/* ==========================================================================
   Event Listeners & Sinkronisasi Input
   ========================================================================== */
function setSuhu(value, syncInputField = true) {
  const clamped = clamp(Math.round(value * 2) / 2, 15, 38);
  state.suhu = clamped;
  dom.sliderSuhu.value = String(clamped);
  if (syncInputField) {
    dom.inputSuhu.value = Number.isInteger(clamped) ? String(clamped) : clamped.toFixed(1);
  }
  scheduleInference();
}

function setKelembapan(value, syncInputField = true) {
  const clamped = clamp(Math.round(value), 25, 95);
  state.kelembapan = clamped;
  dom.sliderKelembapan.value = String(clamped);
  if (syncInputField) {
    dom.inputKelembapan.value = String(clamped);
  }
  scheduleInference();
}

function bindEvents() {
  // Mode segmented tabs
  dom.modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const nextMode = tab.dataset.mode;
      if (nextMode === state.mode) return;
      state.mode = nextMode;
      computeInference();
    });
  });

  // Slider Suhu -> Input Suhu
  dom.sliderSuhu.addEventListener("input", (e) => {
    setSuhu(parseFloat(e.target.value), true);
  });

  // Input Suhu -> Slider Suhu
  dom.inputSuhu.addEventListener("input", (e) => {
    const parsed = parseFloat(e.target.value);
    if (!Number.isNaN(parsed) && parsed >= 15 && parsed <= 38) {
      setSuhu(parsed, false);
    }
  });

  dom.inputSuhu.addEventListener("change", (e) => {
    const parsed = parseFloat(e.target.value);
    setSuhu(Number.isNaN(parsed) ? state.suhu : parsed, true);
  });

  // Slider Kelembapan -> Input Kelembapan
  dom.sliderKelembapan.addEventListener("input", (e) => {
    setKelembapan(parseFloat(e.target.value), true);
  });

  // Input Kelembapan -> Slider Kelembapan
  dom.inputKelembapan.addEventListener("input", (e) => {
    const parsed = parseFloat(e.target.value);
    if (!Number.isNaN(parsed) && parsed >= 25 && parsed <= 95) {
      setKelembapan(parsed, false);
    }
  });

  dom.inputKelembapan.addEventListener("change", (e) => {
    const parsed = parseFloat(e.target.value);
    setKelembapan(Number.isNaN(parsed) ? state.kelembapan : parsed, true);
  });

  // Preset Skenario Uji
  dom.presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetSuhu = parseFloat(btn.dataset.suhu);
      const targetRh = parseFloat(btn.dataset.kelembapan);
      state.suhu = clamp(targetSuhu, 15, 38);
      state.kelembapan = clamp(targetRh, 25, 95);
      dom.sliderSuhu.value = String(state.suhu);
      dom.inputSuhu.value = String(state.suhu);
      dom.sliderKelembapan.value = String(state.kelembapan);
      dom.inputKelembapan.value = String(state.kelembapan);
      computeInference();
    });
  });

  // Rule table filter
  dom.ruleFilterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.ruleFilter = btn.dataset.filter;
      renderRuleFilterButtons();
      if (state.lastResult) {
        renderRulesTable(state.lastResult.aturan);
      }
    });
  });

  // Retry live API
  dom.btnRetryApi.addEventListener("click", () => {
    computeInference();
  });
}

/* ==========================================================================
   Inisialisasi Aplikasi
   ========================================================================== */
document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  computeInference();
});
