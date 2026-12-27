// app.js — Full CRUD + Import/Export Excel & CSV + Template + 6 ngôn ngữ + R2 + Linkify
let currentUser = null;
let currentCompanyId = null;
let allCustomers = [];
let selectedCustomer = null;
let barChartInstance = null;
let pieChartInstance = null;

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2800);
}

function formatMoney(n) {
  return new Intl.NumberFormat('vi-VN').format(Number(n || 0)) + ' ₫';
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('vi-VN');
}

function linkify(text) {
  if (!text) return '';
  return String(text).replace(
    /(https?:\/\/[^\s]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer" style="color:#2563eb; text-decoration:underline; word-break:break-all;">$1</a>'
  );
}

async function init() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) {
    window.location.href = 'https://hub.financesmart-money.com';
    return;
  }

  async function init() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) {
    window.location.href = 'https://hub.financesmart-money.com';
    return;
  }

  // Kiểm tra công ty đã kích hoạt phân hệ CustomerSmart chưa
  const { data: userProfile } = await db
    .from('profiles')
    .select('company_id')
    .eq('id', session.user.id)
    .single();

  if (userProfile?.company_id) {
    const { data: company } = await db
      .from('companies')
      .select('enabled_modules')
      .eq('id', userProfile.company_id)
      .single();

    if (!company?.enabled_modules?.includes('customersmart')) {
      alert('Công ty của bạn chưa kích hoạt phân hệ CustomerSmart.');
      window.location.href = 'https://hub.financesmart-money.com';
      return;
    }
  }

  currentUser = session.user;
  $('userEmail').textContent = currentUser.email;
    
  currentUser = session.user;
  $('userEmail').textContent = currentUser.email;

  const { data: profile, error } = await db
    .from('profiles')
    .select('company_id')
    .eq('id', currentUser.id)
    .single();

  if (error || !profile?.company_id) {
    showToast('Missing company_id in profiles');
    return;
  }

  currentCompanyId = profile.company_id;
  await loadCustomers();
  if (typeof applyLanguage === 'function') {
    applyLanguage(typeof currentLang !== 'undefined' ? currentLang : 'vi');
  }
}

async function loadCustomers() {
  const { data, error } = await db
    .from('customers')
    .select('*')
    .eq('company_id', currentCompanyId)
    .order('customer_code', { ascending: true });

  if (error) {
    showToast('Error: ' + error.message);
    return;
  }

  allCustomers = data || [];
  updateKPIs();
  renderCharts();
  renderTable();
}

function updateKPIs() {
  $('kpiTotal').textContent = allCustomers.length;
  $('kpiRatingA').textContent = allCustomers.filter(c => c.credit_rating === 'A').length;
  $('kpiRatingC').textContent = allCustomers.filter(c => c.credit_rating === 'C').length;
  $('kpiLegal').textContent = allCustomers.filter(c => c.credit_rating === 'BLACKLIST' || c.is_legal_action).length;
}

function renderCharts() {
  const counts = { normal: 0, watch: 0, high: 0, critical: 0 };
  const limits = { normal: 0, watch: 0, high: 0, critical: 0 };

  allCustomers.forEach(c => {
    const lim = Number(c.credit_limit || 0);
    if (c.is_legal_action || c.credit_rating === 'BLACKLIST') {
      counts.critical++;
      limits.critical += lim;
    } else if (c.credit_rating === 'C') {
      counts.high++;
      limits.high += lim;
    } else if (c.credit_rating === 'B') {
      counts.watch++;
      limits.watch += lim;
    } else {
      counts.normal++;
      limits.normal += lim;
    }
  });

  const total = allCustomers.length || 1;
  const pct = (n) => ((n / total) * 100).toFixed(1).replace(/\.0$/, '') + '%';

  $('legNormal').textContent = `${counts.normal} (${pct(counts.normal)})`;
  $('legWatch').textContent = `${counts.watch} (${pct(counts.watch)})`;
  $('legHigh').textContent = `${counts.high} (${pct(counts.high)})`;
  $('legCritical').textContent = `${counts.critical} (${pct(counts.critical)})`;

  const labels = typeof t === 'function' ? t('bar_labels') : ['Bình thường', 'Cần chú ý', 'Rủi ro cao', 'Rủi ro rất cao'];
  const values = [counts.normal, counts.watch, counts.high, counts.critical];
  const centerLabels = [`${counts.normal}`, `${counts.watch}`, `${counts.high}`, `${counts.critical}`];
  const colors = ['#16a34a', '#2563eb', '#d97706', '#dc2626'];

  const barLabelPlugin = {
    id: 'barLabelPlugin',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      const meta = chart.getDatasetMeta(0);
      ctx.save();
      ctx.textAlign = 'center';
      meta.data.forEach((bar, i) => {
        const val = values[i];
        const barHeight = Math.abs(bar.base - bar.y);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textBaseline = 'bottom';
        ctx.fillText(pct(val), bar.x, bar.y - 6);
        if (barHeight >= 22 && val > 0) {
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(centerLabels[i], bar.x, (bar.y + bar.base) / 2);
        }
      });
      ctx.restore();
    }
  };

  const barCtx = $('riskBarChart').getContext('2d');
  if (barChartInstance) barChartInstance.destroy();
  barChartInstance = new Chart(barCtx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors, borderRadius: 8, barThickness: 48 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 24 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.raw} (${pct(ctx.raw)}) — ${formatMoney([limits.normal, limits.watch, limits.high, limits.critical][ctx.dataIndex])}`
          }
        }
      },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#f1f5f9' } },
        x: { grid: { display: false } }
      }
    },
    plugins: [barLabelPlugin]
  });

  const pieLabelPlugin = {
    id: 'pieLabelPlugin',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      const meta = chart.getDatasetMeta(0);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, sans-serif';
      meta.data.forEach((arc, i) => {
        const val = values[i];
        if (!val || (val / total) * 100 < 4.5) return;
        const pos = arc.tooltipPosition();
        ctx.fillText(pct(val), pos.x, pos.y);
      });
      ctx.restore();
    }
  };

  const pieCtx = $('riskPieChart').getContext('2d');
  if (pieChartInstance) pieChartInstance.destroy();
  pieChartInstance = new Chart(pieCtx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors, borderWidth: 2, borderColor: '#ffffff' }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '56%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.raw} (${pct(ctx.raw)})` }
        }
      }
    },
    plugins: [pieLabelPlugin]
  });
}

function renderTable() {
  const q = $('searchInput').value.trim().toLowerCase();
  const rating = $('ratingFilter').value;

  const filtered = allCustomers.filter(c => {
    const matchRating = rating === 'ALL' || c.credit_rating === rating;
    const text = [c.customer_code, c.customer_name, c.tax_code, c.id_card_number, c.legal_representative]
      .filter(Boolean).join(' ').toLowerCase();
    return matchRating && text.includes(q);
  });

  if (!filtered.length) {
    $('customerTableBody').innerHTML =
      `<tr><td colspan="7" class="empty-cell">${t('empty_list')}</td></tr>`;
    return;
  }

  $('customerTableBody').innerHTML = filtered.map(c => {
    const r = c.credit_rating || 'B';
    const legalBadge = c.is_legal_action ? `<span class="badge badge-legal">${t('status_legal')}</span>` : t('status_normal');
    return `
      <tr>
        <td><strong>${c.customer_code || '—'}</strong></td>
        <td>
          <div>${c.customer_name || '—'}</div>
          <div class="subtitle">CCCD: ${c.id_card_number || '—'}</div>
        </td>
        <td><span class="badge badge-${r}">${r}</span></td>
        <td>${c.credit_score ?? 100}</td>
        <td>${formatMoney(c.credit_limit)}</td>
        <td>${legalBadge}</td>
        <td class="text-right">
          <button class="btn btn-outline btn-sm" onclick="openCustomer('${c.customer_code}')">${t('btn_profile')}</button>
        </td>
      </tr>
    `;
  }).join('');
}

// ===== Thêm khách hàng mới =====
$('btnAddCustomer').addEventListener('click', () => {
  $('formAddCustomer').reset();
  $('addCustomerModal').classList.remove('hidden');
});
$('btnCloseAddModal').addEventListener('click', () => $('addCustomerModal').classList.add('hidden'));
$('btnCancelAdd').addEventListener('click', () => $('addCustomerModal').classList.add('hidden'));

$('formAddCustomer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    company_id: currentCompanyId,
    customer_code: $('newCode').value.trim().toUpperCase(),
    customer_name: $('newName').value.trim(),
    tax_code: $('newTax').value.trim() || null,
    id_card_number: $('newIdCard').value.trim() || null,
    legal_representative: $('newRep').value.trim() || null,
    credit_rating: $('newRating').value,
    credit_score: Number($('newScore').value || 100),
    credit_limit: Number($('newLimit').value || 0),
    payment_term_days: Number($('newTerm').value || 30),
    is_legal_action: $('newLegalFlag').checked,
    legal_notes: $('newLegalNotes').value.trim() || null
  };

  const { error } = await db.from('customers').insert(payload);
  if (error) return showToast('Error: ' + error.message);

  $('addCustomerModal').classList.add('hidden');
  showToast(t('msg_created'));
  await loadCustomers();
});

// ===== Mở Modal 360° & Sửa / Xóa khách hàng =====
window.openCustomer = async function(customerCode) {
  selectedCustomer = allCustomers.find(c => c.customer_code === customerCode);
  if (!selectedCustomer) return;

  $('modalCustomerName').textContent = `${selectedCustomer.customer_code} — ${selectedCustomer.customer_name || ''}`;
  $('modalCustomerMeta').textContent = `${t('meta_tax')}: ${selectedCustomer.tax_code || '—'} | ${t('meta_rep')}: ${selectedCustomer.legal_representative || '—'}`;

  $('editRating').value = selectedCustomer.credit_rating || 'B';
  $('editScore').value = selectedCustomer.credit_score ?? 100;
  $('editLimit').value = selectedCustomer.credit_limit ?? 0;
  $('editTerm').value = selectedCustomer.payment_term_days ?? 30;
  $('editIdCard').value = selectedCustomer.id_card_number || '';
  $('editRep').value = selectedCustomer.legal_representative || '';
  $('editLegalFlag').checked = Boolean(selectedCustomer.is_legal_action);
  $('editLegalNotes').value = selectedCustomer.legal_notes || '';

  $('detailModal').classList.remove('hidden');
  await Promise.all([loadContracts(), loadDocs(), loadLogs()]);
};

$('formCustomerInfo').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!selectedCustomer) return;

  const payload = {
    credit_rating: $('editRating').value,
    credit_score: Number($('editScore').value || 0),
    credit_limit: Number($('editLimit').value || 0),
    payment_term_days: Number($('editTerm').value || 0),
    id_card_number: $('editIdCard').value.trim() || null,
    legal_representative: $('editRep').value.trim() || null,
    is_legal_action: $('editLegalFlag').checked,
    legal_notes: $('editLegalNotes').value.trim() || null
  };

  const { error } = await db
    .from('customers')
    .update(payload)
    .eq('company_id', currentCompanyId)
    .eq('customer_code', selectedCustomer.customer_code);

  if (error) return showToast('Error: ' + error.message);

  showToast(t('msg_saved'));
  await loadCustomers();
});

$('btnDeleteCustomer').addEventListener('click', async () => {
  if (!selectedCustomer) return;
  const msg = t('confirm_del_customer')
    .replace('{code}', selectedCustomer.customer_code)
    .replace('{name}', selectedCustomer.customer_name || '');
  if (!confirm(msg)) return;

  const { error } = await db
    .from('customers')
    .delete()
    .eq('company_id', currentCompanyId)
    .eq('customer_code', selectedCustomer.customer_code);

  if (error) return showToast('Error: ' + error.message);

  $('detailModal').classList.add('hidden');
  selectedCustomer = null;
  showToast(t('msg_deleted'));
  await loadCustomers();
});

// ===== Cloudflare R2 Upload / View =====
async function uploadToVault(file, category) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = `${currentCompanyId}/${selectedCustomer.customer_code}/${category}/${Date.now()}_${safeName}`;

  const res = await fetch('/api/r2-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'upload', key, contentType: file.type || 'application/octet-stream' })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'R2 upload URL error');

  const putRes = await fetch(data.url, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file
  });
  if (!putRes.ok) throw new Error('R2 upload failed');

  return key;
}

window.openVaultFile = async function(key) {
  if (!key) return;
  if (/^https?:\/\//i.test(key)) {
    window.open(key, '_blank', 'noopener,noreferrer');
    return;
  }
  const res = await fetch('/api/r2-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'view', key })
  });
  const data = await res.json();
  if (!res.ok) return showToast('Error: ' + (data.error || 'R2 error'));
  window.open(data.url, '_blank');
};

// ===== Hợp đồng =====
async function loadContracts() {
  const { data } = await db
    .from('customer_contracts')
    .select('*')
    .eq('company_id', currentCompanyId)
    .eq('customer_id', selectedCustomer.customer_code)
    .order('signed_date', { ascending: false });

  $('contractList').innerHTML = (data || []).length
    ? data.map(ct => `
        <div class="item-row">
          <div>
            <strong>${ct.contract_number}</strong> (${ct.contract_type})
            <div class="item-row-meta">${t('signed_label')}: ${formatDate(ct.signed_date)} | ${t('expiry_label')}: ${formatDate(ct.expiry_date)}</div>
          </div>
          <div style="display:flex; gap:6px;">
            ${ct.file_url ? `<button class="btn btn-outline btn-sm" onclick="openVaultFile('${ct.file_url}')">${t('btn_view_file')}</button>` : ''}
            <button class="btn btn-outline btn-sm" style="color:#dc2626;" onclick="deleteContract('${ct.id}')">${t('btn_delete')}</button>
          </div>
        </div>
      `).join('')
    : `<p class="subtitle">${t('no_contracts')}</p>`;
}

window.deleteContract = async function(id) {
  if (!confirm(t('confirm_del_item'))) return;
  const { error } = await db.from('customer_contracts').delete().eq('id', id).eq('company_id', currentCompanyId);
  if (error) return showToast('Error: ' + error.message);
  showToast(t('msg_deleted'));
  loadContracts();
};

$('formContract').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const file = $('ctFile').files[0];
    const fileUrl = file ? await uploadToVault(file, 'CONTRACTS') : null;

    const { error } = await db.from('customer_contracts').insert({
      company_id: currentCompanyId,
      customer_id: selectedCustomer.customer_code,
      contract_number: $('ctNumber').value.trim(),
      contract_type: $('ctType').value,
      signed_date: $('ctSigned').value,
      expiry_date: $('ctExpiry').value || null,
      file_url: fileUrl,
      created_by: currentUser.id
    });
    if (error) throw error;

    e.target.reset();
    showToast(t('msg_added'));
    loadContracts();
  } catch (err) {
    showToast('Error: ' + err.message);
  }
});

// ===== CCCD & Chứng từ =====
async function loadDocs() {
  const { data } = await db
    .from('customer_documents')
    .select('*')
    .eq('company_id', currentCompanyId)
    .eq('customer_id', selectedCustomer.customer_code)
    .order('created_at', { ascending: false });

  $('docList').innerHTML = (data || []).length
    ? data.map(d => `
        <div class="item-row">
          <div>
            <strong>${d.doc_name}</strong> <span class="badge badge-B">${d.doc_category}</span>
            <div class="item-row-meta">${t('ref_label')}: ${d.ref_number || '—'} | ${t('date_label')}: ${formatDate(d.doc_date)} ${d.notes ? '| ' + linkify(d.notes) : ''}</div>
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-outline btn-sm" onclick="openVaultFile('${d.file_url}')">${t('btn_view_file')}</button>
            <button class="btn btn-outline btn-sm" style="color:#dc2626;" onclick="deleteDoc('${d.id}')">${t('btn_delete')}</button>
          </div>
        </div>
      `).join('')
    : `<p class="subtitle">${t('no_docs')}</p>`;
}

window.deleteDoc = async function(id) {
  if (!confirm(t('confirm_del_item'))) return;
  const { error } = await db.from('customer_documents').delete().eq('id', id).eq('company_id', currentCompanyId);
  if (error) return showToast('Error: ' + error.message);
  showToast(t('msg_deleted'));
  loadDocs();
};

$('formDoc').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const file = $('docFile').files[0];
    if (!file) return;
    const category = $('docCategory').value;
    const fileUrl = await uploadToVault(file, category);

    const { error } = await db.from('customer_documents').insert({
      company_id: currentCompanyId,
      customer_id: selectedCustomer.customer_code,
      doc_category: category,
      doc_name: $('docName').value.trim(),
      ref_number: $('docRef').value.trim() || null,
      doc_date: $('docDate').value || null,
      file_url: fileUrl,
      file_size_kb: Math.round(file.size / 1024),
      notes: $('docNotes').value.trim() || null,
      uploaded_by: currentUser.id
    });
    if (error) throw error;

    e.target.reset();
    showToast(t('msg_uploaded'));
    loadDocs();
  } catch (err) {
    showToast('Error: ' + err.message);
  }
});

// ===== Lịch sử tín dụng =====
async function loadLogs() {
  const { data } = await db
    .from('customer_credit_logs')
    .select('*')
    .eq('company_id', currentCompanyId)
    .eq('customer_id', selectedCustomer.customer_code)
    .order('event_date', { ascending: false });

  $('logList').innerHTML = (data || []).length
    ? data.map(l => `
        <div class="item-row">
          <div>
            <strong>${l.event_type}</strong> — ${linkify(l.description)}
            <div class="item-row-meta">${formatDate(l.event_date)}</div>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <span class="badge ${l.impact_score >= 0 ? 'badge-A' : 'badge-BLACKLIST'}">
              ${l.impact_score >= 0 ? '+' : ''}${l.impact_score}
            </span>
            <button class="btn btn-outline btn-sm" style="color:#dc2626;" onclick="deleteLog('${l.id}')">${t('btn_delete')}</button>
          </div>
        </div>
      `).join('')
    : `<p class="subtitle">${t('no_logs')}</p>`;
}

window.deleteLog = async function(id) {
  if (!confirm(t('confirm_del_item'))) return;
  const { error } = await db.from('customer_credit_logs').delete().eq('id', id).eq('company_id', currentCompanyId);
  if (error) return showToast('Error: ' + error.message);
  showToast(t('msg_deleted'));
  loadLogs();
};

$('formLog').addEventListener('submit', async (e) => {
  e.preventDefault();
  const impact = Number($('logScore').value || 0);

  const { error } = await db.from('customer_credit_logs').insert({
    company_id: currentCompanyId,
    customer_id: selectedCustomer.customer_code,
    event_type: $('logType').value,
    description: $('logDesc').value.trim(),
    impact_score: impact,
    created_by: currentUser.id
  });
  if (error) return showToast('Error: ' + error.message);

  e.target.reset();
  showToast(t('msg_added'));
  await loadLogs();
  await loadCustomers();
});

// ===== Xuất Mẫu & Xuất / Nhập đồng bộ Excel / CSV =====
const TEMPLATE_ROWS = [
  {
    customer_code: 'KH-101',
    customer_name: 'Cong ty TNHH Mau A',
    tax_code: '0312345678',
    id_card_number: '079081001234',
    legal_representative: 'Nguyen Van A',
    credit_rating: 'A',
    credit_score: 160,
    credit_limit: 500000000,
    payment_term_days: 30,
    is_legal_action: 'FALSE',
    legal_notes: ''
  },
  {
    customer_code: 'KH-102',
    customer_name: 'Dai ly Mau B',
    tax_code: '0398765432',
    id_card_number: '079082005678',
    legal_representative: 'Tran Thi B',
    credit_rating: 'C',
    credit_score: 70,
    credit_limit: 100000000,
    payment_term_days: 15,
    is_legal_action: 'TRUE',
    legal_notes: 'Link SharePoint...'
  }
];

function exportRowsToFile(rows, filename, format) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Customers');
  XLSX.writeFile(wb, `${filename}.${format}`, { bookType: format });
  showToast(t('msg_exported'));
}

function getExportData() {
  return allCustomers.map(c => ({
    customer_code: c.customer_code || '',
    customer_name: c.customer_name || '',
    tax_code: c.tax_code || '',
    id_card_number: c.id_card_number || '',
    legal_representative: c.legal_representative || '',
    credit_rating: c.credit_rating || 'B',
    credit_score: c.credit_score ?? 100,
    credit_limit: c.credit_limit ?? 0,
    payment_term_days: c.payment_term_days ?? 30,
    is_legal_action: c.is_legal_action ? 'TRUE' : 'FALSE',
    legal_notes: c.legal_notes || ''
  }));
}

$('btnTemplateXlsx').addEventListener('click', () => exportRowsToFile(TEMPLATE_ROWS, 'CustomerSmart_Template', 'xlsx'));
$('btnTemplateCsv').addEventListener('click', () => exportRowsToFile(TEMPLATE_ROWS, 'CustomerSmart_Template', 'csv'));

$('btnExportXlsx').addEventListener('click', () => {
  if (!allCustomers.length) return showToast(t('msg_no_export'));
  exportRowsToFile(getExportData(), 'CustomerSmart_Export', 'xlsx');
});
$('btnExportCsv').addEventListener('click', () => {
  if (!allCustomers.length) return showToast(t('msg_no_export'));
  exportRowsToFile(getExportData(), 'CustomerSmart_Export', 'csv');
});

$('btnImportExcel').addEventListener('click', () => $('excelInput').click());

$('excelInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);

    if (!rows.length) return showToast(t('msg_empty_file'));

    const payload = rows
      .map(r => {
        const code = String(r.customer_code || r['Mã KH'] || r['Ma KH'] || '').trim().toUpperCase();
        const name = String(r.customer_name || r['Tên KH'] || r['Tên khách hàng'] || '').trim();
        if (!code || !name) return null;

        const legalRaw = String(r.is_legal_action ?? r['Đang khởi kiện'] ?? '').trim().toUpperCase();
        const isLegal = legalRaw === 'TRUE' || legalRaw === '1' || legalRaw === 'YES' || legalRaw === 'CÓ';

        return {
          company_id: currentCompanyId,
          customer_code: code,
          customer_name: name,
          tax_code: r.tax_code || r['MST'] || null,
          id_card_number: r.id_card_number || r['CCCD'] || null,
          legal_representative: r.legal_representative || r['Người ĐD'] || null,
          credit_rating: String(r.credit_rating || r['Hạng'] || 'B').trim().toUpperCase(),
          credit_score: Number(r.credit_score ?? r['Điểm TD'] ?? 100),
          credit_limit: Number(r.credit_limit ?? r['Hạn mức'] ?? 0),
          payment_term_days: Number(r.payment_term_days ?? r['Số ngày nợ'] ?? 30),
          is_legal_action: isLegal,
          legal_notes: r.legal_notes || r['Ghi chú pháp lý'] || null
        };
      })
      .filter(Boolean);

    if (!payload.length) return showToast(t('msg_invalid_file'));

    const { error } = await db
      .from('customers')
      .upsert(payload, { onConflict: 'company_id,customer_code' });

    if (error) return showToast('Error: ' + error.message);

    showToast(t('msg_imported').replace('{n}', payload.length));
    await loadCustomers();
  } catch (err) {
    showToast('Error: ' + err.message);
  } finally {
    e.target.value = '';
  }
});

// ===== Events =====
$('searchInput').addEventListener('input', renderTable);
$('ratingFilter').addEventListener('change', renderTable);
$('btnRefresh').addEventListener('click', loadCustomers);
$('btnCloseModal').addEventListener('click', () => {
  $('detailModal').classList.add('hidden');
  selectedCustomer = null;
});
$('btnLogout').addEventListener('click', async () => {
  await db.auth.signOut();
  window.location.href = 'login.html';
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $(btn.dataset.tab).classList.add('active');
  });
});

// ===== Credit Scoring Matrix =====
window.calcMatrix = function() {
  const total =
    Number($('mPay').value) +
    Number($('mLegal').value) +
    Number($('mTenure').value) +
    Number($('mFin').value) +
    Number($('mGrowth').value);

  let rating = 'BLACKLIST';
  if (total >= 150) rating = 'A';
  else if (total >= 100) rating = 'B';
  else if (total >= 60) rating = 'C';

  $('mTotalScore').textContent = total;
  const badge = $('mSuggestRating');
  badge.textContent = rating;
  badge.className = `badge badge-${rating}`;
  return { total, rating };
};

$('btnOpenMatrix').addEventListener('click', () => {
  calcMatrix();
  $('matrixModal').classList.remove('hidden');
});
$('btnCloseMatrix').addEventListener('click', () => $('matrixModal').classList.add('hidden'));
$('btnCancelMatrix').addEventListener('click', () => $('matrixModal').classList.add('hidden'));

$('btnApplyMatrix').addEventListener('click', () => {
  const { total, rating } = calcMatrix();
  $('editScore').value = total;
  $('editRating').value = rating;
  $('matrixModal').classList.add('hidden');
  showToast(`${total} — ${rating}`);
});

init();
