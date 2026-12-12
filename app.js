(() => {
  "use strict";
  const KEY = "ecoplantao.preview.v1";
  const TYPES = [
    { id: "normal", label: "Eco transtorácico" },
    { id: "stress", label: "Eco estresse" },
    { id: "transesophageal", label: "Eco transesofágico" },
    { id: "strain", label: "Eco com strain" }
  ];
  const moneyFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const $ = (id) => document.getElementById(id);
  const today = new Date();
  const isoToday = localIso(today);
  let pendingDelete = null;
  let toastTimer;

  function localIso(d) { const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0"); return `${y}-${m}-${day}`; }
  function newId() { return (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`); }
  function roundMoney(n) { return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100; }
  function money(n) { return moneyFmt.format(roundMoney(n)); }
  function monthKey(date) { return String(date || "").slice(0, 7); }
  function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function parseNumber(v) { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : 0; }
  function initialState() {
    return { version: 1, hospitals: [], entries: [] };
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return initialState();
      const v = JSON.parse(raw);
      if (v?.version === 1 && Array.isArray(v.hospitals) && Array.isArray(v.entries)) {
        const kept = v.hospitals.filter((h) => !h.template);
        const ids = new Set(kept.map((h) => h.id));
        const migrated = { ...v, hospitals: kept, entries: v.entries.filter((e) => ids.has(e.hospitalId)) };
        if (kept.length !== v.hospitals.length) localStorage.setItem(KEY, JSON.stringify(migrated));
        return migrated;
      }
    } catch (e) { console.warn("Não foi possível ler os dados locais.", e); }
    return initialState();
  }
  let data = loadState();
  let activeView = "production";

  function persist() { localStorage.setItem(KEY, JSON.stringify(data)); }
  function getHospital(id) { return data.hospitals.find((h) => h.id === id); }
  function selectedHospital() { return getHospital($("hospitalFilter").value) || data.hospitals[0]; }
  function selectedMonth() { return $("monthFilter").value || monthKey(isoToday); }
  function filteredEntries(hId, month) { return data.entries.filter((e) => e.hospitalId === hId && monthKey(e.date) === month); }
  function weightFor(h, type) { return Number(h?.weights?.[type] ?? (type === "normal" ? 1 : 2)); }
  function estimate(h, entries) {
    const exams = entries.filter((e) => e.kind === "exam");
    const extras = entries.filter((e) => e.kind === "bip" || e.kind === "intraop");
    const groups = new Map();
    for (const e of exams) {
      const k = `${e.date}|${e.period || "Período único"}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }
    let examValue = 0, equivalentCount = 0;
    if (h.mode === "period") {
      for (const group of groups.values()) {
        const equivalent = group.reduce((sum, e) => sum + weightFor(h, e.examType), 0);
        equivalentCount += equivalent;
        const base = Number(h.preciseBase ?? h.baseValue ?? 0);
        const extra = Number(h.preciseExtra ?? h.extraValue ?? 0);
        examValue += group.length ? roundMoney(Math.max(0, base + Math.max(0, equivalent - Number(h.threshold || 0)) * extra)) : 0;
      }
    } else {
      for (const e of exams) {
        equivalentCount += weightFor(h, e.examType);
        examValue += Number(h.examRates?.[e.examType] || 0);
      }
    }
    const bipCount = extras.filter((e) => e.kind === "bip").reduce((s, e) => s + Number(e.quantity || 1), 0);
    const intraopCount = extras.filter((e) => e.kind === "intraop").reduce((s, e) => s + Number(e.quantity || 1), 0);
    const bipValue = bipCount * Number(h.bipValue || 0);
    const intraopValue = intraopCount * Number(h.intraopValue || 0);
    return { exams, extras, groups, examValue: roundMoney(examValue), equivalentCount, bipCount, intraopCount, bipValue: roundMoney(bipValue), intraopValue: roundMoney(intraopValue), total: roundMoney(examValue + bipValue + intraopValue) };
  }
  function dateLabel(iso) { if (!iso) return "—"; const [y, m, d] = iso.split("-").map(Number); return dateFmt.format(new Date(y, m - 1, d)); }
  function typeLabel(type) { return TYPES.find((t) => t.id === type)?.label || type || "Exame"; }
  function entryKindLabel(e) { return e.kind === "bip" ? "BIP / sobreaviso" : e.kind === "intraop" ? "Intraoperatório" : typeLabel(e.examType); }
  function toast(message) { const el = $("toast"); el.textContent = message; el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600); }

  function renderHospitalOptions() {
    const options = data.hospitals.map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join("");
    const current = $("hospitalFilter").value;
    const reportCurrent = $("reportHospital").value;
    $("hospitalFilter").innerHTML = options || `<option value="">Cadastre um hospital</option>`;
    $("reportHospital").innerHTML = options || `<option value="">Cadastre um hospital</option>`;
    if (getHospital(current)) $("hospitalFilter").value = current;
    if (getHospital(reportCurrent)) $("reportHospital").value = reportCurrent;
    if (!$("hospitalFilter").value && data.hospitals[0]) $("hospitalFilter").value = data.hospitals[0].id;
    if (!$("reportHospital").value && data.hospitals[0]) $("reportHospital").value = data.hospitals[0].id;
    renderExamTypes();
  }
  function renderExamTypes() {
    const h = selectedHospital();
    $("modelNote").textContent = h ? (h.mode === "period" ? `Pagamento por período · base de ${h.threshold} equivalentes: ${money(h.baseValue)} · + ${money(h.extraValue)} por equivalente adicional.` : "Pagamento por exame · valores por categoria configurados neste hospital.") : "Cadastre um hospital para começar.";
    updateExamRowNotes();
    updateEntryKind();
  }
  function appendExamRow(values = {}) {
    const row = document.createElement("article");
    row.className = "exam-row-card";
    row.innerHTML = `<div class="exam-row-head"><b class="row-number"></b><button type="button" class="remove-exam-row" aria-label="Remover exame">Remover</button></div><div class="patient-fields"><label>Atendimento<input class="row-attendance" type="text" inputmode="numeric" autocomplete="off" placeholder="Número do atendimento" value="${esc(values.attendance || "")}"></label><label>Nome do paciente<input class="row-patient" type="text" autocomplete="off" placeholder="Nome do paciente" value="${esc(values.patientName || "")}"></label></div><div class="exam-kind-row"><label class="special-check"><input class="row-special" type="checkbox" ${values.examType && values.examType !== "normal" ? "checked" : ""}> Exame especial</label><select class="special-type" ${values.examType && values.examType !== "normal" ? "" : "hidden"}>${TYPES.filter((t) => t.id !== "normal").map((t) => `<option value="${t.id}" ${values.examType === t.id ? "selected" : ""}>${t.label}</option>`).join("")}</select><span class="exam-row-note"></span></div>`;
    $("examRows").appendChild(row);
    updateExamRowNumbers();
    updateOneExamRow(row);
  }
  function renderExamRows() { $("examRows").innerHTML = ""; appendExamRow(); }
  function updateExamRowNumbers() { document.querySelectorAll(".exam-row-card").forEach((row, i) => { row.querySelector(".row-number").textContent = `EXAME ${String(i + 1).padStart(2, "0")}`; row.querySelector(".remove-exam-row").hidden = document.querySelectorAll(".exam-row-card").length === 1; }); }
  function updateOneExamRow(row) {
    const isSpecial = row.querySelector(".row-special").checked;
    const select = row.querySelector(".special-type");
    select.hidden = !isSpecial;
    const type = isSpecial ? select.value : "normal";
    const h = selectedHospital();
    row.querySelector(".exam-row-note").textContent = `${isSpecial ? typeLabel(type) : "Ecocardiograma transtorácico"} · ${weightFor(h, type)} ${weightFor(h, type) === 1 ? "equivalente" : "equivalentes"}`;
  }
  function updateExamRowNotes() { document.querySelectorAll(".exam-row-card").forEach(updateOneExamRow); }
  function updateEntryKind() {
    const kind = $("entryKind").value;
    const isExam = kind === "exam";
    document.querySelectorAll(".exam-only").forEach((el) => el.hidden = !isExam);
    document.querySelectorAll(".bip-only").forEach((el) => el.hidden = kind !== "bip");
    document.querySelectorAll(".intraop-only").forEach((el) => el.hidden = kind !== "intraop");
    $("entryHint").textContent = isExam ? "Sem marcar “Especial”, o exame será registrado como transtorácico. Exames do mesmo período e turno são agrupados." : kind === "bip" ? `Informe o atendimento e o paciente do acionamento. BIP é lançado à parte: ${money(selectedHospital()?.bipValue || 0)} por acionamento.` : `Intraoperatório é lançado à parte: ${money(selectedHospital()?.intraopValue || 0)} por exame.`;
  }
  function renderProduction() {
    renderHospitalOptions();
    const h = selectedHospital();
    const month = selectedMonth();
    if (!h) { $("monthTotal").textContent = money(0); $("examCount").textContent = "0"; $("weightedCount").textContent = "0 equivalentes"; $("separateCount").textContent = "0"; $("entryList").innerHTML = `<div class="empty-state">Cadastre um hospital para registrar sua produção.</div>`; return; }
    const entries = filteredEntries(h.id, month).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const calc = estimate(h, entries);
    $("monthTotal").textContent = money(calc.total);
    $("monthSub").textContent = `${money(calc.examValue)} exames · ${money(calc.bipValue + calc.intraopValue)} lançamentos à parte`;
    $("examCount").textContent = String(calc.exams.length);
    $("weightedCount").textContent = `${calc.equivalentCount} equivalentes ponderados`;
    $("separateCount").textContent = String(calc.bipCount + calc.intraopCount);
    $("separateSub").textContent = `${calc.bipCount} BIP · ${calc.intraopCount} intraoperatórios`;
    $("entryListCount").textContent = `${entries.length} ${entries.length === 1 ? "registro" : "registros"}`;
    if (!entries.length) { $("entryList").innerHTML = `<div class="empty-state">Nenhum lançamento neste mês. Adicione o primeiro acima.</div>`; return; }
    $("entryList").innerHTML = entries.map((e) => {
      const chipClass = e.kind === "bip" ? "bip" : e.kind === "intraop" ? "intraop" : "";
      const person = e.kind === "exam" || e.kind === "bip" ? (e.patientName || "Paciente não informado") : (e.description || "Exame intraoperatório");
      let detail = "";
      if (e.kind === "exam") detail = `${typeLabel(e.examType)} · ${weightFor(h, e.examType)} eq. · ${esc(e.period || "Período único")}`;
      else detail = `Quantidade: ${Number(e.quantity || 1)} · ${e.kind === "bip" ? money(h.bipValue) : money(h.intraopValue)} por unidade`;
      const value = e.kind === "bip" ? money(h.bipValue * Number(e.quantity || 1)) : e.kind === "intraop" ? money(h.intraopValue * Number(e.quantity || 1)) : (h.mode === "exam" ? money(h.examRates?.[e.examType] || 0) : "Incluído no cálculo do período");
      return `<div class="entry-row"><div class="entry-date">${dateLabel(e.date)}</div><div class="entry-person"><strong>${esc(person)}</strong><small>${e.kind === "exam" || e.kind === "bip" ? `Atend. ${esc(e.attendance || "—")}` : entryKindLabel(e)}</small></div><div class="entry-detail"><span class="kind-chip ${chipClass}">${esc(entryKindLabel(e))}</span></div><div class="entry-detail"><small>${detail}</small></div><div class="entry-value">${value}</div><button class="delete-entry" data-delete="${esc(e.id)}" title="Excluir lançamento" aria-label="Excluir lançamento">×</button></div>`;
    }).join("");
  }
  function renderReport() {
    renderHospitalOptions();
    const h = getHospital($("reportHospital").value);
    const month = $("reportMonth").value || monthKey(isoToday);
    if (!h) { $("reportTotal").textContent = money(0); $("reportRows").innerHTML = `<tr><td colspan="6">Cadastre um hospital para gerar o relatório.</td></tr>`; return; }
    const entries = filteredEntries(h.id, month);
    const calc = estimate(h, entries);
    $("reportTotal").textContent = money(calc.total);
    const dates = [...new Set(entries.map((e) => e.date))].sort();
    if (!dates.length) { $("reportRows").innerHTML = `<tr><td colspan="6" style="text-align:center;color:#82949c;padding:22px">Sem produção neste mês.</td></tr>`; return; }
    const rows = dates.map((day) => {
      const dayEntries = entries.filter((e) => e.date === day);
      const dayCalc = estimate(h, dayEntries);
      return `<tr><td>${dateLabel(day)}</td><td>${dayCalc.exams.length}</td><td>${dayCalc.equivalentCount}</td><td>${dayCalc.bipCount}</td><td>${dayCalc.intraopCount}</td><td><b>${money(dayCalc.total)}</b></td></tr>`;
    });
    rows.push(`<tr><td><b>TOTAL DO MÊS</b></td><td><b>${calc.exams.length}</b></td><td><b>${calc.equivalentCount}</b></td><td><b>${calc.bipCount}</b></td><td><b>${calc.intraopCount}</b></td><td><b>${money(calc.total)}</b></td></tr>`);
    $("reportRows").innerHTML = rows.join("");
  }
  function renderHospitalCards() {
    const root = $("hospitalCards");
    if (!data.hospitals.length) { root.innerHTML = `<div class="card empty-state">Nenhum hospital cadastrado. Crie um para definir as regras de pagamento.</div>`; return; }
    root.innerHTML = data.hospitals.map((h) => {
      const period = h.mode === "period" ? `<div class="summary-item"><small>Base até ${Number(h.threshold)} equivalentes</small><b>${money(h.baseValue)}</b></div><div class="summary-item"><small>Adicional por equivalente</small><b>${money(h.extraValue)}</b></div>` : `<div class="summary-item"><small>Eco transtorácico</small><b>${money(h.examRates?.normal || 0)} / exame</b></div><div class="summary-item"><small>Modelo</small><b>Pagamento por exame</b></div>`;
      return `<article class="hospital-card"><div class="hospital-card-head"><h3>${esc(h.name)}</h3><span class="mode-pill">${h.mode === "period" ? "POR PERÍODO" : "POR EXAME"}</span></div><div class="hospital-summary">${period}<div class="summary-item"><small>BIP / sobreaviso</small><b>${money(h.bipValue)} / acionamento</b></div><div class="summary-item"><small>Intraoperatório</small><b>${money(h.intraopValue)} / exame</b></div></div><div class="hospital-foot"><small>Pesos: ${TYPES.map((t) => `${t.label.replace("Eco ", "")} ${weightFor(h, t.id)}`).join(" · ")}</small><div class="hospital-actions"><button data-edit-hospital="${esc(h.id)}">Editar</button><button class="del" data-remove-hospital="${esc(h.id)}">Excluir</button></div></div></article>`;
    }).join("");
  }
  function render() { renderProduction(); renderReport(); renderHospitalCards(); }
  function setView(view) {
    activeView = view;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    document.querySelectorAll(".view").forEach((v) => v.hidden = v.id !== `view-${view}`);
    if (view === "production") renderProduction();
    if (view === "reports") renderReport();
    if (view === "hospitals") renderHospitalCards();
  }

  function buildRuleFields(h) {
    $("weightFields").innerHTML = TYPES.map((t) => `<label>${t.label} · peso em equivalentes<input data-weight="${t.id}" type="number" min="0" step="1" value="${Number(h?.weights?.[t.id] ?? (t.id === "normal" ? 1 : 2))}"></label>`).join("");
    $("priceFields").innerHTML = TYPES.map((t) => `<label>${t.label} · valor (R$)<input data-price="${t.id}" type="number" min="0" step="0.01" value="${Number(h?.examRates?.[t.id] || 0)}"></label>`).join("");
  }
  function openHospitalDialog(hospital = null) {
    $("hospitalForm").reset();
    $("hospitalId").value = hospital?.id || "";
    $("hospitalDialogTitle").textContent = hospital ? "Editar hospital" : "Novo hospital";
    $("hospitalName").value = hospital?.name || "";
    $("paymentMode").value = hospital?.mode || "period";
    $("threshold").value = hospital?.threshold ?? 10;
    $("baseValue").value = hospital ? Number(hospital.baseValue || 0).toFixed(2) : "0.00";
    $("extraValue").value = hospital ? Number(hospital.extraValue || 0).toFixed(6) : "0.000000";
    $("bipValue").value = hospital?.bipValue ?? 0;
    $("intraopValue").value = hospital?.intraopValue ?? 0;
    buildRuleFields(hospital);
    updateModeSettings();
    $("hospitalDialog").showModal();
  }
  function updateModeSettings() {
    const period = $("paymentMode").value === "period";
    $("periodSettings").hidden = !period;
    $("examSettings").hidden = period;
  }
  function saveHospital(event) {
    event.preventDefault();
    const id = $("hospitalId").value || newId();
    const old = getHospital(id);
    const baseDisplayed = parseNumber($("baseValue").value);
    const extraDisplayed = parseNumber($("extraValue").value);
    const unchangedBase = old && baseDisplayed.toFixed(2) === Number(old.baseValue || 0).toFixed(2);
    const unchangedExtra = old && extraDisplayed.toFixed(2) === Number(old.extraValue || 0).toFixed(2);
    const hospital = {
      id, name: $("hospitalName").value.trim(), mode: $("paymentMode").value,
      threshold: Math.max(0, Math.floor(parseNumber($("threshold").value))),
      baseValue: baseDisplayed, extraValue: extraDisplayed,
      preciseBase: unchangedBase ? old.preciseBase : null,
      preciseExtra: unchangedExtra ? old.preciseExtra : null,
      bipValue: parseNumber($("bipValue").value), intraopValue: parseNumber($("intraopValue").value),
      weights: Object.fromEntries(TYPES.map((t) => [t.id, Math.max(0, Math.floor(parseNumber(document.querySelector(`[data-weight="${t.id}"]`).value)))])),
      examRates: Object.fromEntries(TYPES.map((t) => [t.id, parseNumber(document.querySelector(`[data-price="${t.id}"]`).value)])),
      template: false
    };
    if (!hospital.name) { toast("Informe o nome do hospital."); return; }
    if (old) data.hospitals = data.hospitals.map((x) => x.id === id ? hospital : x); else data.hospitals.push(hospital);
    persist(); $("hospitalDialog").close(); render(); toast(old ? "Hospital atualizado." : "Hospital cadastrado.");
  }

  function addEntry() {
    const h = selectedHospital();
    if (!h) { toast("Cadastre um hospital primeiro."); setView("hospitals"); openHospitalDialog(); return; }
    const kind = $("entryKind").value;
    const date = $("entryDate").value || isoToday;
    if (kind === "exam") {
      const period = $("periodName").value.trim();
      const rows = [...document.querySelectorAll(".exam-row-card")];
      const prepared = rows.map((row) => ({
        attendance: row.querySelector(".row-attendance").value.trim(),
        patientName: row.querySelector(".row-patient").value.trim(),
        examType: row.querySelector(".row-special").checked ? row.querySelector(".special-type").value : "normal"
      }));
      const missing = prepared.findIndex((r) => !r.attendance || !r.patientName);
      if (missing >= 0) {
        const row = rows[missing];
        (row.querySelector(".row-attendance").value.trim() ? row.querySelector(".row-patient") : row.querySelector(".row-attendance")).focus();
        toast(`Preencha atendimento e nome do exame ${missing + 1}.`); return;
      }
      const now = Date.now();
      data.entries.push(...prepared.map((r, index) => ({ id: newId(), hospitalId: h.id, kind, date, ...r, period: period || "Período único", createdAt: now + index })));
    } else if (kind === "bip") {
      const attendance = $("bipAttendance").value.trim();
      const patientName = $("bipPatientName").value.trim();
      if (!attendance || !patientName) { (attendance ? $("bipPatientName") : $("bipAttendance")).focus(); toast("Preencha atendimento e nome do paciente do BIP."); return; }
      data.entries.push({ id: newId(), hospitalId: h.id, kind, date, attendance, patientName, quantity: 1, createdAt: Date.now() });
    } else {
      const quantity = Math.max(1, Math.floor(parseNumber($("entryQuantity").value || 1)));
      data.entries.push({ id: newId(), hospitalId: h.id, kind, date, quantity, description: $("entryDescription").value.trim(), createdAt: Date.now() });
    }
    persist(); renderExamRows(); $("entryDescription").value = ""; $("entryQuantity").value = "1"; $("bipAttendance").value = ""; $("bipPatientName").value = "";
    $("monthFilter").value = monthKey(date); $("reportMonth").value = monthKey(date); render(); toast("Lançamento adicionado.");
  }
  function deleteEntry(id) { data.entries = data.entries.filter((e) => e.id !== id); persist(); $("confirmDialog").close(); render(); toast("Lançamento excluído."); }
  function deleteHospital(id) {
    const entries = data.entries.filter((e) => e.hospitalId === id).length;
    const name = getHospital(id)?.name || "este hospital";
    if (entries && !confirm(`Há ${entries} lançamento(s) em ${name}. Excluir o hospital também apagará esses registros deste navegador. Continuar?`)) return;
    data.hospitals = data.hospitals.filter((h) => h.id !== id);
    data.entries = data.entries.filter((e) => e.hospitalId !== id);
    persist(); render(); toast("Hospital excluído.");
  }
  function exportBackup() {
    const blob = new Blob([JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `ecoplantao-backup-${localIso(today)}.json`; a.click(); URL.revokeObjectURL(a.href); toast("Cópia de segurança baixada.");
  }
  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const v = JSON.parse(reader.result);
        if (!Array.isArray(v.hospitals) || !Array.isArray(v.entries)) throw new Error("Formato inválido");
        if (!confirm(`Importar ${v.hospitals.length} hospital(is) e ${v.entries.length} lançamento(s)? Os dados atuais desta prévia serão substituídos.`)) return;
        data = { version: 1, hospitals: v.hospitals, entries: v.entries }; persist(); render(); toast("Cópia importada.");
      } catch { toast("Arquivo inválido. Selecione uma cópia JSON do EcoPlantão."); }
      $("importFile").value = "";
    };
    reader.readAsText(file);
  }
  async function downloadXlsx() {
    const h = getHospital($("reportHospital").value); const month = $("reportMonth").value || monthKey(isoToday);
    if (!h) { toast("Cadastre um hospital para gerar o relatório."); return; }
    if (!window.ExcelJS) { toast("A biblioteca do Excel não carregou. Verifique sua conexão e tente novamente."); return; }
    const entries = filteredEntries(h.id, month).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
    const totals = estimate(h, entries);
    const doctor = "TULIO MARCOS COIMBRA";
    const workbook = new ExcelJS.Workbook();
    workbook.creator = doctor;
    workbook.subject = `Produção de ecocardiogramas — ${h.name}`;
    workbook.title = `Produção ${h.name} ${month}`;
    workbook.created = new Date();
    workbook.calcProperties.fullCalcOnLoad = true;

    const navy = "173F52", blue = "5E9FD0", pale = "E7F1F7", teal = "237A73", white = "FFFFFF", ink = "223C4A", line = "B8CBD5";
    const border = { top: { style: "thin", color: { argb: line } }, left: { style: "thin", color: { argb: line } }, bottom: { style: "thin", color: { argb: line } }, right: { style: "thin", color: { argb: line } } };
    const moneyFormat = '"R$" #,##0.00';
    const monthNames = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
    const [year, monthNumber] = month.split("-").map(Number);
    const monthLabel = monthNames[(monthNumber || 1) - 1] + "/" + year;
    const dateValue = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, 12, 0, 0); };
    const formulaCell = (formula, result) => ({ formula, result: roundMoney(result) });

    const production = workbook.addWorksheet("PRODUÇÃO", { views: [{ state: "frozen", ySplit: 1 }] });
    production.columns = [
      { key: "date", width: 13 }, { key: "attendance", width: 16 }, { key: "patient", width: 29 },
      { key: "period", width: 21 }, { key: "unit", width: 23 }, { key: "doctor", width: 27 },
      { key: "exam", width: 31 }, { key: "quantity", width: 18 }, { key: "amount", width: 18 }
    ];
    const headers = ["DATA", "ATENDIMENTO", "PACIENTE", "TIPO PERÍODO", "UNIDADE", "MÉDICO", "TIPO DE EXAME", "QUANTIDADE EXAME", "VALOR BRUTO"];
    production.addRow(headers);
    production.getRow(1).height = 32;
    production.getRow(1).eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: blue } }; cell.font = { bold: true, color: { argb: white }, name: "Arial", size: 10 }; cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; cell.border = border; });

    const examGroups = new Map();
    for (const e of entries.filter((x) => x.kind === "exam")) {
      const key = `${e.date}|${e.period || "Período único"}`;
      if (!examGroups.has(key)) examGroups.set(key, []);
      examGroups.get(key).push(e);
    }
    const sortedGroups = [...examGroups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    for (const [, group] of sortedGroups) {
      const groupCalc = estimate(h, group);
      const groupValue = h.mode === "period" ? groupCalc.examValue : group.reduce((sum, e) => sum + Number(h.examRates?.[e.examType] || 0), 0);
      const weighted = group.reduce((sum, e) => sum + weightFor(h, e.examType), 0);
      let first = true;
      for (const e of group) {
        const repetitions = Math.max(1, Math.floor(weightFor(h, e.examType)));
        for (let i = 0; i < repetitions; i++) {
          const row = production.addRow([dateValue(e.date), e.attendance || "", e.patientName || "", e.period || "Período único", h.name.toUpperCase(), doctor, typeLabel(e.examType).toUpperCase(), first ? weighted : null, first ? roundMoney(groupValue) : null]);
          row.eachCell((cell) => { cell.font = { name: "Arial", size: 10, color: { argb: ink } }; cell.border = border; cell.alignment = { vertical: "middle", wrapText: true }; });
          row.getCell(1).numFmt = "dd/mm/yyyy";
          row.getCell(8).alignment = { horizontal: "center", vertical: "middle" };
          row.getCell(9).numFmt = moneyFormat;
          if (e.examType !== "normal") row.eachCell((cell) => { cell.font = { name: "Arial", size: 10, bold: true, color: { argb: ink } }; });
          first = false;
        }
      }
    }
    for (const e of entries.filter((x) => x.kind === "bip" || x.kind === "intraop")) {
      const qty = Number(e.quantity || 1);
      const label = e.kind === "bip" ? "BIP / SOBREAVISO" : "INTRAOPERATÓRIO";
      const patient = e.kind === "bip" ? e.patientName || "" : e.description || "";
      const amount = (e.kind === "bip" ? Number(h.bipValue || 0) : Number(h.intraopValue || 0)) * qty;
      const row = production.addRow([dateValue(e.date), e.attendance || "", patient, "", h.name.toUpperCase(), doctor, label, qty, roundMoney(amount)]);
      row.eachCell((cell) => { cell.font = { name: "Arial", size: 10, color: { argb: ink } }; cell.border = border; cell.alignment = { vertical: "middle", wrapText: true }; });
      row.getCell(1).numFmt = "dd/mm/yyyy"; row.getCell(8).alignment = { horizontal: "center", vertical: "middle" }; row.getCell(9).numFmt = moneyFormat;
    }
    if (production.rowCount === 1) {
      const emptyRow = production.addRow([null, null, "Sem produção registrada neste mês", null, h.name.toUpperCase(), doctor, null, 0, 0]);
      emptyRow.eachCell((cell) => { cell.font = { name: "Arial", size: 10, italic: true, color: { argb: ink } }; cell.border = border; });
    }
    const lastDetail = production.rowCount;
    const totalRowNo = lastDetail + 2;
    const totalRow = production.getRow(totalRowNo);
    totalRow.getCell(8).value = "VALOR TOTAL";
    totalRow.getCell(9).value = formulaCell(`SUM(I2:I${lastDetail})`, totals.total);
    totalRow.getCell(8).font = totalRow.getCell(9).font = { name: "Arial", size: 10, bold: true, color: { argb: white } };
    totalRow.getCell(8).fill = totalRow.getCell(9).fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } };
    totalRow.getCell(8).border = totalRow.getCell(9).border = border;
    totalRow.getCell(9).numFmt = moneyFormat;
    production.autoFilter = { from: "A1", to: `I${lastDetail}` };

    const summary = workbook.addWorksheet("CIBAN");
    summary.columns = [{ width: 5 }, { width: 37 }, { width: 18 }, { width: 17 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 20 }];
    const mergeTitle = (row, text, size, color = navy) => {
      summary.mergeCells(`B${row}:H${row}`); const cell = summary.getCell(`B${row}`); cell.value = text; cell.font = { name: "Arial", size, bold: true, color: { argb: white } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } }; cell.alignment = { horizontal: "center", vertical: "middle" };
      for (let col = 2; col <= 8; col++) summary.getCell(row, col).border = border;
    };
    mergeTitle(1, "CIBAN", 12);
    mergeTitle(2, h.name.toUpperCase(), 13, blue);
    mergeTitle(3, "DEMONSTRATIVO DE REPASSES - HONORÁRIOS MÉDICOS", 11, navy);
    summary.getRow(1).height = 24; summary.getRow(2).height = 27; summary.getRow(3).height = 24;
    summary.getCell("B5").value = "MÊS DE REFERÊNCIA"; summary.getCell("D5").value = monthLabel; summary.getCell("G5").value = "DATA DE PAGAMENTO";
    summary.getCell("B6").value = "MÉDICO"; summary.getCell("D6").value = doctor;
    ["B5", "G5", "B6"].forEach((a) => { summary.getCell(a).font = { name: "Arial", size: 10, bold: true, color: { argb: navy } }; });
    ["D5", "D6"].forEach((a) => { summary.getCell(a).font = { name: "Arial", size: 10, color: { argb: ink } }; });
    mergeTitle(8, "DEMONSTRATIVO DE PAGAMENTO / PRODUÇÃO", 10, blue);
    summary.getCell("B9").value = "DESCRIÇÃO"; summary.getCell("H9").value = "VALOR";
    for (let col = 2; col <= 8; col++) { const cell = summary.getCell(9, col); cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: pale } }; cell.font = { name: "Arial", size: 10, bold: true, color: { argb: navy } }; cell.border = border; }
    const bipTotal = totals.bipValue, intraopTotal = totals.intraopValue, examsTotal = roundMoney(totals.examValue);
    const bipFormula = `SUMIF('PRODUÇÃO'!G2:G${lastDetail},"BIP / SOBREAVISO",'PRODUÇÃO'!I2:I${lastDetail})`;
    const intraopFormula = `SUMIF('PRODUÇÃO'!G2:G${lastDetail},"INTRAOPERATÓRIO",'PRODUÇÃO'!I2:I${lastDetail})`;
    const rows = [
      [10, "VALOR TOTAL DE EXAMES / PERÍODOS", `H${10}`, formulaCell(`SUM('PRODUÇÃO'!I2:I${lastDetail})-${bipFormula}-${intraopFormula}`, examsTotal)],
      [11, "BIP / SOBREAVISO", `H${11}`, formulaCell(bipFormula, bipTotal)],
      [12, "INTRAOPERATÓRIOS", `H${12}`, formulaCell(intraopFormula, intraopTotal)],
      [14, "VALOR ESTIMADO A RECEBER", `H${14}`, formulaCell(`SUM('PRODUÇÃO'!I2:I${lastDetail})`, totals.total)]
    ];
    for (const [rowNum, label, address, value] of rows) {
      summary.mergeCells(`B${rowNum}:F${rowNum}`); summary.getCell(`B${rowNum}`).value = label; summary.getCell(address).value = value;
      for (let col = 2; col <= 8; col++) { const cell = summary.getCell(rowNum, col); cell.border = border; cell.font = { name: "Arial", size: 10, bold: rowNum === 14, color: { argb: rowNum === 14 ? white : ink } }; if (rowNum === 14) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: teal } }; }
      summary.getCell(address).numFmt = moneyFormat; summary.getCell(address).alignment = { horizontal: "right" };
    }
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `ecoplantao-${h.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${month}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Planilha Excel gerada.");
  }

  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  $("hospitalFilter").addEventListener("change", () => { renderExamTypes(); renderProduction(); });
  $("monthFilter").addEventListener("change", renderProduction);
  $("reportHospital").addEventListener("change", renderReport);
  $("reportMonth").addEventListener("change", renderReport);
  $("entryKind").addEventListener("change", updateEntryKind);
  $("addExamRow").addEventListener("click", () => { appendExamRow(); document.querySelector(".exam-row-card:last-child .row-attendance")?.focus(); });
  $("examRows").addEventListener("change", (e) => { const row = e.target.closest(".exam-row-card"); if (row && (e.target.matches(".row-special") || e.target.matches(".special-type"))) updateOneExamRow(row); });
  $("examRows").addEventListener("click", (e) => { const button = e.target.closest(".remove-exam-row"); if (!button) return; button.closest(".exam-row-card").remove(); updateExamRowNumbers(); });
  $("paymentMode").addEventListener("change", updateModeSettings);
  $("addEntryBtn").addEventListener("click", addEntry);
  $("hospitalForm").addEventListener("submit", saveHospital);
  $("newHospitalBtn").addEventListener("click", () => openHospitalDialog());
  $("newHospitalBtn2").addEventListener("click", () => openHospitalDialog());
  $("hospitalCards").addEventListener("click", (e) => {
    const edit = e.target.closest("[data-edit-hospital]"); const remove = e.target.closest("[data-remove-hospital]");
    if (edit) openHospitalDialog(getHospital(edit.dataset.editHospital)); if (remove) deleteHospital(remove.dataset.removeHospital);
  });
  $("entryList").addEventListener("click", (e) => { const btn = e.target.closest("[data-delete]"); if (!btn) return; pendingDelete = btn.dataset.delete; $("confirmDialog").showModal(); });
  $("confirmDeleteBtn").addEventListener("click", () => { if (pendingDelete) deleteEntry(pendingDelete); pendingDelete = null; });
  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => $(b.dataset.close).close()));
  $("exportBtn").addEventListener("click", exportBackup);
  $("importFile").addEventListener("change", (e) => { if (e.target.files?.[0]) importBackup(e.target.files[0]); });
  $("xlsxBtn").addEventListener("click", downloadXlsx);

  $("entryDate").value = isoToday; $("monthFilter").value = monthKey(isoToday); $("reportMonth").value = monthKey(isoToday); renderExamRows();
  render();
})();
