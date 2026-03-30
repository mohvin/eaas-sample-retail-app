// Primark Retail Portal — Browser JavaScript
(function () {
  'use strict';

  var API_BASE = '';
  var inventoryCache = [];
  var envInfo = { environment: 'unknown', sqlServer: '' };

  // ── Initialisation ───────────────────────────────────────────────────────

  document.addEventListener('DOMContentLoaded', function () {
    initTabs();
    initModals();
    loadHealthInfo();
    loadDashboard();
  });

  // ── Tabs ─────────────────────────────────────────────────────────────────

  function initTabs() {
    document.querySelectorAll('.nav-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        document.querySelectorAll('.nav-tab').forEach(function (t) { t.classList.remove('active'); });
        document.querySelectorAll('.tab-content').forEach(function (c) { c.classList.remove('active'); });
        tab.classList.add('active');
        var target = tab.getAttribute('data-tab');
        document.getElementById('tab-' + target).classList.add('active');
        if (target === 'dashboard') loadDashboard();
        if (target === 'orders') loadOrders();
        if (target === 'inventory') loadInventory();
        if (target === 'lowstock') loadLowStock();
      });
    });
  }

  // ── Modals ───────────────────────────────────────────────────────────────

  function initModals() {
    document.getElementById('newOrderBtn').addEventListener('click', openOrderModal);
    document.getElementById('closeModal').addEventListener('click', closeOrderModal);
    document.getElementById('cancelOrder').addEventListener('click', closeOrderModal);
    document.getElementById('closeDetailModal').addEventListener('click', function () {
      document.getElementById('orderDetailModal').classList.remove('active');
    });
    document.getElementById('addItemBtn').addEventListener('click', addItemRow);
    document.getElementById('orderForm').addEventListener('submit', submitOrder);
    document.getElementById('orderStatusFilter').addEventListener('change', loadOrders);
    document.getElementById('inventorySearch').addEventListener('input', filterInventory);
  }

  function openOrderModal() {
    loadInventoryForForm();
    document.getElementById('orderModal').classList.add('active');
  }

  function closeOrderModal() {
    document.getElementById('orderModal').classList.remove('active');
    document.getElementById('orderForm').reset();
    var container = document.getElementById('orderItems');
    container.innerHTML = '';
    addItemRow();
  }

  // ── Health & Environment ─────────────────────────────────────────────────

  function loadHealthInfo() {
    fetch(API_BASE + '/api/health')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        envInfo.environment = data.environment || 'local';
        envInfo.sqlServer = data.dependencies.database.server || '';
        document.getElementById('envBadge').textContent = envInfo.environment;
        document.getElementById('footerInfo').textContent =
          'Environment: ' + envInfo.environment +
          ' | Service: ' + data.service +
          ' | Connected to: ' + envInfo.sqlServer;
      })
      .catch(function () {
        document.getElementById('envBadge').textContent = 'disconnected';
        document.getElementById('footerInfo').textContent = 'Environment: unable to connect';
      });
  }

  // ── Dashboard ────────────────────────────────────────────────────────────

  function loadDashboard() {
    fetch(API_BASE + '/api/orders/stats/summary')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        document.getElementById('metricTotalOrders').textContent = data.totalOrders;
        document.getElementById('metricRevenue').textContent = currency(data.totalRevenue);
        document.getElementById('metricAvgOrder').textContent = currency(data.avgOrderValue);
      })
      .catch(function () {
        document.getElementById('metricTotalOrders').textContent = 'N/A';
      });

    fetch(API_BASE + '/api/inventory/stats/summary')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        document.getElementById('metricLowStock').textContent = data.lowStockCount;
      })
      .catch(function () {
        document.getElementById('metricLowStock').textContent = 'N/A';
      });

    fetch(API_BASE + '/api/orders?limit=5')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        renderRecentOrders(data.orders);
      })
      .catch(function () {
        document.getElementById('recentOrdersBody').innerHTML =
          '<tr><td colspan="6">Unable to load orders</td></tr>';
      });
  }

  function renderRecentOrders(orders) {
    var tbody = document.getElementById('recentOrdersBody');
    if (!orders || orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6">No orders found</td></tr>';
      return;
    }
    tbody.innerHTML = orders.map(function (o) {
      return '<tr class="clickable" onclick="window.__viewOrder(\'' + o.id + '\')">' +
        '<td>' + esc(o.id) + '</td>' +
        '<td>' + esc(o.customer_name) + '</td>' +
        '<td>' + esc(o.store) + '</td>' +
        '<td>' + currency(o.total_amount) + '</td>' +
        '<td><span class="badge badge-' + o.status + '">' + o.status + '</span></td>' +
        '<td>' + formatDate(o.created_at) + '</td>' +
        '</tr>';
    }).join('');
  }

  // ── Orders ───────────────────────────────────────────────────────────────

  function loadOrders() {
    var status = document.getElementById('orderStatusFilter').value;
    var url = API_BASE + '/api/orders?limit=50';
    if (status) url += '&status=' + status;

    fetch(url)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        renderOrders(data.orders);
      })
      .catch(function () {
        document.getElementById('ordersBody').innerHTML =
          '<tr><td colspan="8">Unable to load orders</td></tr>';
      });
  }

  function renderOrders(orders) {
    var tbody = document.getElementById('ordersBody');
    if (!orders || orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8">No orders found</td></tr>';
      return;
    }
    tbody.innerHTML = orders.map(function (o) {
      return '<tr>' +
        '<td><a href="#" onclick="window.__viewOrder(\'' + o.id + '\'); return false;">' + esc(o.id) + '</a></td>' +
        '<td>' + esc(o.customer_name) + '</td>' +
        '<td>' + esc(o.store) + '</td>' +
        '<td>' + o.item_count + '</td>' +
        '<td>' + currency(o.total_amount) + '</td>' +
        '<td><span class="badge badge-' + o.status + '">' + o.status + '</span></td>' +
        '<td>' + formatDate(o.created_at) + '</td>' +
        '<td>' + (o.status !== 'cancelled' && o.status !== 'fulfilled'
          ? '<select onchange="window.__updateStatus(\'' + o.id + '\', this.value)">' +
            '<option value="">Change...</option>' +
            '<option value="processing">Processing</option>' +
            '<option value="shipped">Shipped</option>' +
            '<option value="fulfilled">Fulfilled</option>' +
            '<option value="cancelled">Cancel</option>' +
            '</select>'
          : '-') +
        '</td></tr>';
    }).join('');
  }

  window.__viewOrder = function (id) {
    fetch(API_BASE + '/api/orders/' + id)
      .then(function (r) { return r.json(); })
      .then(function (order) {
        document.getElementById('orderDetailTitle').textContent = 'Order ' + order.id;
        var html = '<div class="order-detail-grid">' +
          detail('Customer', order.customer_name) +
          detail('Email', order.customer_email || '-') +
          detail('Store', order.store) +
          detail('Status', '<span class="badge badge-' + order.status + '">' + order.status + '</span>') +
          detail('Total', currency(order.total_amount)) +
          detail('Items', order.item_count) +
          detail('Created', formatDate(order.created_at)) +
          detail('Notes', order.notes || '-') +
          '</div>';
        if (order.items && order.items.length) {
          html += '<div class="order-items-section"><h3>Order Items</h3>' +
            '<table class="data-table"><thead><tr>' +
            '<th>SKU</th><th>Product</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>' +
            order.items.map(function (i) {
              return '<tr><td>' + esc(i.sku) + '</td><td>' + esc(i.product_name) +
                '</td><td>' + i.quantity + '</td><td>' + currency(i.unit_price) +
                '</td><td>' + currency(i.line_total) + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        }
        document.getElementById('orderDetailContent').innerHTML = html;
        document.getElementById('orderDetailModal').classList.add('active');
      });
  };

  window.__updateStatus = function (id, status) {
    if (!status) return;
    fetch(API_BASE + '/api/orders/' + id + '/status', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: status })
    }).then(function () { loadOrders(); });
  };

  function detail(label, value) {
    return '<div><div class="detail-label">' + label + '</div><div class="detail-value">' + value + '</div></div>';
  }

  // ── Order Creation ───────────────────────────────────────────────────────

  function loadInventoryForForm() {
    fetch(API_BASE + '/api/inventory')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        inventoryCache = data.inventory || [];
        document.querySelectorAll('.item-sku').forEach(populateSkuSelect);
      });
  }

  function populateSkuSelect(select) {
    var current = select.value;
    select.innerHTML = '<option value="">Select product...</option>';
    inventoryCache.forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.sku;
      opt.textContent = p.product_name + ' (' + currency(p.unit_price) + ') — ' + p.stock_quantity + ' in stock';
      select.appendChild(opt);
    });
    if (current) select.value = current;
  }

  function addItemRow() {
    var container = document.getElementById('orderItems');
    var row = document.createElement('div');
    row.className = 'order-item-row';
    row.innerHTML =
      '<select class="item-sku" required><option value="">Select product...</option></select>' +
      '<input type="number" class="item-qty" min="1" value="1" required>' +
      '<button type="button" class="btn btn-sm btn-danger remove-item">Remove</button>';
    container.appendChild(row);
    populateSkuSelect(row.querySelector('.item-sku'));
    row.querySelector('.remove-item').addEventListener('click', function () {
      if (container.children.length > 1) row.remove();
    });
  }

  function submitOrder(e) {
    e.preventDefault();
    var items = [];
    document.querySelectorAll('.order-item-row').forEach(function (row) {
      var sku = row.querySelector('.item-sku').value;
      var qty = parseInt(row.querySelector('.item-qty').value, 10);
      if (sku && qty > 0) items.push({ sku: sku, quantity: qty });
    });
    if (items.length === 0) { alert('Add at least one item'); return; }

    var body = {
      customer_name: document.getElementById('customerName').value,
      customer_email: document.getElementById('customerEmail').value || undefined,
      store: document.getElementById('orderStore').value,
      notes: document.getElementById('orderNotes').value || undefined,
      items: items
    };

    fetch(API_BASE + '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (r) {
        if (!r.ok) return r.json().then(function (d) { throw new Error(d.error || 'Failed'); });
        return r.json();
      })
      .then(function (order) {
        closeOrderModal();
        alert('Order created: ' + order.id);
        loadOrders();
        loadDashboard();
      })
      .catch(function (err) {
        alert('Error: ' + err.message);
      });
  }

  // ── Inventory ────────────────────────────────────────────────────────────

  var allInventory = [];

  function loadInventory() {
    fetch(API_BASE + '/api/inventory')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        allInventory = data.inventory || [];
        renderInventory(allInventory);
      })
      .catch(function () {
        document.getElementById('inventoryBody').innerHTML =
          '<tr><td colspan="8">Unable to load inventory</td></tr>';
      });
  }

  function renderInventory(items) {
    var tbody = document.getElementById('inventoryBody');
    if (!items || items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8">No items found</td></tr>';
      return;
    }
    tbody.innerHTML = items.map(function (p) {
      var stockClass = p.stock_quantity >= p.reorder_level ? 'stock-healthy'
        : p.stock_quantity >= p.reorder_level * 0.5 ? 'stock-warning' : 'stock-critical';
      return '<tr>' +
        '<td>' + esc(p.sku) + '</td>' +
        '<td>' + esc(p.product_name) + '</td>' +
        '<td>' + esc(p.category) + '</td>' +
        '<td>' + currency(p.unit_price) + '</td>' +
        '<td><span class="' + stockClass + '">' + p.stock_quantity + '</span></td>' +
        '<td>' + p.reorder_level + '</td>' +
        '<td>' + esc(p.warehouse || '-') + '</td>' +
        '<td>' + formatDate(p.last_restocked) + '</td>' +
        '</tr>';
    }).join('');
  }

  function filterInventory() {
    var q = document.getElementById('inventorySearch').value.toLowerCase();
    var filtered = allInventory.filter(function (p) {
      return p.product_name.toLowerCase().indexOf(q) !== -1 ||
        p.sku.toLowerCase().indexOf(q) !== -1;
    });
    renderInventory(filtered);
  }

  // ── Low Stock ────────────────────────────────────────────────────────────

  function loadLowStock() {
    fetch(API_BASE + '/api/inventory/low-stock')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        renderLowStock(data.inventory || []);
      })
      .catch(function () {
        document.getElementById('lowStockBody').innerHTML =
          '<tr><td colspan="7">Unable to load low stock data</td></tr>';
      });
  }

  function renderLowStock(items) {
    var tbody = document.getElementById('lowStockBody');
    if (!items || items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7">No low stock items</td></tr>';
      return;
    }
    tbody.innerHTML = items.map(function (p) {
      return '<tr>' +
        '<td>' + esc(p.sku) + '</td>' +
        '<td>' + esc(p.product_name) + '</td>' +
        '<td>' + esc(p.category) + '</td>' +
        '<td><span class="stock-critical">' + p.stock_quantity + '</span></td>' +
        '<td>' + p.reorder_level + '</td>' +
        '<td>' + esc(p.warehouse || '-') + '</td>' +
        '<td><button class="btn btn-sm btn-success" onclick="window.__restock(\'' + p.sku + '\', ' + p.reorder_level * 5 + ')">Restock to ' + (p.reorder_level * 5) + '</button></td>' +
        '</tr>';
    }).join('');
  }

  window.__restock = function (sku, qty) {
    fetch(API_BASE + '/api/inventory/' + sku + '/stock', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: qty, event_type: 'restocked' })
    })
      .then(function () { loadLowStock(); loadDashboard(); })
      .catch(function (err) { alert('Restock failed: ' + err.message); });
  };

  // ── Helpers ──────────────────────────────────────────────────────────────

  function currency(n) {
    return '\u00A3' + Number(n || 0).toFixed(2);
  }

  function formatDate(d) {
    if (!d) return '-';
    var dt = new Date(d);
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function esc(s) {
    if (!s) return '';
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(s));
    return div.innerHTML;
  }
})();
