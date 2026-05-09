(function () {
  function esc(value) {
    var div = document.createElement('div');
    div.textContent = String(value == null ? '' : value);
    return div.innerHTML;
  }

  function api(action, payload) {
    var base = window.__TABBY_DASHBOARD_API__ || '/api/';
    return fetch(base + '?api=' + encodeURIComponent(action), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload || {})
    }).then(function (response) {
      return response.text().then(function (text) {
        var data = text ? JSON.parse(text) : {};
        if (!response.ok || data.ok === false) {
          throw new Error(data.error || ('Request failed with status ' + response.status));
        }
        return data;
      });
    });
  }

  function pct(a, b) {
    a = Number(a || 0);
    b = Number(b || 0);
    var total = a + b;
    return total > 0 ? Math.round((a / total) * 100) + '%' : '-';
  }

  function score(value) {
    return value ? Math.round(Number(value)) + '%' : '-';
  }

  function badge(text, cls) {
    return '<span class="badge ' + esc(cls || 'badge-gray') + '">' + esc(text) + '</span>';
  }

  function ensureInsightsHost() {
    var existing = document.getElementById('managerQaGuardian');
    if (existing) return existing;
    var anchor = document.getElementById('mgrTable') || document.querySelector('.manager-trainer-row')?.closest('.card');
    var host = document.createElement('div');
    host.id = 'managerQaGuardian';
    host.className = 'card manager-qa-guardian';
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(host, anchor);
    } else {
      (document.getElementById('page') || document.body).appendChild(host);
    }
    return host;
  }

  function renderManagerInsights(data) {
    var insights = data.qa_insights || {};
    var stats = data.stats || {};
    var alerts = insights.recent_alerts || [];
    var topics = insights.risky_topics || [];
    var host = ensureInsightsHost();
    var alertRows = alerts.length ? alerts.map(function (a) {
      var label = a.ce_name ? badge(a.ce_name, 'badge-red') : (a.needs_review ? badge('Review', 'badge-yellow') : badge('Low score', 'badge-gray'));
      return '<div class="mgr-qa-row">' +
        '<div><div class="tbl-name">' + esc(a.agent) + ' <span style="font-family:var(--mono);color:' + (Number(a.score) < 70 ? 'var(--red)' : 'var(--g700)') + '">' + esc(a.score) + '%</span></div>' +
        '<div class="tbl-email">' + esc(a.topic) + '</div><div class="mgr-qa-note">' + esc(a.note || '') + '</div></div>' +
        '<div>' + label + '</div>' +
      '</div>';
    }).join('') : '<div class="mgr-empty-mini">No QA alerts yet</div>';
    var topicRows = topics.length ? topics.map(function (t) {
      return '<div class="mgr-qa-topic">' +
        '<span>' + esc(t.topic) + '</span>' +
        '<b style="color:' + (Number(t.avg_score) < 70 ? 'var(--red)' : 'var(--g900)') + '">' + esc(t.avg_score) + '%</b>' +
        '<small>' + esc(t.count) + ' evals �� ' + esc(t.critical_errors) + ' CE �� ' + esc(t.controllable) + ' controllable</small>' +
      '</div>';
    }).join('') : '<div class="mgr-empty-mini">No risky topics yet</div>';

    host.innerHTML =
      '<div class="card-head">' +
        '<div><div class="card-title">QA Guardian</div><div class="tbl-email">Critical-error audit, controllable issues, and risky topic watchlist</div></div>' +
        '<button type="button" class="btn btn-ghost btn-sm manager-qa-refresh">Refresh</button>' +
      '</div>' +
      '<div class="mgr-qa-metrics">' +
        '<div><span>Critical Errors</span><b class="red-text">' + esc(stats.critical_error_count || 0) + '</b></div>' +
        '<div><span>Guardrail Reviews</span><b>' + esc(stats.guardrail_review_count || 0) + '</b></div>' +
        '<div><span>Controllable</span><b>' + esc(stats.controllable_count || 0) + '</b></div>' +
        '<div><span>Open Tickets</span><b>' + esc(stats.open_ticket_count || 0) + '</b></div>' +
      '</div>' +
      '<div class="mgr-qa-grid">' +
        '<div><div class="mgr-qa-title">Recent Alerts</div><div class="mgr-qa-list">' + alertRows + '</div></div>' +
        '<div><div class="mgr-qa-title">Risky Topics</div><div class="mgr-qa-list">' + topicRows + '</div></div>' +
      '</div>';
  }

  function loadManagerInsights() {
    if (!(window.__DASHBOARD_BOOTSTRAP__ && window.__DASHBOARD_BOOTSTRAP__.isManager)) return;
    api('manager_data').then(renderManagerInsights).catch(function () {});
  }

  function riskLabel(trainee) {
    var avg = Number(trainee.avg_qa || 0);
    var dsat = Number(trainee.dsat || 0);
    var csat = Number(trainee.csat || 0);
    if (avg && avg < 70) return 'QA risk';
    if (dsat > csat && dsat > 0) return 'DSAT risk';
    if (Number(trainee.access_enabled) === 0) return 'Access off';
    return 'Healthy';
  }

  function rowIdentity(row) {
    var id = row.getAttribute('data-trainer-id') || '';
    if (id) return { trainer_id: Number(id) };
    var emailNode = row.querySelector('.tbl-email');
    var email = emailNode ? emailNode.textContent.trim().toLowerCase() : '';
    return email ? { trainer_email: email } : null;
  }

  function detailsContainer() {
    var table = document.getElementById('mgrTable') || document.querySelector('.manager-trainer-row')?.closest('.card');
    var host = document.getElementById('managerTrainerDetailFix');
    if (!host) {
      host = document.createElement('div');
      host.id = 'managerTrainerDetailFix';
      host.className = 'card manager-detail-fix';
      if (table && table.parentNode) {
        table.parentNode.insertBefore(host, table.nextSibling);
      } else {
        (document.getElementById('page') || document.body).appendChild(host);
      }
    }
    return host;
  }

  function renderDetail(data) {
    var trainees = data.trainees || [];
    var liveCount = trainees.filter(function (t) {
      return Number(t.active_session_count || 0) > 0 || t.latest_session_status === 'active';
    }).length;
    var rows = trainees.map(function (t) {
      var isLive = Number(t.active_session_count || 0) > 0 || t.latest_session_status === 'active';
      var risk = riskLabel(t);
      return '<tr class="manager-trainee-row" data-name="' + esc((t.name || '').toLowerCase()) + '" data-email="' + esc((t.email || '').toLowerCase()) + '" data-risk="' + esc(risk.toLowerCase()) + '" data-trainee-id="' + Number(t.id) + '" data-trainee-name="' + esc(t.name || t.email) + '">' +
        '<td><input type="checkbox" class="manager-trainee-check" data-trainee-id="' + Number(t.id) + '" data-trainee-name="' + esc(t.name || t.email) + '"></td>' +
        '<td><div class="tbl-name">' + esc(t.name) + '</div><div class="tbl-email">' + esc(t.email) + '</div></td>' +
        '<td>' + esc(t.batch_name || '-') + '</td>' +
        '<td><span class="badge ' + (isLive ? 'badge-green' : 'badge-gray') + '">' + (isLive ? 'Live' : 'Offline') + '</span></td>' +
        '<td style="font-family:var(--mono)">' + esc(t.session_count || 0) + '</td>' +
        '<td><span class="badge badge-green">' + pct(t.csat, t.dsat) + '</span></td>' +
        '<td><span class="badge badge-red">' + pct(t.dsat, t.csat) + '</span></td>' +
        '<td style="font-family:var(--mono);font-weight:700">' + score(t.avg_qa) + '</td>' +
        '<td><span class="badge ' + (risk === 'Healthy' ? 'badge-green' : 'badge-yellow') + '">' + esc(risk) + '</span></td>' +
        '<td style="white-space:nowrap"><span style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-ghost btn-sm manager-fix-message" data-trainee-id="' + Number(t.id) + '" data-trainee-name="' + esc(t.name || t.email) + '" data-trainee-email="' + esc(t.email || '') + '" title="Send message">&#128172; Msg</button>' +
          '<button type="button" class="btn btn-ghost btn-sm manager-fix-live" data-trainee-id="' + Number(t.id) + '" data-trainee-name="' + esc(t.name || t.email) + '">Live</button>' +
          '<button type="button" class="btn btn-sm manager-fix-reset" data-trainee-id="' + Number(t.id) + '" data-trainee-name="' + esc(t.name || t.email) + '" title="Clear and regenerate this trainee tickets">Reset tickets</button>' +
          '<button type="button" class="btn btn-remove btn-sm manager-fix-delete-tickets" data-trainee-id="' + Number(t.id) + '" data-trainee-name="' + esc(t.name || t.email) + '" title="Delete this trainee ticket history">Delete tickets</button>' +
        '</span></td>' +
      '</tr>';
    }).join('');

    detailsContainer().innerHTML =
      '<div class="card-head">' +
        '<div><div class="card-title">' + esc(data.trainer.display_name || data.trainer.email) + '</div><div class="tbl-email">' + esc(data.trainer.email) + '</div></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">' +
          '<button type="button" class="btn btn-ghost btn-sm manager-fix-announce">&#128226; Announce</button>' +
          '<button type="button" class="btn btn-ghost btn-sm manager-detail-refresh">Refresh</button>' +
          '<button type="button" class="btn btn-ghost btn-sm manager-fix-close">Close</button>' +
        '</div>' +
      '</div>' +
      '<div class="stats-row manager-detail-stats">' +
        '<div class="stat-card"><div class="stat-num">' + trainees.length + '</div><div class="stat-lbl">Trainees</div></div>' +
        '<div class="stat-card"><div class="stat-num green">' + liveCount + '</div><div class="stat-lbl">Live Now</div></div>' +
        '<div class="stat-card"><div class="stat-num">' + score(data.stats && data.stats.avg_qa) + '</div><div class="stat-lbl">Avg QA</div></div>' +
        '<div class="stat-card"><div class="stat-num red">' + trainees.filter(function (t) { return riskLabel(t) !== 'Healthy'; }).length + '</div><div class="stat-lbl">Needs Attention</div></div>' +
      '</div>' +
      '<div class="manager-bulk-tools" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0">' +
        '<input type="search" class="manager-trainee-search" placeholder="Search trainee, email, or risk..." style="min-width:260px;flex:1;border:1px solid #e5e7eb;border-radius:6px;padding:8px 10px;font-size:12px">' +
        '<button type="button" class="btn btn-ghost btn-sm manager-export-visible">Export visible CSV</button>' +
        '<button type="button" class="btn btn-sm manager-bulk-reset">Bulk reset tickets</button>' +
        '<button type="button" class="btn btn-remove btn-sm manager-bulk-delete">Bulk delete tickets</button>' +
      '</div>' +
      '<div style="overflow-x:auto"><table class="tbl"><thead><tr><th style="width:34px"><input type="checkbox" class="manager-select-all"></th><th>Trainee</th><th>Batch</th><th>Status</th><th>Sessions</th><th>CSAT</th><th>DSAT</th><th>Avg QA</th><th>Risk</th><th>Action</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="10"><div class="empty"><div class="empty-title">No trainees found</div></div></td></tr>') +
      '</tbody></table></div>';
    detailsContainer().style.display = 'block';
    detailsContainer().scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  window.openManagerTrainer = function (identity) {
    var payload = typeof identity === 'object' ? identity : { trainer_id: Number(identity) };
    if (!payload.trainer_id && !payload.trainer_email) return;
    window.__managerTrainerIdentity = payload;
    var host = detailsContainer();
    host.style.display = 'block';
    host.innerHTML = '<div class="empty"><div class="empty-title">Loading trainer trainees...</div></div>';
    api('manager_trainer_detail', payload).then(renderDetail).catch(function (error) {
      host.innerHTML = '<div class="empty"><div class="empty-title">' + esc(error.message || 'Could not load trainer') + '</div></div>';
    });
  };

  function visibleManagerRows() {
    return Array.prototype.slice.call(document.querySelectorAll('#managerTrainerDetailFix .manager-trainee-row')).filter(function (row) {
      return row.style.display !== 'none';
    });
  }
  function selectedManagerTrainees() {
    return Array.prototype.slice.call(document.querySelectorAll('#managerTrainerDetailFix .manager-trainee-check:checked')).map(function (box) {
      return { id: Number(box.getAttribute('data-trainee-id')), name: box.getAttribute('data-trainee-name') || 'this trainee' };
    }).filter(function (item) { return item.id; });
  }
  function runBulkTicketAction(action, label) {
    var selected = selectedManagerTrainees();
    if (!selected.length) { alert('Select at least one trainee first.'); return; }
    if (!confirm(label + ' for ' + selected.length + ' selected trainee(s)?')) return;
    var chain = Promise.resolve();
    selected.forEach(function (item) {
      chain = chain.then(function () { return api(action, { trainee_id: item.id }); });
    });
    chain.then(function () {
      loadManagerInsights();
      if (window.__managerTrainerIdentity) window.openManagerTrainer(window.__managerTrainerIdentity);
    }).catch(function (error) { alert(error.message || ('Could not ' + label.toLowerCase())); });
  }
  function exportVisibleManagerCsv() {
    var rows = visibleManagerRows();
    if (!rows.length) { alert('No visible trainees to export.'); return; }
    var out = [['Name','Email','Batch','Status','Sessions','CSAT','DSAT','Avg QA','Risk']];
    rows.forEach(function (row) {
      var cells = row.querySelectorAll('td');
      out.push([
        cells[1] ? (cells[1].querySelector('.tbl-name')?.textContent.trim() || '') : '',
        cells[1] ? (cells[1].querySelector('.tbl-email')?.textContent.trim() || '') : '',
        cells[2] ? cells[2].textContent.trim() : '',
        cells[3] ? cells[3].textContent.trim() : '',
        cells[4] ? cells[4].textContent.trim() : '',
        cells[5] ? cells[5].textContent.trim() : '',
        cells[6] ? cells[6].textContent.trim() : '',
        cells[7] ? cells[7].textContent.trim() : '',
        cells[8] ? cells[8].textContent.trim() : ''
      ]);
    });
    var csv = out.map(function (row) { return row.map(function (cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'manager-trainees.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  document.addEventListener('click', function (event) {
    var liveButton = event.target.closest && event.target.closest('.manager-fix-live');
    if (liveButton) {
      event.preventDefault();
      event.stopPropagation();
      if (window.openLive) {
        window.openLive(Number(liveButton.getAttribute('data-trainee-id')), liveButton.getAttribute('data-trainee-name') || 'Trainee');
      }
      return;
    }

    var resetButton = event.target.closest && event.target.closest('.manager-fix-reset');
    if (resetButton) {
      event.preventDefault();
      event.stopPropagation();
      var resetId = Number(resetButton.getAttribute('data-trainee-id'));
      var resetName = resetButton.getAttribute('data-trainee-name') || 'this trainee';
      if (!resetId || !confirm('Reset tickets for ' + resetName + '? This clears open and closed training tickets for their latest session.')) return;
      resetButton.disabled = true;
      resetButton.textContent = 'Resetting...';
      api('reset_trainee_tickets', { trainee_id: resetId }).then(function () {
        loadManagerInsights();
        if (window.__managerTrainerIdentity) window.openManagerTrainer(window.__managerTrainerIdentity);
      }).catch(function (error) {
        alert(error.message || 'Could not reset tickets');
        resetButton.disabled = false;
        resetButton.textContent = 'Reset tickets';
      });
      return;
    }

    var deleteButton = event.target.closest && event.target.closest('.manager-fix-delete-tickets');
    if (deleteButton) {
      event.preventDefault();
      event.stopPropagation();
      var deleteId = Number(deleteButton.getAttribute('data-trainee-id'));
      var deleteName = deleteButton.getAttribute('data-trainee-name') || 'this trainee';
      if (!deleteId || !confirm('Delete ticket history for ' + deleteName + '? This removes open and closed tickets from the latest session.')) return;
      deleteButton.disabled = true;
      deleteButton.textContent = 'Deleting...';
      api('delete_trainee_tickets', { trainee_id: deleteId }).then(function () {
        loadManagerInsights();
        if (window.__managerTrainerIdentity) window.openManagerTrainer(window.__managerTrainerIdentity);
      }).catch(function (error) {
        alert(error.message || 'Could not delete tickets');
        deleteButton.disabled = false;
        deleteButton.textContent = 'Delete tickets';
      });
      return;
    }

    var closeButton = event.target.closest && event.target.closest('.manager-fix-close');
    if (closeButton) {
      event.preventDefault();
      var detail = document.getElementById('managerTrainerDetailFix');
      if (detail) detail.style.display = 'none';
      return;
    }

    var refreshInsights = event.target.closest && event.target.closest('.manager-qa-refresh');
    if (refreshInsights) {
      event.preventDefault();
      loadManagerInsights();
      return;
    }

    var refreshDetail = event.target.closest && event.target.closest('.manager-detail-refresh');
    if (refreshDetail) {
      event.preventDefault();
      if (window.__managerTrainerIdentity) window.openManagerTrainer(window.__managerTrainerIdentity);
      return;
    }

    var selectAll = event.target.closest && event.target.closest('.manager-select-all');
    if (selectAll) {
      visibleManagerRows().forEach(function (row) {
        var box = row.querySelector('.manager-trainee-check');
        if (box) box.checked = selectAll.checked;
      });
      return;
    }

    var bulkReset = event.target.closest && event.target.closest('.manager-bulk-reset');
    if (bulkReset) {
      event.preventDefault();
      runBulkTicketAction('reset_trainee_tickets', 'Reset tickets');
      return;
    }

    var bulkDelete = event.target.closest && event.target.closest('.manager-bulk-delete');
    if (bulkDelete) {
      event.preventDefault();
      runBulkTicketAction('delete_trainee_tickets', 'Delete ticket history');
      return;
    }

    var exportVisible = event.target.closest && event.target.closest('.manager-export-visible');
    if (exportVisible) {
      event.preventDefault();
      exportVisibleManagerCsv();
      return;
    }

    var msgButton = event.target.closest && event.target.closest('.manager-fix-message');
    if (msgButton) {
      event.preventDefault();
      event.stopPropagation();
      mgr_openComposeMessage(
        Number(msgButton.getAttribute('data-trainee-id')),
        msgButton.getAttribute('data-trainee-name') || '',
        msgButton.getAttribute('data-trainee-email') || ''
      );
      return;
    }

    var announceButton = event.target.closest && event.target.closest('.manager-fix-announce');
    if (announceButton) {
      event.preventDefault();
      event.stopPropagation();
      mgr_openAnnounce();
      return;
    }

    var legacyRow = event.target.closest && event.target.closest('.manager-trainer-row');
    if (legacyRow) {
      var identity = rowIdentity(legacyRow);
      if (!identity) return;
      event.preventDefault();
      window.openManagerTrainer(identity);
      return;
    }

    var reactRow = event.target.closest && event.target.closest('.mgr-click-row');
    if (!reactRow) return;
    var fallbackIdentity = rowIdentity(reactRow);
    if (!fallbackIdentity) return;
    window.setTimeout(function () {
      if (!document.body.contains(reactRow)) return;
      if (document.querySelector('.mgr-detail-title')) return;
      window.openManagerTrainer(fallbackIdentity);
    }, 350);
  });

  document.addEventListener('input', function (event) {
    var input = event.target && event.target.closest ? event.target.closest('.manager-trainee-search') : null;
    if (!input) return;
    var q = input.value.trim().toLowerCase();
    Array.prototype.forEach.call(document.querySelectorAll('#managerTrainerDetailFix .manager-trainee-row'), function (row) {
      var haystack = [
        row.getAttribute('data-name') || '',
        row.getAttribute('data-email') || '',
        row.getAttribute('data-risk') || '',
        row.textContent.toLowerCase()
      ].join(' ');
      row.style.display = !q || haystack.indexOf(q) > -1 ? '' : 'none';
    });
  }, true);

  // ─── React DOM injection (💬 Msg + 📢 Announce buttons) ─────────────────────

  function _injectMsgBtn(actionCell) {
    if (actionCell.querySelector('.mgr-inject-msg')) return;
    var row = actionCell.closest('tr');
    if (!row) return;
    var nameEl = row.querySelector('.tbl-name');
    var emailEl = row.querySelector('.tbl-email');
    var name = nameEl ? nameEl.textContent.trim() : '';
    var email = emailEl ? emailEl.textContent.trim() : '';
    if (!email) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-ghost btn-sm mgr-inject-msg';
    btn.innerHTML = '&#128172; Msg';
    btn.title = 'Send message to ' + (name || email);
    btn.style.cssText = 'font-size:12px;padding:0 8px;height:28px';
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      mgr_openComposeMessage(0, name, email);
    });
    actionCell.insertBefore(btn, actionCell.firstChild);
  }

  function _injectAnnounceBtn() {
    var actions = document.querySelector('.mgr-detail-actions');
    if (!actions || actions.querySelector('.mgr-inject-announce')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-ghost btn-sm mgr-inject-announce';
    btn.innerHTML = '&#128226; Announce';
    btn.style.cssText = 'font-size:12px';
    btn.addEventListener('click', function () { mgr_openAnnounce(); });
    actions.insertBefore(btn, actions.firstChild);
  }

  function _scanAndInject() {
    _injectAnnounceBtn();
    Array.prototype.forEach.call(document.querySelectorAll('.mgr-action-cell'), _injectMsgBtn);
  }

  function _startReactInjectionObserver() {
    _scanAndInject();
    var obs = new MutationObserver(function () { _scanAndInject(); });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  // ─── Messaging UI ───────────────────────────────────────────────────────────

  function _createFab() {
    if (document.getElementById('mgrInboxFab')) return;
    var fab = document.createElement('button');
    fab.id = 'mgrInboxFab';
    fab.type = 'button';
    fab.title = 'Sent messages';
    fab.innerHTML = '&#128172;';
    fab.style.cssText = 'position:fixed;bottom:24px;right:24px;width:52px;height:52px;border-radius:50%;background:#179958;color:#fff;border:0;font-size:22px;box-shadow:0 4px 16px rgba(0,0,0,.22);cursor:pointer;z-index:9999;display:flex;align-items:center;justify-content:center;line-height:1';
    fab.addEventListener('click', function () { mgr_toggleManagerInbox(); });
    document.body.appendChild(fab);
  }

  function initMessagingUI() {
    if (window.__DASHBOARD_BOOTSTRAP__ && window.__DASHBOARD_BOOTSTRAP__.isManager) {
      _createFab();
      return;
    }
    var poll = setInterval(function () {
      if (window.__DASHBOARD_BOOTSTRAP__) {
        clearInterval(poll);
        if (window.__DASHBOARD_BOOTSTRAP__.isManager) _createFab();
      }
    }, 300);
  }

  function _ensureComposeModal() {
    var m = document.getElementById('mgrComposeModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'mgrComposeModal';
    m.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:10001;align-items:center;justify-content:center';
    m.innerHTML =
      '<div style="background:#fff;border-radius:12px;padding:28px;width:min(100%,480px);margin:16px;box-shadow:0 8px 32px rgba(0,0,0,.18)">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">' +
          '<b id="mgrComposeTitle" style="font-size:15px;color:#1d2329">Send Message</b>' +
          '<button type="button" id="mgrComposeClose" style="background:0;border:0;font-size:22px;cursor:pointer;color:#546170;line-height:1">&times;</button>' +
        '</div>' +
        '<div id="mgrComposeMeta" style="margin-bottom:12px;font-size:12px;color:#546170;padding:8px 10px;background:#f2f5f7;border-radius:6px"></div>' +
        '<textarea id="mgrComposeBody" rows="5" placeholder="Type your message..." style="width:100%;border:1px solid #d8e0eb;border-radius:8px;padding:10px;font-size:13px;resize:vertical;box-sizing:border-box;font-family:inherit"></textarea>' +
        '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">' +
          '<button type="button" id="mgrComposeCancel" class="btn btn-ghost btn-sm">Cancel</button>' +
          '<button type="button" id="mgrComposeSend" class="btn btn-sm" style="background:#179958;color:#fff;border:0">Send</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);
    document.getElementById('mgrComposeClose').addEventListener('click', function () { m.style.display = 'none'; });
    document.getElementById('mgrComposeCancel').addEventListener('click', function () { m.style.display = 'none'; });
    m.addEventListener('click', function (e) { if (e.target === m) m.style.display = 'none'; });
    document.getElementById('mgrComposeSend').addEventListener('click', function () {
      var body = (document.getElementById('mgrComposeBody').value || '').trim();
      if (!body) { alert('Please enter a message.'); return; }
      var btn = document.getElementById('mgrComposeSend');
      btn.disabled = true;
      btn.textContent = 'Sending...';
      var isAnnounce = m.getAttribute('data-compose-type') === 'announce';
      var payload = { body: body };
      if (!isAnnounce) {
        payload.to_email = m.getAttribute('data-compose-email') || '';
        payload.to_name  = m.getAttribute('data-compose-name') || '';
      }
      api(isAnnounce ? 'send_announcement' : 'send_message', payload).then(function () {
        m.style.display = 'none';
        document.getElementById('mgrComposeBody').value = '';
        btn.disabled = false;
        btn.textContent = 'Send';
      }).catch(function (err) {
        alert(err.message || 'Could not send');
        btn.disabled = false;
        btn.textContent = 'Send';
      });
    });
    return m;
  }

  function mgr_openComposeMessage(id, name, email) {
    var m = _ensureComposeModal();
    m.setAttribute('data-compose-type', 'message');
    m.setAttribute('data-compose-email', email || '');
    m.setAttribute('data-compose-name', name || '');
    document.getElementById('mgrComposeTitle').textContent = 'Message to ' + (name || email || 'Trainee');
    document.getElementById('mgrComposeMeta').textContent = 'To: ' + (name ? name + ' ‹' + email + '›' : email);
    document.getElementById('mgrComposeBody').value = '';
    m.style.display = 'flex';
    document.getElementById('mgrComposeBody').focus();
  }

  function mgr_openAnnounce() {
    var m = _ensureComposeModal();
    m.setAttribute('data-compose-type', 'announce');
    document.getElementById('mgrComposeTitle').textContent = '📢 Announcement';
    document.getElementById('mgrComposeMeta').textContent = 'Will be shown to all trainees currently online (non-disruptive banner).';
    document.getElementById('mgrComposeBody').value = '';
    m.style.display = 'flex';
    document.getElementById('mgrComposeBody').focus();
  }

  function _createInboxPanel() {
    var p = document.getElementById('mgrInboxPanel');
    if (p) return p;
    p = document.createElement('div');
    p.id = 'mgrInboxPanel';
    p.style.cssText = 'display:none;position:fixed;bottom:84px;right:24px;width:340px;max-height:480px;background:#fff;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.2);z-index:10000;flex-direction:column;overflow:hidden';
    p.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #e9eff5;background:#f2f5f7;flex-shrink:0">' +
        '<b style="font-size:14px">&#128172; Sent Messages</b>' +
        '<button type="button" id="mgrInboxClose" style="background:0;border:0;font-size:20px;cursor:pointer;color:#546170;line-height:1">&times;</button>' +
      '</div>' +
      '<div id="mgrInboxList" style="overflow-y:auto;flex:1;padding:12px"></div>';
    document.body.appendChild(p);
    document.getElementById('mgrInboxClose').addEventListener('click', function () { p.style.display = 'none'; });
    return p;
  }

  function mgr_loadInbox() {
    var list = document.getElementById('mgrInboxList');
    if (!list) return;
    list.innerHTML = '<div style="text-align:center;color:#7f8b99;padding:20px 0">Loading...</div>';
    api('get_inbox_manager', {}).then(function (data) {
      var msgs = data.messages || [];
      if (!msgs.length) {
        list.innerHTML = '<div style="text-align:center;color:#7f8b99;padding:20px 0">No messages sent yet</div>';
        return;
      }
      list.innerHTML = msgs.map(function (msg) {
        var replies = (msg.replies || []).map(function (r) {
          return '<div style="background:#f2f5f7;border-radius:6px;padding:8px 10px;margin-top:6px;font-size:12px">' +
            '<div style="font-weight:600;color:#546170;margin-bottom:2px">' + esc(r.from_name || r.from_email) + ' replied:</div>' +
            '<div style="color:#1d2329">' + esc(r.body) + '</div>' +
          '</div>';
        }).join('');
        return '<div style="border:1px solid #e9eff5;border-radius:8px;padding:12px;margin-bottom:8px">' +
          '<div style="display:flex;justify-content:space-between;margin-bottom:6px">' +
            '<span style="font-size:11px;color:#7f8b99">' + esc(msg.is_announcement ? '📢 Announcement (all online)' : 'To: ' + (msg.to_name || msg.to_email || 'unknown')) + '</span>' +
            '<span style="font-size:11px;color:#b8c3d1">' + esc(msg.created_at || '') + '</span>' +
          '</div>' +
          '<div style="font-size:13px;color:#1d2329">' + esc(msg.body) + '</div>' +
          replies +
        '</div>';
      }).join('');
    }).catch(function () {
      list.innerHTML = '<div style="text-align:center;color:#e81e40;padding:20px 0">Could not load messages</div>';
    });
  }

  function mgr_toggleManagerInbox() {
    var panel = _createInboxPanel();
    if (panel.style.display === 'none' || !panel.style.display) {
      panel.style.display = 'flex';
      mgr_loadInbox();
    } else {
      panel.style.display = 'none';
    }
  }

  // ─── Boot ────────────────────────────────────────────────────────────────────

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { loadManagerInsights(); initMessagingUI(); _startReactInjectionObserver(); });
  } else {
    loadManagerInsights();
    initMessagingUI();
    _startReactInjectionObserver();
  }
})();
