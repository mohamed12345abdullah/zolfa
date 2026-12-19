"use strict";

// دالة الهروب المشتركة (public/js/escape.js)
const { esc, digits } = window.ZolfaEsc;

// ============================================================
// ROLE GATE
// اللوحة دي بتعرض استمارات كل الرجالة، فمش لكل المستخدمين.
// الـ API بيرفض الراوت لأي حد غير الأدمن والمدير (403)،
// والحاجز ده في الواجهة علشان الصفحة متفضلش تحاول تحمّل بيانات
// وتطلع رسالة خطأ مش مفهومة.
// ============================================================
const DASHBOARD_ROLES = ["admin", "manager"];

function getStoredUser() {
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (err) {
    return null;
  }
}

function hasDashboardAccess() {
  const user = getStoredUser();
  return Boolean(user && DASHBOARD_ROLES.includes(user.role));
}

// ============================================================
// CONFIG
// ============================================================
// المسار نسبي: الصفحة والـ API على نفس الدومين، فمش محتاجين رابط مطلق
const API_URL = "/api/maleForms/getMaleForms";
// Replace with your actual endpoint, e.g.:

// ============================================================
// STATE
// ============================================================
let allData     = [];
let filtered    = [];
let sortCol     = "name";
let sortDir     = 1;
let currentView = "table";

// ============================================================
// SIDEBAR TOGGLE
// ============================================================
document.getElementById("hamburger").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("open");
  document.getElementById("overlay").classList.toggle("open");
});

document.getElementById("overlay").addEventListener("click", () => {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("overlay").classList.remove("open");
});

// ============================================================
// LOAD DATA
// ============================================================
// الـ API بقى بيرجع صفحة واحدة كل مرة، واللوحة محتاجة كل الاستمارات
// علشان الفلاتر والإحصائيات تشتغل زي الأول، فبنجيب الصفحات ورا بعض.
const PAGE_SIZE = 100;
const MAX_PAGES = 50;

async function fetchAllForms(token) {
  const collected = [];
  let page = 1;
  let totalPages = 1;

  do {
    const res = await fetch(`${API_URL}?page=${page}&limit=${PAGE_SIZE}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
      },
    });

    if (!res.ok) {
      const error = new Error(`HTTP ${res.status}`);
      error.status = res.status;
      throw error;
    }

    const json = await res.json();
    if (Array.isArray(json.males)) collected.push(...json.males);
    totalPages = Number(json.totalPages) || 1;
    page += 1;
  } while (page <= totalPages && page <= MAX_PAGES);

  return collected;
}

async function loadData() {
  showState("loading");

  const token = localStorage.getItem("token");
  if (!token) {
    showUnauthorized("لازم تسجل دخول الأول علشان تفتح لوحة التحكم");
    return;
  }
  if (!hasDashboardAccess()) {
    showUnauthorized("لوحة التحكم متاحة للأدمن والمديرين فقط");
    return;
  }

  try {
    allData = await fetchAllForms(token);
    init();
  } catch (err) {
    if (err && err.status === 401) {
      showUnauthorized("انتهت الجلسة، سجل دخول من جديد");
      return;
    }
    if (err && err.status === 403) {
      showUnauthorized("لوحة التحكم متاحة للأدمن والمديرين فقط");
      return;
    }
    console.error(err);
    // Fallback: use the sample data from the document
    init();
    showState("error", (err && err.message) || "تعذّر الاتصال بالـ API");
  }
}

// ============================================================
// SAMPLE DATA (fallback for demo / offline)
// ============================================================


// ============================================================
// SHOW PAGE STATE
// ============================================================
function showState(state, msg) {
  document.getElementById("loadingState").classList.toggle("hidden", state !== "loading");
  document.getElementById("errorState").classList.toggle("hidden",   state !== "error");
  document.getElementById("dashContent").classList.toggle("hidden",  state !== "data");
  if (msg) document.getElementById("errorMsg").textContent = msg;
}

// رسالة "مش من حقك" — من غير زرار إعادة المحاولة (مفيش فايدة منه)
function showUnauthorized(message) {
  showState("error", message);
  const retry = document.querySelector('#errorState [data-action="reload"]');
  if (retry) retry.classList.add("hidden");
}

// ============================================================
// INIT
// ============================================================
function init() {
  populateNationalityFilter();
  renderStats();
  renderCharts();
  applyFilters();
  showState("data");
}

// ============================================================
// HELPERS
// ============================================================
function calcAge(birthDate) {
  if (!birthDate) return null;
  const bd = new Date(birthDate);
  const now = new Date();
  if (Number.isNaN(bd.getTime())) return null;
  let age = now.getFullYear() - bd.getFullYear();
  const m = now.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < bd.getDate())) age--;
  // تاريخ ميلاد في المستقبل (سجل قديم غلط) مالوش عمر: بنعرض "—"
  // بدل ما نعرض 0، وبيتحط في آخر الترتيب
  if (!Number.isFinite(age) || age < 0) return null;
  return age;
}

function boolText(val) {
  if (val === true  || val === "true")  return '<span class="tick">✔ نعم</span>';
  if (val === false || val === "false") return '<span class="cross">✖ لا</span>';
  return '<span class="no-data">—</span>';
}

function safeVal(v) {
  return (v === undefined || v === null || v === "") ? '<span class="no-data">—</span>' : esc(v);
}

function maritalBadge(s) {
  const map = {
    "عزب": "badge-green",
    "أعزب سبق له عقد أو كتب كتاب": "badge-blue",
    "مطلق": "badge-gold",
    "أرمل": "badge-purple"
  };
  return `<span class="badge ${map[s] || 'badge-gray'}">${s ? esc(s) : '—'}</span>`;
}

function quranText(n) {
  const parts = Number(n);
  if (!Number.isFinite(parts) || parts === 0) return "لا يحفظ";
  if (parts === 30) return "30 جزءاً (ختم كامل) ⭐";
  return `${parts} جزء`;
}

// ============================================================
// NATIONALITY FILTER
// ============================================================
function populateNationalityFilter() {
  const nationalities = [...new Set(allData.map(d => (d.basicInfo?.nationality || "").trim()).filter(Boolean))];
  const sel = document.getElementById("fNationality");
  nationalities.forEach(n => {
    const o = document.createElement("option");
    o.value = n;
    o.textContent = n;
    sel.appendChild(o);
  });
}

// ============================================================
// STATISTICS
// ============================================================
function renderStats() {
  const total    = allData.length;
  const bearded  = allData.filter(d => d.religionAndHealth?.bearded === true).length;
  const smoker   = allData.filter(d => d.religionAndHealth?.smoker  === true).length;
  const quran30  = allData.filter(d => d.religionAndHealth?.quranMemorization === 30).length;
  const expat    = allData.filter(d => d.residence?.expatriate === "نعم").length;

  const statsData = [
    { label: "إجمالي الطلبات", value: total,   icon: "📋", cls: "" },
    { label: "ملتحون",          value: bearded, icon: "🧔", cls: "gold" },
    { label: "حافظون للقرآن كاملاً", value: quran30, icon: "📖", cls: "blue" },
    { label: "مغتربون",         value: expat,   icon: "✈️", cls: "purple" },
    { label: "مدخنون",          value: smoker,  icon: "🚬", cls: "red" }
  ];

  document.getElementById("statsGrid").innerHTML = statsData.map(s => `
    <div class="stat-card ${s.cls}">
      <div class="stat-icon">${s.icon}</div>
      <div class="stat-value">${s.value}</div>
      <div class="stat-label">${s.label}</div>
    </div>
  `).join("");
}

// ============================================================
// CHARTS
// ============================================================
function renderCharts() {
  const container = document.getElementById("chartsRow");

  // Chart 1: Marital Status distribution
  const maritalCounts = {};
  allData.forEach(d => {
    const s = d.maritalInfo?.maritalStatus || "غير محدد";
    maritalCounts[s] = (maritalCounts[s] || 0) + 1;
  });

  // Chart 2: Education distribution
  const eduCounts = {};
  allData.forEach(d => {
    const e = d.educationAndWork?.education || "غير محدد";
    eduCounts[e] = (eduCounts[e] || 0) + 1;
  });

  // Chart 3: Hijab requirements
  const hijabCounts = {};
  allData.forEach(d => {
    (d.brideRequirements?.hijab || []).forEach(h => {
      hijabCounts[h] = (hijabCounts[h] || 0) + 1;
    });
  });

  const total = allData.length || 1;

  const maritalColors = ["#1a5c38","#2e8b57","#b8832a","#6c3d9e","#c0392b"];
  const eduColors     = ["#1a5c38","#2e8b57","#b8832a","#6c3d9e","#c0392b","#1e4fa3"];
  const hijabColors   = ["#1a5c38","#236b43","#2e8b57","#b8832a","#6c3d9e","#1e4fa3"];

  container.innerHTML = `
    ${buildBarChart("توزيع الحالة الاجتماعية", maritalCounts, total, maritalColors)}
    ${buildBarChart("توزيع المؤهل الدراسي", eduCounts, total, eduColors)}
    ${buildHijabChart("متطلبات الحجاب", hijabCounts, total, hijabColors)}
  `;
}

function buildBarChart(title, counts, total, colors) {
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = sorted[0]?.[1] || 1;

  const rows = sorted.map(([label, count], i) => {
    const pct = Math.round((count / max) * 100);
    return `
      <div class="bar-row">
        <div class="bar-label">${esc(label)}</div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${colors[i % colors.length]}"></div>
        </div>
        <div class="bar-count">${count}</div>
      </div>
    `;
  }).join("");

  return `
    <div class="chart-card">
      <h3>${title}</h3>
      <div class="bar-chart">${rows}</div>
    </div>
  `;
}

function buildHijabChart(title, counts, total, colors) {
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const rows = sorted.map(([label, count], i) => {
    const pct = Math.round((count / (total || 1)) * 100);
    return `
      <div class="bar-row">
        <div class="bar-label">${esc(label)}</div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${colors[i % colors.length]}"></div>
        </div>
        <div class="bar-count">${count}</div>
      </div>
    `;
  }).join("");

  return `
    <div class="chart-card">
      <h3>${title}</h3>
      <div class="bar-chart">${rows || '<p class="no-data">لا توجد بيانات</p>'}</div>
    </div>
  `;
}

// ============================================================
// FILTERS
// ============================================================
function applyFilters() {
  const search     = document.getElementById("fSearch").value.trim().toLowerCase();
  const marital    = document.getElementById("fMarital").value;
  const education  = document.getElementById("fEducation").value;
  const nationality = document.getElementById("fNationality").value;
  const expatriate = document.getElementById("fExpatriate").value;
  const bearded    = document.getElementById("fBearded").value;
  const smoker     = document.getElementById("fSmoker").value;
  const city       = document.getElementById("fCity").value.trim().toLowerCase();

  filtered = allData.filter(d => {
    const name = (d.basicInfo?.name || "").toLowerCase();
    if (search     && !name.includes(search))                                return false;
    if (marital    && d.maritalInfo?.maritalStatus !== marital)              return false;
    if (education  && d.educationAndWork?.education !== education)           return false;
    if (nationality && (d.basicInfo?.nationality || "").trim() !== nationality) return false;
    if (expatriate && d.residence?.expatriate !== expatriate)                return false;
    if (bearded    && String(d.religionAndHealth?.bearded) !== bearded)      return false;
    if (smoker     && String(d.religionAndHealth?.smoker)  !== smoker)       return false;
    if (city       && !(d.residence?.city || "").toLowerCase().includes(city)) return false;
    return true;
  });

  sortAndRender();
}

function resetFilters() {
  ["fSearch","fCity"].forEach(id => document.getElementById(id).value = "");
  ["fMarital","fEducation","fNationality","fExpatriate","fBearded","fSmoker"]
    .forEach(id => document.getElementById(id).value = "");
  applyFilters();
}

// ============================================================
// SORT
// ============================================================
function sortBy(col) {
  if (sortCol === col) {
    sortDir = -sortDir;
  } else {
    sortCol = col;
    sortDir = 1;
  }
  document.querySelectorAll("thead th").forEach(th => {
    th.classList.toggle("sorted", th.dataset.col === col);
  });
  sortAndRender();
}

function sortAndRender() {
  const getVal = (d, col) => {
    switch (col) {
      case "name":     return (d.basicInfo?.name || "").toLowerCase();
      case "age": {
        // اللي مالوش عمر صالح (تاريخ مستقبلي) بيروح آخر الترتيب
        const age = calcAge(d.basicInfo?.birthDate);
        return age === null ? 9999 : age;
      }
      case "nationality": return d.basicInfo?.nationality || "";
      case "education":   return d.educationAndWork?.education || "";
      case "job":         return d.educationAndWork?.job || "";
      case "city":        return d.residence?.city || "";
      case "maritalStatus": return d.maritalInfo?.maritalStatus || "";
      case "quranMemorization": return d.religionAndHealth?.quranMemorization || 0;
      default: return "";
    }
  };

  filtered.sort((a, b) => {
    const va = getVal(a, sortCol);
    const vb = getVal(b, sortCol);
    if (typeof va === "number") return (va - vb) * sortDir;
    return va.localeCompare(vb, "ar") * sortDir;
  });

  document.getElementById("resultsCount").textContent = filtered.length;
  renderTable();
  renderCards();
}

// ============================================================
// TABLE RENDER
// ============================================================
function renderTable() {
  const tbody = document.getElementById("tableBody");
  const empty = document.getElementById("tableEmpty");

  if (filtered.length === 0) {
    tbody.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");

  tbody.innerHTML = filtered.map((d) => {
    const age  = calcAge(d.basicInfo?.birthDate);
    const hijab = (d.brideRequirements?.hijab || [])
      .map(h => `<span class="hijab-tag">${esc(h)}</span>`)
      .join("");

    return `
      <tr data-open-id="${esc(d._id)}">
        <td class="td-name">${esc(d.basicInfo?.name) || "—"}</td>
        <td>${age !== null ? age + " سنة" : "—"}</td>
        <td>${esc((d.basicInfo?.nationality || "").trim()) || "—"}</td>
        <td>${esc(d.educationAndWork?.education) || "—"}</td>
        <td>${esc(d.educationAndWork?.job) || "—"}</td>
        <td>${esc((d.residence?.city || "").trim()) || "—"}</td>
        <td>${maritalBadge(d.maritalInfo?.maritalStatus)}</td>
        <td>${quranText(d.religionAndHealth?.quranMemorization)}</td>
        <td><div class="hijab-tags">${hijab || "—"}</div></td>
        <td><button class="btn-view" data-open-id="${esc(d._id)}">عرض</button></td>
      </tr>
    `;
  }).join("");
}

// ============================================================
// CARDS RENDER
// ============================================================
function renderCards() {
  const grid  = document.getElementById("cardsGrid");
  const empty = document.getElementById("cardsEmpty");

  if (filtered.length === 0) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");

  grid.innerHTML = filtered.map(d => {
    const age = calcAge(d.basicInfo?.birthDate);
    const hijab = (d.brideRequirements?.hijab || []).slice(0, 2)
      .map(h => `<span class="hijab-tag">${esc(h)}</span>`).join(" ");

    return `
      <div class="person-card" data-open-id="${esc(d._id)}">
        <div class="card-header">
          <div class="card-name">${esc(d.basicInfo?.name) || "—"}</div>
          <div class="card-sub">${esc(d.educationAndWork?.job)} · ${esc((d.residence?.city || "").trim())}</div>
          ${age !== null ? `<div class="card-age-badge">${age} سنة</div>` : ""}
        </div>
        <div class="card-body">
          <div class="card-row">
            <span class="card-key">الحالة</span>
            <span class="card-val">${esc(d.maritalInfo?.maritalStatus) || "—"}</span>
          </div>
          <div class="card-row">
            <span class="card-key">المؤهل</span>
            <span class="card-val">${esc(d.educationAndWork?.education) || "—"}</span>
          </div>
          <div class="card-row">
            <span class="card-key">حفظ القرآن</span>
            <span class="card-val">${quranText(d.religionAndHealth?.quranMemorization)}</span>
          </div>
          <div class="card-row">
            <span class="card-key">الحجاب المقبول</span>
            <span class="card-val"><div class="hijab-tags">${hijab || "—"}</div></span>
          </div>
        </div>
        <div class="card-footer">
          <span class="badge ${d.religionAndHealth?.bearded ? 'badge-green' : 'badge-gray'}">
            ${d.religionAndHealth?.bearded ? "ملتحٍ" : "غير ملتحٍ"}
          </span>
          <button class="btn-view" data-open-id="${esc(d._id)}">عرض التفاصيل</button>
        </div>
      </div>
    `;
  }).join("");
}

// ============================================================
// VIEW TOGGLE
// ============================================================
function setView(v) {
  currentView = v;
  document.getElementById("tableView").classList.toggle("hidden",  v !== "table");
  document.getElementById("cardsView").classList.toggle("hidden",  v !== "cards");
  document.getElementById("tableViewBtn").classList.toggle("active", v === "table");
  document.getElementById("cardsViewBtn").classList.toggle("active", v === "cards");
}

// ============================================================
// MODAL
// ============================================================
function openModal(id) {
  const d = allData.find(x => x._id === id);
  if (!d) return;

  const age = calcAge(d.basicInfo?.birthDate);

  // Head
  document.getElementById("modalName").textContent = d.basicInfo?.name || "—";
  document.getElementById("modalMeta").innerHTML = `
    <span>📍 ${esc((d.basicInfo?.nationality || "").trim()) || "—"}</span>
    <span>🎂 ${age !== null ? age + " سنة" : "—"}</span>
    <span>💼 ${esc(d.educationAndWork?.job) || "—"}</span>
    <span>🏙 ${esc((d.residence?.city || "").trim()) || "—"}</span>
  `;

  // Body sections
  const b = d.basicInfo || {};
  const ew = d.educationAndWork || {};
  const res = d.residence || {};
  const fam = d.familyInfo || {};
  const mar = d.maritalInfo || {};
  const rel = d.religionAndHealth || {};
  const br  = d.brideRequirements || {};
  const con = d.contactInfo || {};

  document.getElementById("modalBody").innerHTML = `

    <div class="modal-section">
      <div class="modal-section-title">👤 البيانات الأساسية</div>
      <div class="modal-fields">
        <div class="modal-field">
          <div class="mf-label">الاسم الكامل</div>
          <div class="mf-value">${safeVal(b.name)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">تاريخ الميلاد / العمر</div>
          <div class="mf-value">${b.birthDate ? new Date(b.birthDate).toLocaleDateString("ar-EG") + (age !== null ? ` (${age} سنة)` : "") : "—"}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">الجنسية</div>
          <div class="mf-value">${safeVal((b.nationality || "").trim())}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">لون البشرة</div>
          <div class="mf-value">${safeVal(b.skinColor)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">الوزن</div>
          <div class="mf-value">${b.weight ? esc(b.weight) + " كجم" : "—"}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">الطول</div>
          <div class="mf-value">${b.height ? esc(b.height) + " سم" : "—"}</div>
        </div>
        ${b.description ? `
        <div class="modal-field full">
          <div class="mf-label">نبذة شخصية</div>
          <div class="mf-value">${esc(b.description)}</div>
        </div>` : ""}
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">🎓 التعليم والعمل</div>
      <div class="modal-fields">
        <div class="modal-field">
          <div class="mf-label">المؤهل الدراسي</div>
          <div class="mf-value">${safeVal(ew.education)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">التخصص الجامعي</div>
          <div class="mf-value">${safeVal(ew.universityMajor)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">الوظيفة</div>
          <div class="mf-value">${safeVal(ew.job)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">وصف الوظيفة</div>
          <div class="mf-value">${safeVal(ew.jobDescription)}</div>
        </div>
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">🏠 السكن والإقامة</div>
      <div class="modal-fields">
        <div class="modal-field">
          <div class="mf-label">المدينة / المحافظة</div>
          <div class="mf-value">${safeVal((res.city || "").trim())}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">محل الإقامة الحالي</div>
          <div class="mf-value">${safeVal(res.currentPlaceOfResidence)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">مغترب</div>
          <div class="mf-value">${safeVal(res.expatriate)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">السكن الزوجي</div>
          <div class="mf-value">${safeVal(res.maritalHome)}</div>
        </div>
        ${res.maritalHomeDescription ? `
        <div class="modal-field full">
          <div class="mf-label">وصف السكن</div>
          <div class="mf-value">${esc(res.maritalHomeDescription)}</div>
        </div>` : ""}
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">👨‍👩‍👧‍👦 الأسرة</div>
      <div class="modal-fields">
        <div class="modal-field">
          <div class="mf-label">عمل الوالد</div>
          <div class="mf-value">${safeVal(fam.fatherJob)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">عمل الوالدة</div>
          <div class="mf-value">${safeVal(fam.motherJob)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">الوالدان منفصلان</div>
          <div class="mf-value">${boolText(fam.parentsSeparated)}</div>
        </div>
        <div class="modal-field full">
          <div class="mf-label">معلومات الإخوة والأخوات</div>
          <div class="mf-value">${safeVal(fam.siblingsInfo)}</div>
        </div>
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">💍 الحالة الاجتماعية</div>
      <div class="modal-fields">
        <div class="modal-field">
          <div class="mf-label">الحالة الاجتماعية</div>
          <div class="mf-value">${safeVal(mar.maritalStatus)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">نوع الزواج</div>
          <div class="mf-value">${safeVal(mar.marriageType)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">عدد الأولاد</div>
          <div class="mf-value">${esc(mar.haveChildren) || "0"}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">يقبل التعدد</div>
          <div class="mf-value">${safeVal(mar.polygamy)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">يريد الإنجاب</div>
          <div class="mf-value">${safeVal(mar.wantChildren)}</div>
        </div>
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">🕌 الدين والصحة</div>
      <div class="modal-fields">
        <div class="modal-field">
          <div class="mf-label">مدخن</div>
          <div class="mf-value">${boolText(rel.smoker)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">ملتحٍ</div>
          <div class="mf-value">${boolText(rel.bearded)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">يحافظ على الصلوات الخمس</div>
          <div class="mf-value">${boolText(rel.prayFiveTimes)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">الصلاة في المسجد</div>
          <div class="mf-value">${safeVal(rel.prayInMosque)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">حفظ القرآن الكريم</div>
          <div class="mf-value">${quranText(rel.quranMemorization)}</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">أمراض أو إعاقات</div>
          <div class="mf-value">${safeVal(rel.hasDisabilityOrIllness)}</div>
        </div>
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">🌸 مواصفات الزوجة المطلوبة</div>
      <div class="modal-fields">
        <div class="modal-field">
          <div class="mf-label">العمر المطلوب</div>
          <div class="mf-value">${esc(br.minAge) || "—"} — ${esc(br.maxAge) || "—"} سنة</div>
        </div>
        <div class="modal-field">
          <div class="mf-label">المؤهل المطلوب</div>
          <div class="mf-value">${safeVal(br.education)}</div>
        </div>
        <div class="modal-field full">
          <div class="mf-label">الحجاب المقبول</div>
          <div class="mf-value">
            <div class="hijab-tags" style="flex-wrap:wrap;gap:5px;">
              ${(br.hijab || []).map(h => `<span class="hijab-tag" style="font-size:.8rem;padding:4px 10px">${esc(h)}</span>`).join("") || "—"}
            </div>
          </div>
        </div>
        ${br.description ? `
        <div class="modal-field full">
          <div class="mf-label">مواصفات أخرى</div>
          <div class="mf-value">${esc(br.description)}</div>
        </div>` : ""}
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">📞 معلومات التواصل</div>
      <div class="modal-fields">
        <div class="modal-field">
          <div class="mf-label">WhatsApp</div>
          <div class="mf-value">
            ${con.whatsapp
              ? `<a class="contact-link" href="https://wa.me/${digits(con.whatsapp)}" target="_blank" rel="noopener noreferrer">📱 ${esc(con.whatsapp)}</a>`
              : "—"}
          </div>
        </div>
        <div class="modal-field">
          <div class="mf-label">Telegram</div>
          <div class="mf-value">${con.telegram
            ? `<a class="contact-link" href="https://t.me/${encodeURIComponent(String(con.telegram).replace(/^@/, ""))}" target="_blank" rel="noopener noreferrer">${esc(con.telegram)}</a>`
            : "—"}</div>
        </div>
        <div class="modal-field full">
          <div class="mf-label">Facebook</div>
          <div class="mf-value">${safeVal(con.facebook)}</div>
        </div>
        ${con.about ? `
        <div class="modal-field full">
          <div class="mf-label">تكلم عن نفسه</div>
          <div class="mf-value">${esc(con.about)}</div>
        </div>` : ""}
        ${con.additionalNotes ? `
        <div class="modal-field full">
          <div class="mf-label">ملاحظات إضافية</div>
          <div class="mf-value">${esc(con.additionalNotes)}</div>
        </div>` : ""}
      </div>
    </div>

  `;

  document.getElementById("modalOverlay").classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeModal(e) {
  if (e.target === document.getElementById("modalOverlay")) closeModalDirect();
}

function closeModalDirect() {
  document.getElementById("modalOverlay").classList.remove("open");
  document.body.style.overflow = "";
}

document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeModalDirect();
});

// ============================================================
// EVENTS
// كل الأحداث بقت event listeners هنا بدل onclick في الـ HTML،
// علشان الصفحة تشتغل مع CSP من غير أي سكربت inline.
// ============================================================
const ACTION_HANDLERS = {
  reload: () => loadData(),
  reset: () => resetFilters(),
  "close-modal": () => closeModalDirect(),
  "close-backdrop": (el, event) => { if (event.target === el) closeModalDirect(); },
  view: (el) => setView(el.dataset.view)
};

document.addEventListener("click", (event) => {
  const actionEl = event.target.closest("[data-action]");
  if (actionEl) {
    const handler = ACTION_HANDLERS[actionEl.dataset.action];
    if (handler) {
      event.preventDefault();
      handler(actionEl, event);
    }
    return;
  }

  const sortEl = event.target.closest("[data-sort]");
  if (sortEl) { sortBy(sortEl.dataset.sort); return; }

  const openEl = event.target.closest("[data-open-id]");
  if (openEl) { openModal(openEl.dataset.openId); }
});

// الفلاتر: أي كتابة أو اختيار بيعيد التطبيق فورًا
["fSearch", "fCity"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("input", applyFilters);
});
["fMarital", "fEducation", "fNationality", "fExpatriate", "fBearded", "fSmoker"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("change", applyFilters);
});

// ============================================================
// BOOT
// ============================================================
loadData();
