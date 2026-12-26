// app.js - CustomerSmart (Full + 6 ngôn ngữ i18n + customer_code/customer_name)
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

function formatShortMoney(n) {
  const val = Number(n || 0);
  if (val >= 1e9) return (val / 1e9).toFixed(1).replace(/\.0$/, '') + ' tỷ';
  if (val >= 1e6) return (val / 1e6).toFixed(0) + ' tr';
  return new Intl.NumberFormat('vi-VN').format(val);
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('vi-VN');
}

// 1. Khởi tạo & kiểm tra phiên đăng nhập
async function init() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) {
    $('userEmail').textContent = 'Chưa đăng nhập';
    $('customerTableBody').innerHTML =
      '<tr><td colspan="7" class="empty-cell">Vui lòng đăng nhập bằng tài khoản ARSmart / FinanceSmart trước khi sử dụng.</td></tr>';
    return;
  }

  currentUser = session.user;
  $('userEmail').textContent = currentUser.email;

  const { data: profile, error } = await db
    .from('profiles')
    .select('company_id')
    .eq('id', currentUser.id)
    .single();

  if (error || !profile?.company_id) {
    showToast('Không tìm thấy company_id trong bảng profiles.');
    return;
  }

  currentCompanyId = profile.company_id;
  await loadCustomers();
  if (typeof applyLanguage === 'function') {
    applyLanguage(typeof currentLang !== 'undefined' ? currentLang : 'vi');
  }
}

// 2. Tải danh sách khách hàng
async function loadCustomers() {
  const { data, error } = await db
    .from('customers')
    .select('*')
    .eq('company_id', currentCompanyId)
    .order('customer_code', { ascending: true });

  if (error) {
    showToast('Lỗi tải khách hàng: ' + error.message);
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

// 3. Vẽ biểu đồ Cột (Aging: % đầu cột, số tiền/số lượng giữa cột) & Tròn (% trong miếng)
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

  // Cập nhật chú thích 2 cột bên dưới biểu đồ tròn
  $('legNormal').textContent = `${counts.normal} (${pct(counts.normal)})`;
  $('legWatch').textContent = `${counts.watch} (${pct(counts.watch)})`;
  $('legHigh').textContent = `${counts.high} (${pct(counts.high)})`;
  $('legCritical').textContent = `${counts.critical} (${pct(counts.critical)})`;

  const labels = typeof t === 'function' ? t('bar_labels') : ['Bình thường', 'Cần chú ý', 'Rủi ro cao', 'Rủi ro rất cao'];
  const values = [counts.normal, counts.watch, counts.high, counts.critical];
  const centerLabels = [
    limits.normal > 0 ? formatShortMoney(limits.normal) : `${counts.normal} KH`,
    limits.watch > 0 ? formatShortMoney(limits.watch) : `${counts.watch} KH`,
    limits.high > 0 ? formatShortMoney(limits.high) : `${counts.high} KH`,
    limits.critical > 0 ? formatShortMoney(limits.critical) : `${counts.critical} KH`
  ];
  const colors = ['#16a34a', '#2563eb', '#d97706', '#dc2626'];

  // Plugin vẽ % trên đầu cột và số tiền/số lượng ở giữa cột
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

        // % ở đầu cột
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textBaseline = 'bottom';
        ctx.fillText(pct(val), bar.x, bar.y - 6);

        // Số tiền / Số KH ở giữa cột (chỉ vẽ khi cột đủ cao)
        if (barHeight >= 24 && val > 0) {
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(centerLabels[i], bar.x, (bar.y + bar.base) / 2);
        }
      });
      ctx.restore();
    }
  };

  // Biểu đồ cột (Aging)
  const barCtx = $('riskBarChart').getContext('2d');
  if (barChartInstance) barChartInstance.destroy();
  barChartInstance = new Chart(barCtx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Số khách hàng',
        data: values,
        backgroundColor: colors,
        borderRadius: 8,
        barThickness: 48
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 24 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.raw} KH (${pct(ctx.raw)}) — Hạn mức: ${formatMoney([limits.normal, limits.watch, limits.high, limits.critical][ctx.dataIndex])}`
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

  // Plugin vẽ % trực tiếp bên trong từng miếng biểu đồ tròn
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
        if (!val || (val / total) * 100 < 4.5) return; // Ẩn nếu miếng quá nhỏ
        const pos = arc.tooltipPosition();
        ctx.fillText(pct(val), pos.x, pos.y);
      });
      ctx.restore();
    }
  };

  // Biểu đồ tròn (Doughnut)
  const pieCtx = $('riskPieChart').getContext('2d');
  if (pieChartInstance) pieChartInstance.destroy();
  pieChartInstance = new Chart(pieCtx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: colors,
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '56%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.label}: ${ctx.raw} KH (${pct(ctx.raw)})`
          }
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
      `<tr><td colspan="7" class="empty-cell">${typeof t === 'function' ? t('empty_list') : 'Không có khách hàng phù hợp.'}</td></tr>`;
    return;
  }

  $('customerTableBody').innerHTML = filtered.map(c => {
    const r = c.credit_rating || 'B';
    const txtLegal = typeof t === 'function' ? t('status_legal') : 'Đang khởi kiện';
    const txtNormal = typeof t === 'function' ? t('status_normal') : 'Bình thường';
    const txtProfile = typeof t === 'function' ? t('btn_profile') : 'Hồ sơ 360°';
    const legalBadge = c.is_legal_action ? `<span class="badge badge-legal">${txtLegal}</span>` : txtNormal;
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
          <button class="btn btn-outline btn-sm" onclick="openCustomer('${c.customer_code}')">${txtProfile}</button>
        </td>
      </tr>
    `;
  }).join('');
}

// 4. Mở Modal chi tiết khách hàng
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

// 5. Lưu thông tin & hạn mức vào bảng customers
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

  if (error) return showToast('Lỗi cập nhật: ' + error.message);

  showToast('Đã cập nhật hồ sơ tín dụng!');
  await loadCustomers();
});

// Upload file trực tiếp lên Cloudflare R2 thông qua Presigned URL
async function uploadToVault(file, category) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = `${currentCompanyId}/${selectedCustomer.customer_code}/${category}/${Date.now()}_${safeName}`;

  const res = await fetch('/api/r2-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'upload',
      key,
      contentType: file.type || 'application/octet-stream',
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Không tạo được link upload R2');

  const putRes = await fetch(data.url, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  if (!putRes.ok) throw new Error('Lỗi khi tải file lên Cloudflare R2');

  return key;
}

// Xem file từ Cloudflare R2 bằng Signed URL (hết hạn sau 10 phút)
window.openVaultFile = async function (key) {
  const res = await fetch('/api/r2-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'view', key }),
  });
  const data = await res.json();
  if (!res.ok) return showToast('Không mở được file: ' + (data.error || 'Lỗi R2'));
  window.open(data.url, '_blank');
};

// 6. Hợp đồng (customer_contracts)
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
          ${ct.file_url ? `<button class="btn btn-outline btn-sm" onclick="openVaultFile('${ct.file_url}')">${t('btn_view_file')}</button>` : ''}
        </div>
      `).join('')
    : `<p class="subtitle">${t('no_contracts')}</p>`;

}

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
    showToast('Đã thêm hợp đồng!');
    loadContracts();
  } catch (err) {
    showToast('Lỗi thêm hợp đồng: ' + err.message);
  }
});

// 7. Chứng từ pháp lý & CCCD (customer_documents)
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
            <div class="item-row-meta">Số tham chiếu: ${d.ref_number || '—'} | Ngày: ${formatDate(d.doc_date)} ${d.notes ? '| ' + d.notes : ''}</div>
          </div>
          <button class="btn btn-outline btn-sm" onclick="openVaultFile('${d.file_url}')">Xem file</button>
        </div>
      `).join('')
    : '<p class="subtitle">Chưa có chứng từ nào.</p>';
}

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
    showToast('Đã tải chứng từ lên Vault!');
    loadDocs();
  } catch (err) {
    showToast('Lỗi upload chứng từ: ' + err.message);
  }
});

// 8. Lịch sử tín dụng (customer_credit_logs)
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
            <strong>${l.event_type}</strong> — ${l.description}
            <div class="item-row-meta">${formatDate(l.event_date)}</div>
          </div>
          <span class="badge ${l.impact_score >= 0 ? 'badge-A' : 'badge-BLACKLIST'}">
            ${l.impact_score >= 0 ? '+' : ''}${l.impact_score}
          </span>
        </div>
      `).join('')
    : '<p class="subtitle">Chưa có lịch sử tín dụng.</p>';
}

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
  if (error) return showToast('Lỗi ghi log: ' + error.message);

  e.target.reset();
  showToast('Đã ghi nhận lịch sử tín dụng!');
  await loadLogs();
  await loadCustomers(); // Tự cập nhật lại điểm/hạng/biểu đồ từ DB Trigger
});

// Events giao diện
$('searchInput').addEventListener('input', renderTable);
$('ratingFilter').addEventListener('change', renderTable);
$('btnRefresh').addEventListener('click', loadCustomers);
$('btnCloseModal').addEventListener('click', () => $('detailModal').classList.add('hidden'));
$('btnLogout').addEventListener('click', async () => {
  await db.auth.signOut();
  location.reload();
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $(btn.dataset.tab).classList.add('active');
  });
});

init();
