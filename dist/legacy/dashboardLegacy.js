/* Extracted from legacy dashboard.php. React renders the shell; this preserves dashboard behavior. */

function esc(s){var d=document.createElement('div');d.textContent=String(s||'');return d.innerHTML;}
function toast(msg,type,dur){
  var t=document.getElementById('toast');
  t.textContent=msg; t.className='toast show'+(type?' '+type:'');
  clearTimeout(t._t); t._t=setTimeout(()=>t.className='toast',dur||3000);
}
function api(action,payload){
  var base = window.__TABBY_DASHBOARD_API__ || '/api/';
  var url = base + '?api=' + encodeURIComponent(action);
  var opts = payload !== undefined
    ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}
    : {};
  return fetch(url, opts).then(function(r){
    return r.text().then(function(text){
      var d;
      try { d = text ? JSON.parse(text) : {}; }
      catch(e) { return {ok:false,error:'Server returned an invalid response.'}; }
      if(!r.ok && d.ok !== false) d.ok = false;
      if(!d.error && !r.ok) d.error = 'Request failed with status '+r.status;
      return d;
    });
  }).catch(function(e) { return { ok: false, error: e.message || 'Network error' }; });
}
function pct(a,b){var t=(+a||0)+(+b||0);return t>0?Math.round((+a||0)/t*100)+'%':'—';}
function scoreColor(s){return s>=85?'#16a34a':s>=70?'#d97706':s>=50?'#2563eb':'#dc2626';}

if (window.__DASHBOARD_BOOTSTRAP__ && window.__DASHBOARD_BOOTSTRAP__.isTrainer) {
var _TOPICS = (window.__DASHBOARD_BOOTSTRAP__ && window.__DASHBOARD_BOOTSTRAP__.topics) || [];
var _MOODS = (window.__DASHBOARD_BOOTSTRAP__ && window.__DASHBOARD_BOOTSTRAP__.moods) || [];

function updateTopicBtn(pickerId, btnId){
  var chks=Array.from(document.querySelectorAll('#'+pickerId+' input:checked')).map(function(c){return c.value;});
  var btn=document.getElementById(btnId);
  if(!btn) return;
  if(chks.length===0) btn.textContent='— Any topic —';
  else if(chks.length===1) btn.textContent=chks[0].length>28?chks[0].slice(0,28)+'…':chks[0];
  else btn.textContent=chks.length+' topics selected';
}

function changeTraineeTopic(tid, pickerId){
  var vals=Array.from(document.querySelectorAll('#'+pickerId+' input:checked')).map(function(c){return c.value;});
  var valJson = vals.length>0 ? JSON.stringify(vals) : '';
  api('update_trainee_setting',{trainee_id:tid,field:'topic',value:valJson}).then(function(d){
    if(d.ok) toast('Topic updated','success');
    else toast('Error: '+esc(d.error),'error');
  });
}

function toggleTopicPicker(pickerId, btn){
  var p=document.getElementById(pickerId);
  if(!p) return;
  var isOpen = p.style.display !== 'none';
  document.querySelectorAll('[id^="s-tp-picker-"],[id^="t-tp-picker-"],[id="cb-topic-picker"]').forEach(function(el){el.style.display='none';});
  p.style.display = isOpen ? 'none' : 'block';
  if(!isOpen){
    setTimeout(function(){
      function outside(e){ if(!p.contains(e.target)&&e.target!==btn){p.style.display='none';document.removeEventListener('click',outside);} }
      document.addEventListener('click',outside);
    },10);
  }
}

// ── Batch Creation ────────────────────────────────────────────────────────────
// React's #createBatchCard is hidden via CSS (dashboard.php).
// We build our own overlay. TWO triggers:
//   1. window.toggleCreateBatch (called by React's button onClick)
//   2. capture-phase document click listener (catches the click even if #1 fails)

var _cbOv, _cbName, _cbCount, _cbErr, _cbCancel, _cbSubmit;

try {
  _cbOv = document.createElement('div');
  _cbOv.style.cssText = 'display:none;position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.55);z-index:9999';

  var _cbHTML = '';
  _cbHTML += '<div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:#fff;border-radius:14px;padding:28px;width:440px;max-width:94vw;box-shadow:0 8px 40px rgba(0,0,0,.3);box-sizing:border-box">';
  _cbHTML += '<h3 style="margin:0 0 18px;font-size:17px;font-weight:700;color:#111827">New Batch</h3>';
  _cbHTML += '<div style="margin-bottom:14px"><label style="display:block;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px">Batch Name</label>';
  _cbHTML += '<input id="tabby-cb-name" type="text" placeholder="e.g. Batch 22" style="width:100%;box-sizing:border-box;border:1.5px solid #d1d5db;border-radius:8px;padding:9px 12px;font-size:14px"></div>';
  _cbHTML += '<div style="margin-bottom:14px"><label style="display:block;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px">Number of Trainees</label>';
  _cbHTML += '<select id="tabby-cb-count" style="width:100%;box-sizing:border-box;border:1.5px solid #d1d5db;border-radius:8px;padding:9px 12px;font-size:14px;background:#fff">';
  [1,2,3,4,5,6,7,8,9,10,12,15,20,25,30].forEach(function(n){ _cbHTML += '<option value="'+n+'"'+(n===10?' selected':'')+'>'+n+' trainee'+(n===1?'':'s')+'</option>'; });
  _cbHTML += '</select></div>';
  _cbHTML += '<div id="tabby-cb-err" style="min-height:16px;margin-bottom:10px;font-size:12px;color:#dc2626"></div>';
  _cbHTML += '<div style="display:flex;gap:10px;justify-content:flex-end">';
  _cbHTML += '<button id="tabby-cb-cancel" type="button" style="padding:9px 20px;border:1.5px solid #d1d5db;border-radius:8px;background:#fff;cursor:pointer;font-size:14px">Cancel</button>';
  _cbHTML += '<button id="tabby-cb-submit" type="button" style="padding:9px 24px;border:none;border-radius:8px;background:#4f46e5;color:#fff;cursor:pointer;font-size:14px;font-weight:600">Create Batch</button>';
  _cbHTML += '</div></div>';

  _cbOv.innerHTML = _cbHTML;
  document.body.appendChild(_cbOv);

  _cbName   = document.getElementById('tabby-cb-name');
  _cbCount  = document.getElementById('tabby-cb-count');
  _cbErr    = document.getElementById('tabby-cb-err');
  _cbCancel = document.getElementById('tabby-cb-cancel');
  _cbSubmit = document.getElementById('tabby-cb-submit');

  _cbCancel.addEventListener('click', function(){ _cbOv.style.display = 'none'; });
  _cbOv.addEventListener('click', function(e){ if(e.target === _cbOv) _cbOv.style.display = 'none'; });
  _cbSubmit.addEventListener('click', function() {
    var name = (_cbName.value || '').trim();
    _cbErr.textContent = '';
    if (!name) { _cbErr.textContent = 'Please enter a batch name.'; return; }
    var count = parseInt(_cbCount.value, 10) || 10;
    _cbSubmit.disabled = true; _cbSubmit.textContent = 'Creating...';
    api('create_batch', {name: name, trainee_count: count}).then(function(d) {
      _cbSubmit.disabled = false; _cbSubmit.textContent = 'Create Batch';
      if (d.ok) {
        _cbOv.style.display = 'none';
        showGeneratedUsernames(d.usernames || [], d.batch_id, name);
        loadTrainerData();
      } else {
        _cbErr.textContent = d.error || 'Failed to create batch';
      }
    });
  });
} catch(e) { /* overlay build failed — capture listener below still works */ }

function _cbToggle() {
  if (!_cbOv) return;
  if (_cbOv.style.display === 'none' || _cbOv.style.display === '') {
    if (_cbName) { _cbName.value = ''; }
    if (_cbErr)  { _cbErr.textContent = ''; }
    if (_cbCount){ _cbCount.value = '10'; }
    _cbOv.style.display = 'block';
    if (_cbName) { setTimeout(function(){ _cbName.focus(); }, 30); }
  } else {
    _cbOv.style.display = 'none';
  }
}

// Trigger 1: React calls this on "+ New Batch" click
window.toggleCreateBatch = _cbToggle;
window.createBatch = _cbToggle;

// Trigger 2: capture-phase listener — fires BEFORE React, catches the click directly
document.addEventListener('click', function(e) {
  var el = e.target;
  for (var i = 0; i < 5 && el && el !== document.body; i++, el = el.parentElement) {
    if (el.tagName === 'BUTTON' && (el.textContent || '').indexOf('New Batch') !== -1) {
      e.stopImmediatePropagation();
      _cbToggle();
      return;
    }
  }
}, true);

// ── Hide React's native batch-card action buttons that we've replaced ─────────
// React renders "Add Trainee", "Upload Sheet / Upload Names", and
// "Send Welcome Emails" buttons on each batch card. We manage those flows
// ourselves, so we suppress them from the UI.
(function hideReactBatchButtons(){
  var HIDE_TEXTS = ['Add Trainee','Upload Sheet','Upload Names','Send Welcome Emails','Send Welcome Email','Email'];
  function hideBtns(){
    document.querySelectorAll('button').forEach(function(btn){
      var txt = (btn.textContent || btn.innerText || '').trim();
      if(HIDE_TEXTS.some(function(t){ return txt === t || txt.indexOf(t) !== -1; })){
        btn.style.cssText = 'display:none!important';
        // If the button is the only child in its wrapper, hide the wrapper too
        var p = btn.parentElement;
        if(p && p.children.length === 1) p.style.cssText += ';display:none!important';
      }
    });
  }
  hideBtns();
  new MutationObserver(hideBtns).observe(document.body, {childList:true, subtree:true});
}());

function showGeneratedUsernames(usernames,batchId,batchName){
  var modal=document.createElement('div');
  modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:10002;display:flex;align-items:center;justify-content:center';
  var rows=usernames.map(function(u){
    return '<div style="font-family:monospace;font-size:13px;padding:5px 10px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;color:#166534">'+esc(u)+'</div>';
  }).join('');
  modal.innerHTML=
    '<div style="background:#fff;border-radius:14px;padding:28px;width:min(100%,480px);margin:16px;box-shadow:0 8px 40px rgba(0,0,0,.22);max-height:90vh;display:flex;flex-direction:column">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">' +
        '<div>' +
          '<b style="font-size:15px;color:#166534">✅ Batch Created!</b>' +
          '<div style="font-size:12px;color:#546170;margin-top:3px">'+esc(batchName)+' — '+usernames.length+' trainee'+(usernames.length!==1?'s':'')+' generated</div>' +
        '</div>' +
      '</div>' +
      '<p style="font-size:12px;color:#546170;margin:0 0 12px 0;line-height:1.5">Share these usernames with your trainees. Each trainee will choose their own password on first login.</p>' +
      '<div style="flex:1;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px;max-height:280px;padding:4px">'+rows+'</div>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:18px;flex-shrink:0">' +
        '<button type="button" class="btn btn-ghost tabby-close-ugm">Close</button>' +
        '<button type="button" class="btn btn-primary tabby-copy-ugm">📋 Copy All</button>' +
      '</div>' +
    '</div>';
  // Close button
  modal.querySelector('.tabby-close-ugm').addEventListener('click',function(){ modal.remove(); });
  modal.addEventListener('click',function(e){ if(e.target===modal) modal.remove(); });
  // Copy button
  modal.querySelector('.tabby-copy-ugm').addEventListener('click',function(){
    var text=usernames.join('\n');
    if(navigator.clipboard){
      navigator.clipboard.writeText(text).then(function(){ toast('Usernames copied to clipboard!','success'); });
    } else {
      var ta=document.createElement('textarea');
      ta.value=text; ta.style.cssText='position:fixed;left:-9999px'; document.body.appendChild(ta);
      ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      toast('Usernames copied!','success');
    }
  });
  document.body.appendChild(modal);
}

function loadTrainerData(){
  api('trainer_data').then(function(d){
    if(!d.ok){ toast(d.error||'Could not load trainer data','error'); return; }
    renderStats(d.batches); renderBatches(d.batches);
  });
}

function renderStats(batches){
  var totalT=0,totalC=0,totalD=0,totalQA=0,qaCount=0;
  batches.forEach(function(b){
    totalT+=+b.trainee_count||0; totalC+=+b.total_csat||0; totalD+=+b.total_dsat||0;
    if(b.avg_qa){totalQA+=+b.avg_qa;qaCount++;}
  });
  document.getElementById('st-trainees').textContent=totalT||'0';
  document.getElementById('st-csat').textContent=pct(totalC,totalD);
  document.getElementById('st-dsat').textContent=pct(totalD,totalC);
  document.getElementById('st-qa').textContent=qaCount?Math.round(totalQA/qaCount)+'%':'—';
}

function renderBatches(batches){
  var cont=document.getElementById('batchContainer');
  if(!batches.length){
    cont.innerHTML='<div class="card"><div class="empty"><div class="empty-icon">📋</div><div class="empty-title">No batches yet</div><div class="empty-sub">Click "+ New Batch" to get started</div></div></div>';
    return;
  }
  cont.innerHTML=batches.map(function(b){return renderBatchCard(b);}).join('');
}

function renderBatchCard(b){
    // Decode topics for this batch (may be JSON array or legacy plain string)
    var bTopics = [];
    try {
      if(b.topic) {
        var parsed = JSON.parse(b.topic);
        bTopics = Array.isArray(parsed) ? parsed : [parsed];
      }
    } catch(e){ if(b.topic) bTopics=[b.topic]; }

    // Build topic badge display
    var topicBadge = bTopics.length > 0
      ? bTopics.slice(0,2).map(function(t){return '<span class="badge badge-purple">'+esc(t.split(' ').slice(0,3).join(' '))+'</span>';}).join('')
        + (bTopics.length>2?'<span class="badge badge-gray">+'+( bTopics.length-2)+' more</span>':'')
      : '';
    var moodBadge=b.customer_mood?'<span class="badge badge-yellow">'+esc(b.customer_mood)+'</span>':'';
    var tixBadge='<span class="badge badge-gray tix-badge">'+esc(b.max_tickets||2)+' tickets/agent</span>';
    var trainees=b.trainees||[];
    var csatTotal=trainees.reduce(function(s,t){return s+(+t.csat||0);},0);
    var dsatTotal=trainees.reduce(function(s,t){return s+(+t.dsat||0);},0);

    // Build settings panel topic multi-picker
    var bTopicChecks = _TOPICS.map(function(t){
      var chk = bTopics.indexOf(t)>-1 ? 'checked' : '';
      return '<label style="display:flex;align-items:flex-start;gap:7px;padding:4px 6px;cursor:pointer;border-radius:4px;font-size:12px;line-height:1.4" onmouseover="this.style.background=\'#f3f4f6\'" onmouseout="this.style.background=\'\'">'
        +'<input type="checkbox" class="s-tp-chk" value="'+esc(t)+'" '+chk+' style="margin-top:2px;flex-shrink:0" onchange="updateTopicBtn(\'s-tp-picker-'+b.id+'\',\'s-tp-btn-'+b.id+'\')">'
        +esc(t)+'</label>';
    }).join('');
    var bTopicBtnLabel = bTopics.length===0 ? '— Any topic —' : bTopics.length===1 ? bTopics[0].slice(0,28) : bTopics.length+' topics selected';

    var rows=trainees.map(function(t){
      var qaStr=t.avg_qa?'<span style="font-family:var(--mono);font-weight:700;color:'+scoreColor(+t.avg_qa)+'">'+Math.round(+t.avg_qa)+'%</span>':'—';
      var csatStr=pct(t.csat,t.dsat); var dsatStr=pct(t.dsat,t.csat);
      
      // Per-trainee language: EN / AR checkboxes, BOTH grays them out
      var tl = t.customer_lang || '';
      var bothChk = tl==='Both' ? 'checked' : '';
      var arChk   = (tl==='AR') ? 'checked' : '';
      var enChk   = (tl==='EN') ? 'checked' : '';
      var grayAR  = tl==='Both' ? 'opacity:.4;pointer-events:none' : '';
      var grayEN  = tl==='Both' ? 'opacity:.4;pointer-events:none' : '';
      var langSelect = '<div style="display:flex;align-items:center;gap:7px;white-space:nowrap">'
        + '<label id="lbl-ar-'+t.id+'" style="display:flex;align-items:center;gap:3px;font-size:11px;cursor:pointer;'+grayAR+'">'
        +   '<input type="checkbox" id="lchk-ar-'+t.id+'" '+arChk+' onchange="onLangChk('+t.id+')"> AR'
        + '</label>'
        + '<label id="lbl-en-'+t.id+'" style="display:flex;align-items:center;gap:3px;font-size:11px;cursor:pointer;'+grayEN+'">'
        +   '<input type="checkbox" id="lchk-en-'+t.id+'" '+enChk+' onchange="onLangChk('+t.id+')"> EN'
        + '</label>'
        + '<label style="display:flex;align-items:center;gap:3px;font-size:11px;cursor:pointer;font-weight:600">'
        +   '<input type="checkbox" id="lchk-both-'+t.id+'" '+bothChk+' onchange="onLangBoth('+t.id+')"> Both'
        + '</label>'
        + '</div>';


      // Channel dropdown
      var tc = t.channel || '';
      var chSelect = '<select class="t-ch-sel" style="width:80px" onchange="changeTraineeSetting('+t.id+',\'channel\',this.value)">'+
                     '<option value="">(Batch)</option><option value="chat" '+(tc==='chat'?'selected':'')+'>💬 Chat</option>'+
                     '<option value="email" '+(tc==='email'?'selected':'')+'>📧 Email</option></select>';

      // Per-trainee multi-topic picker
      var tTopics = [];
      try { var tp=JSON.parse(t.topic||'null'); tTopics=Array.isArray(tp)?tp:(tp?[tp]:[]); } catch(e){ if(t.topic) tTopics=[t.topic]; }
      var tTopicPickerId = 't-tp-picker-'+t.id;
      var tTopicBtnId    = 't-tp-btn-'+t.id;
      var tTopicBtnLabel = tTopics.length===0?'(Batch Default)':tTopics.length===1?tTopics[0].slice(0,22):tTopics.length+' topics';
      var tTopicChecks   = _TOPICS.map(function(x){
        var chk=tTopics.indexOf(x)>-1?'checked':'';
        return '<label style="display:flex;align-items:flex-start;gap:6px;padding:4px 6px;cursor:pointer;border-radius:4px;font-size:11px;line-height:1.4" onmouseover="this.style.background=\'#f3f4f6\'" onmouseout="this.style.background=\'\'">'
          +'<input type="checkbox" class="t-tp-chk" value="'+esc(x)+'" '+chk+' style="margin-top:2px;flex-shrink:0" onchange="updateTopicBtn(\''+tTopicPickerId+'\',\''+tTopicBtnId+'\');changeTraineeTopic('+t.id+',\''+tTopicPickerId+'\')">'
          +esc(x)+'</label>';
      }).join('');
      var tpSelect = '<div style="position:relative;display:inline-block">'
        +'<button type="button" id="'+tTopicBtnId+'" class="t-ch-sel" style="width:145px;text-align:left;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" onclick="toggleTopicPicker(\''+tTopicPickerId+'\',this)">'+esc(tTopicBtnLabel)+'</button>'
        +'<div id="'+tTopicPickerId+'" style="display:none;position:absolute;z-index:400;background:#fff;border:1px solid #e5e7eb;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.12);padding:6px;min-width:280px;max-height:220px;overflow-y:auto;top:100%;left:0;margin-top:2px">'+tTopicChecks+'</div>'
        +'</div>';

      // Per-trainee tickets override (null = use batch default)
      var ttix = t.max_tickets ? parseInt(t.max_tickets) : null;
      var ttixSelect = '<select class="t-ch-sel" style="width:90px" id="ttix-'+t.id+'" onchange="changeTraineeTix('+t.id+',this.value,'+b.id+')">'
        + '<option value=""'+(ttix===null?' selected':'')+'>(Batch)</option>'
        + [1,2,3,4].map(function(n){return '<option value="'+n+'"'+(ttix===n?' selected':'')+'>'+n+' ticket'+(n>1?'s':'')+'</option>';}).join('')
        + '</select>';

      // Mood dropdown
      var tm = t.customer_mood || '';
      var mdSelect = '<select class="t-ch-sel" style="width:105px" onchange="changeTraineeSetting('+t.id+',\'mood\',this.value)">'+
                     '<option value="">(Batch Default)</option>'+
                     _MOODS.map(function(x){return '<option value="'+esc(x)+'" '+(tm===x?'selected':'')+'>'+esc(x)+'</option>';}).join('')+'</select>';

      var resetBtn = t.reset_requested
        ? '<button class="btn btn-remove btn-sm" onclick="trainerResetPassword('+t.id+',\''+esc(t.name)+'\')" title="Reset trainee password" style="margin-left:4px">🔑 Reset PW</button>'
        : '';

      return '<tr>'+
        '<td>'+
          '<div class="tbl-name">'+esc(t.name)+'</div>'+
          '<div class="tbl-email" style="font-family:var(--mono)">@'+esc(t.username||'—')+'</div>'+
          (t.reset_requested ? '<div style="font-size:10px;color:#d97706;font-weight:600;margin-top:2px">⚠ Reset requested</div>' : '')+
        '</td>'+
        '<td>'+langSelect+'</td>'+
        '<td>'+chSelect+'</td><td>'+tpSelect+'</td><td>'+mdSelect+'</td>'+
        '<td>'+ttixSelect+'</td>'+
        '<td><span class="badge badge-green">'+csatStr+'</span></td>'+
        '<td><span class="badge badge-red">'+dsatStr+'</span></td>'+
        '<td>'+qaStr+'</td>'+
        '<td><span style="font-family:var(--mono);color:var(--g500)">'+(+t.session_count||0)+'</span></td>'+
        '<td>'+
          '<label class="toggle" title="Toggle access">'+
            '<input type="checkbox" '+(parseInt(t.access_enabled)?'checked':'')+' onchange="toggleAccess('+t.id+',this.checked)">'+
            '<span class="toggle-slider"></span>'+
          '</label>'+
        '</td>'+
        '<td style="white-space:nowrap">'+
          '<button class="btn btn-ghost btn-sm" onclick="openLive('+t.id+',\''+esc(t.name)+'\')" style="margin-right:4px">&#128065; Live</button>'+
          resetBtn+
        '</td>'+
      '</tr>';
    }).join('');

  var emptyRow=!trainees.length?'<tr><td colspan="11"><div class="empty"><div class="empty-icon">👤</div><div class="empty-title">No trainees in this batch.</div></div></td></tr>':'';

  return '<div class="card" id="batch-'+b.id+'">'+
    '<div class="batch-header">'+
      '<div>'+
        '<div class="batch-name">'+esc(b.name)+'</div>'+
        '<div class="batch-meta" style="margin-top:4px">'+topicBadge+moodBadge+tixBadge+
          '<span class="batch-stat">'+trainees.length+' trainees</span>'+
          '<span class="batch-stat">CSAT: '+pct(csatTotal,dsatTotal)+'</span>'+
        '</div>'+
      '</div>'+
      '<div class="batch-settings">'+
        '<button class="btn btn-ghost btn-sm" onclick="toggleSettings('+b.id+')">⚙ Settings</button>'+
      '</div>'+
    '</div>'+
    '<div class="settings-panel" id="settings-'+b.id+'">'+
      '<div style="font-size:12px;font-weight:600;color:var(--g700);margin-bottom:10px">Batch Settings</div>'+
      '<div class="settings-row">'+
        '<div class="settings-group"><label>Channel</label><select id="s-ch-'+b.id+'"><option value="chat"'+(b.channel==='chat'?' selected':'')+'>💬 Chat</option><option value="email"'+(b.channel==='email'?' selected':'')+'>📧 Email</option></select></div>'+
        '<div class="settings-group" style="min-width:200px"><label>Topics</label>'+
          '<div style="position:relative">'+
            '<button type="button" id="s-tp-btn-'+b.id+'" class="t-ch-sel" style="width:100%;text-align:left;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" onclick="toggleTopicPicker(\'s-tp-picker-'+b.id+'\',this)">'+bTopicBtnLabel+'</button>'+
            '<div id="s-tp-picker-'+b.id+'" style="display:none;position:absolute;z-index:400;background:#fff;border:1px solid #e5e7eb;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.12);padding:6px;min-width:290px;max-height:240px;overflow-y:auto;top:100%;left:0;margin-top:2px">'+bTopicChecks+'</div>'+
          '</div>'+
        '</div>'+
        '<div class="settings-group"><label>Customer Mood</label><select id="s-md-'+b.id+'"><option value="">— Any mood —</option>'+_MOODS.map(function(m){return '<option value="'+esc(m)+'"'+(b.customer_mood===m?' selected':'')+'>'+esc(m)+'</option>';}).join('')+'</select></div>'+
        '<div class="settings-group"><label>Tickets/Agent</label><select id="s-tx-'+b.id+'">'+[1,2,3,4].map(function(n){return '<option value="'+n+'"'+(+(b.max_tickets||2)===n?' selected':'')+'>'+n+'</option>';}).join('')+'</select></div>'+
        '<div class="settings-group" style="justify-content:flex-end">'+
          '<button class="btn btn-primary btn-sm" onclick="saveSettings('+b.id+')">Save</button>'+
        '</div>'+
      '</div>'+
    '</div>'+
    '<div class="action-bar">'+
      '<button class="btn btn-ghost btn-sm" onclick="openAnnounce()" title="Announce to online trainees">📢 Announce</button>'+
      '<button class="btn btn-ghost btn-sm" onclick="loadResetRequests()" title="View pending password resets">🔑 Reset Requests</button>'+
    '</div>'+
    '<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Trainee / Username</th><th>Language</th><th>Channel</th><th>Topic</th><th>Mood</th><th>Tickets</th><th>CSAT %</th><th>DSAT %</th><th>Avg QA</th><th>Sessions</th><th>Access</th><th>Actions</th></tr></thead><tbody>'+rows+emptyRow+'</tbody></table></div>'+
  '</div>';
}

function toggleSettings(bid){ document.getElementById('settings-'+bid).classList.toggle('open'); }
function toggleAddForm(bid){ document.getElementById('addform-'+bid).classList.toggle('open'); }
function toggleUpload(bid){ document.getElementById('upload-'+bid).classList.toggle('open'); }

function resetTraineeTickets(tid, name){
  if(!confirm('Reset tickets for ' + name + '?\n\nThis will delete their open tickets. They will receive fresh new tickets the next time they are on the training page (auto-reloads within 30 seconds if they are currently active).'))return;
  api('reset_trainee_tickets', {trainee_id: tid}).then(function(d){
    if(!d.ok){ toast('Error: '+esc(d.error),'error'); return; }
    toast('✅ Tickets reset — ' + name + ' will get fresh tickets on next load.', 'success', 4000);
  });
}

function changeTraineeTix(tid, val, bid){
  api('update_trainee_setting',{trainee_id:tid, field:'max_tickets', value:val}).then(function(d){
    if(!d.ok){ toast('Error: '+esc(d.error),'error'); return; }
    // No full reload needed — the select already shows the new value
    toast('Tickets updated','success',1500);
  });
}

function saveSettings(bid){
  var topics=Array.from(document.querySelectorAll('#s-tp-picker-'+bid+' .s-tp-chk:checked')).map(function(c){return c.value;});
  var newMaxTix = +document.getElementById('s-tx-'+bid).value;
  var payload={
    batch_id:bid,
    channel:document.getElementById('s-ch-'+bid).value,
    topics:topics,
    mood:document.getElementById('s-md-'+bid).value,
    max_tickets:newMaxTix
  };
  api('update_batch_settings',payload).then(function(d){
    if(!d.ok){ toast('Error: '+esc(d.error),'error'); return; }
    toast('Settings saved','success',1500);
    // Immediately update the tickets/agent badge in the batch header without full reload
    var badge = document.querySelector('#batch-'+bid+' .tix-badge');
    if(badge) badge.textContent = newMaxTix+' tickets/agent';
    // Full reload to sync all state
    loadTrainerData();
  });
}

function onLangBoth(tid) {
  var both = document.getElementById('lchk-both-'+tid);
  var isBoth = both && both.checked;
  var arLbl = document.getElementById('lbl-ar-'+tid);
  var enLbl = document.getElementById('lbl-en-'+tid);
  var gStyle = 'display:flex;align-items:center;gap:3px;font-size:11px;cursor:pointer;';
  if(arLbl) arLbl.style.cssText = gStyle + (isBoth ? 'opacity:.4;pointer-events:none' : '');
  if(enLbl) enLbl.style.cssText = gStyle + (isBoth ? 'opacity:.4;pointer-events:none' : '');
  api('update_trainee_setting', {trainee_id: tid, field: 'customer_lang', value: isBoth ? 'Both' : ''})
    .then(function(d){ if(!d.ok) toast('Error: ' + esc(d.error || ''), 'error'); });
}

function onLangChk(tid) {
  var ar = document.getElementById('lchk-ar-'+tid);
  var en = document.getElementById('lchk-en-'+tid);
  var val = (ar&&ar.checked && en&&en.checked) ? 'Both' : (ar&&ar.checked ? 'AR' : (en&&en.checked ? 'EN' : ''));
  api('update_trainee_setting', {trainee_id: tid, field: 'customer_lang', value: val})
    .then(function(d){ if(!d.ok) toast('Error: ' + esc(d.error || ''), 'error'); });
}

function changeTraineeSetting(tid, field, val) {
  api('update_trainee_setting', {trainee_id: tid, field: field, value: val}).then(function(d){
    if(d.ok) toast(field.charAt(0).toUpperCase() + field.slice(1) + ' updated','success');
    else toast('Error: '+esc(d.error),'error');
  });
}

function addManual(bid){
  var name=document.getElementById('af-name-'+bid).value.trim();
  var err=document.getElementById('af-err-'+bid);
  if(!name){err.textContent='Name is required';return;}
  err.textContent='';
  api('add_trainee_manual',{batch_id:bid,name:name}).then(function(d){
    if(d.ok){
      document.getElementById('af-name-'+bid).value='';
      toast('Trainee added! Username: @'+esc(d.username||''),'success',4000);
      loadTrainerData();
    } else err.textContent=d.error||'Failed';
  });
}

function trainerResetPassword(tid, name) {
  if (!confirm('Reset password for ' + name + '?\n\nThey will be asked to create a new password on their next login.')) return;
  api('trainer_reset_password', {trainee_id: tid}).then(function(d) {
    if (d.ok) { toast('Password reset for ' + name + '. They can now set a new one.', 'success', 4000); loadTrainerData(); }
    else toast('Error: ' + esc(d.error), 'error');
  });
}

function loadResetRequests() {
  api('get_reset_requests', {}).then(function(d) {
    if (!d.ok) { toast('Error: ' + esc(d.error), 'error'); return; }
    var reqs = d.requests || [];
    if (!reqs.length) { toast('No pending password reset requests.', 'success'); return; }
    var list = reqs.map(function(r) {
      return r.name + ' (@' + (r.username || '—') + ') — ' + (r.batch_name || 'Batch ' + r.batch_id);
    }).join('\n');
    alert('Pending password reset requests (' + reqs.length + '):\n\n' + list + '\n\nUse the 🔑 Reset PW button next to each trainee\'s name.');
  });
}

function removeTrainee(tid,e){
  e.stopPropagation();
  if(!confirm('Remove this trainee?')) return;
  api('remove_trainee',{trainee_id:tid}).then(function(d){
    if(d.ok){toast('Trainee removed','success');loadTrainerData();} else toast('Error: '+esc(d.error),'error');
  });
}

function toggleAccess(tid,enabled){
  api('toggle_access',{trainee_id:tid,enabled:enabled}).then(function(d){
    if(!d.ok) toast('Error toggling access','error'); else toast(enabled?'Access enabled':'Access disabled');
  });
}

// ── Manager User Management ─────────────────────────────────
function loadManagerUsers() {
  if (!(window.__DASHBOARD_BOOTSTRAP__ && window.__DASHBOARD_BOOTSTRAP__.isManager)) return;
  api('manager_users', {}).then(function(d) {
    var el = document.getElementById('mgUsersTbody');
    if (!el) return;
    if (!d.ok) { el.innerHTML='<tr><td colspan="5"><div class="empty"><div class="empty-title">'+esc(d.error||'Error')+'</div></div></td></tr>'; return; }
    var roles = ['trainer','training_lead','coordinator','manager','om','tl','admin','trainee'];
    var roleBadge = {'trainer':'badge-green','training_lead':'badge-blue','coordinator':'badge-purple','manager':'badge-red','admin':'badge-red','om':'badge-yellow','tl':'badge-yellow','trainee':'badge-gray'};
    el.innerHTML = (d.users||[]).map(function(u) {
      var rb = roleBadge[u.role] || 'badge-gray';
      return '<tr>'+
        '<td><div class="tbl-name">'+esc(u.display_name||u.email)+'</div><div class="tbl-email">'+esc(u.email)+'</div></td>'+
        '<td><span class="badge '+rb+'">'+esc(u.role||'—')+'</span></td>'+
        '<td>'+
          '<select class="t-ch-sel" onchange="managerUpdateRole('+u.id+',this.value)">'+
          roles.map(function(r){return '<option value="'+r+'"'+(u.role===r?' selected':'')+'>'+r+'</option>';}).join('')+
          '</select>'+
        '</td>'+
        '<td style="font-size:11px;color:var(--g400)">'+esc((u.last_login||'').slice(0,10)||'Never')+'</td>'+
        '<td><button class="btn btn-remove btn-sm" onclick="managerDeleteUser('+u.id+',\''+esc(u.display_name||u.email)+'\')">Delete</button></td>'+
      '</tr>';
    }).join('') || '<tr><td colspan="5"><div class="empty"><div class="empty-title">No users yet</div></div></td></tr>';
  });
}

function managerUpdateRole(uid, role) {
  api('manager_update_user_role', {user_id: uid, role: role}).then(function(d) {
    if (d.ok) toast('Role updated','success',1500);
    else toast('Error: '+esc(d.error),'error');
  });
}

function managerDeleteUser(uid, name) {
  if (!confirm('Delete user "' + name + '"? This cannot be undone.')) return;
  api('manager_delete_user', {user_id: uid}).then(function(d) {
    if (d.ok) { toast('User deleted','success'); loadManagerUsers(); }
    else toast('Error: '+esc(d.error),'error');
  });
}

function managerAddUser() {
  var email = document.getElementById('mu-email').value.trim();
  var name  = document.getElementById('mu-name').value.trim();
  var role  = document.getElementById('mu-role').value;
  var err   = document.getElementById('mu-err');
  if (!email) { err.textContent = 'Email required'; return; }
  err.textContent = '';
  api('manager_add_user', {email: email, display_name: name, role: role}).then(function(d) {
    if (d.ok) {
      document.getElementById('mu-email').value = '';
      document.getElementById('mu-name').value  = '';
      toast('User added!','success');
      loadManagerUsers();
    } else { err.textContent = d.error || 'Failed'; }
  });
}

function injectManagerUsersPanel() {
  if (document.getElementById('mgUsersPanel')) return;
  var page = document.getElementById('page') || document.body;
  var panel = document.createElement('div');
  panel.id = 'mgUsersPanel';
  panel.className = 'card';
  panel.style.marginTop = '16px';
  panel.innerHTML =
    '<div class="card-head">'+
      '<div><div class="card-title">👥 User Management</div><div class="tbl-email">Add, edit roles, or remove platform users</div></div>'+
      '<button class="btn btn-ghost btn-sm" onclick="loadManagerUsers()">Refresh</button>'+
    '</div>'+
    '<div style="padding:14px 18px;border-bottom:1px solid #e5e7eb;background:var(--g50)">'+
      '<div style="font-size:11px;font-weight:600;color:var(--g500);text-transform:uppercase;margin-bottom:8px">Add New User</div>'+
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">'+
        '<div class="add-form-field" style="min-width:200px"><label>Email *</label><input type="email" id="mu-email" placeholder="trainer@tabby.sa"></div>'+
        '<div class="add-form-field" style="min-width:160px"><label>Display Name</label><input type="text" id="mu-name" placeholder="Ahmed Ali"></div>'+
        '<div class="add-form-field"><label>Role</label>'+
          '<select id="mu-role" class="t-ch-sel" style="width:130px">'+
          '<option value="trainer">Trainer</option>'+
          '<option value="training_lead">Training Lead</option>'+
          '<option value="coordinator">Coordinator</option>'+
          '<option value="manager">Manager</option>'+
          '<option value="om">OM</option>'+
          '<option value="tl">TL</option>'+
          '</select>'+
        '</div>'+
        '<button class="btn btn-primary" onclick="managerAddUser()">Add User</button>'+
      '</div>'+
      '<div id="mu-err" style="font-size:12px;color:var(--red);margin-top:6px"></div>'+
    '</div>'+
    '<div style="overflow-x:auto">'+
      '<table class="tbl"><thead><tr><th>User</th><th>Current Role</th><th>Change Role</th><th>Last Login</th><th>Action</th></tr></thead>'+
      '<tbody id="mgUsersTbody"><tr><td colspan="5"><div class="empty"><div class="empty-title">Loading…</div></div></td></tr></tbody>'+
    '</table></div>';
  page.appendChild(panel);
  loadManagerUsers();
}

var _parsedTrainees={};
function handleFile(file, bid){
  if(!file) return;
  if(file.name.split('.').pop().toLowerCase()==='csv'){
    var r=new FileReader(); r.onload=function(e){ var rows=parseCSV(e.target.result); _parsedTrainees[bid]=rows; showPreview(bid,rows); }; r.readAsText(file);
  } else {
    if (window.parseWorkbookFile) {
      window.parseWorkbookFile(file).then(function(json) {
        var rows = processRows(json);
        _parsedTrainees[bid] = rows;
        showPreview(bid, rows);
      }).catch(function(err) {
        toast('Error: ' + (err && err.message ? err.message : 'Could not read workbook'), 'error');
      });
      return;
    }
    if(typeof XLSX==='undefined'){toast('SheetJS not loaded','error');return;}
    var r=new FileReader();
    r.onload=function(e){
      try { var wb=XLSX.read(e.target.result,{type:'binary'}); var ws=wb.Sheets[wb.SheetNames[0]]; var json=XLSX.utils.sheet_to_json(ws,{raw:false,defval:''}); var rows=processRows(json); _parsedTrainees[bid]=rows; showPreview(bid,rows); }
      catch(err){toast('Error: '+err.message,'error');}
    };
    r.readAsBinaryString(file);
  }
}
function parseCSV(t){
  var lines=t.split(/\r?\n/).filter(function(l){return l.trim();});
  if(!lines.length) return [];
  var hdrs=lines[0].split(',').map(function(h){return h.trim().toLowerCase().replace(/['"]/g,'');});
  var nIdx=hdrs.findIndex(function(h){return h.includes('name');});
  // Fall back to first column if no header named 'name'
  if(nIdx<0) nIdx=0;
  var res=[];
  for(var i=1;i<lines.length;i++){
    var c=lines[i].split(',');
    var n=(c[nIdx]||'').trim().replace(/['"]/g,'');
    if(n) res.push({name:n});
  }
  return res;
}
function processRows(json){
  var res=[];
  json.forEach(function(row){
    var ks=Object.keys(row);
    var nk=ks.find(function(k){return k.toLowerCase().includes('name');}) || ks[0];
    if(!nk) return;
    var n=String(row[nk]||'').trim();
    if(n) res.push({name:n});
  });
  return res;
}
function showPreview(bid,rows){
  var el=document.getElementById('uprev-'+bid), btn=document.getElementById('upbtn-'+bid);
  if(!rows.length){
    el.innerHTML='<div style="color:var(--red);font-size:12px">No names found. The file must have a column with "name" in the header (or any first column).</div>';
    el.style.display='block'; btn.style.display='none'; return;
  }
  el.innerHTML='<div style="font-size:12px;font-weight:600;color:var(--g700);margin-bottom:6px">'+rows.length+' trainees found — usernames will be auto-generated:</div>'
    +'<div style="max-height:140px;overflow-y:auto;border:var(--bd);border-radius:6px">'
    +'<table class="preview-table"><thead><tr><th>Name</th></tr></thead><tbody>'
    +rows.slice(0,20).map(function(r){return '<tr><td>'+esc(r.name)+'</td></tr>';}).join('')
    +(rows.length>20?'<tr><td style="color:var(--g400);text-align:center">...and '+(rows.length-20)+' more</td></tr>':'')
    +'</tbody></table></div>';
  el.style.display='block'; btn.style.display='inline-flex';
}
function uploadBatch(bid){
  var rows=_parsedTrainees[bid]||[]; if(!rows.length) return;
  document.getElementById('upstat-'+bid).textContent='Uploading…';
  api('upload_batch',{batch_id:bid,trainees:rows}).then(function(d){
    if(d.ok){ document.getElementById('upstat-'+bid).textContent='✓ Added '+d.added; _parsedTrainees[bid]=[]; toast('Uploaded!','success'); setTimeout(loadTrainerData,1500); }
    else document.getElementById('upstat-'+bid).textContent='Error: '+esc(d.error);
  });
}
(function(){
  document.querySelectorAll('[id^="uzone-"]').forEach(z=>{
    var bid=z.id.replace('uzone-','');
    z.addEventListener('dragover',e=>{e.preventDefault();z.classList.add('drag');})();
    z.addEventListener('dragleave',()=>z.classList.remove('drag'));
    z.addEventListener('drop',e=>{ e.preventDefault();z.classList.remove('drag'); var f=e.dataTransfer.files[0]; if(f) handleFile(f,bid); });
  });
});
loadTrainerData();
}

if (window.__DASHBOARD_BOOTSTRAP__ && window.__DASHBOARD_BOOTSTRAP__.isManager && !window.__TABBY_REACT_MANAGER__) {
// ─── MANAGER DASHBOARD ───────────────────────────────────────
setTimeout(injectManagerUsersPanel, 400);
api('manager_data').then(function(d){
  if(!d.ok){document.getElementById('mgrTbody').innerHTML='<tr><td colspan="7"><div class="empty"><div class="empty-icon">⚠️</div><div class="empty-title">'+esc(d.error)+'</div></div></td></tr>';return;}
  var tr=d.trainers||[];
  document.getElementById('mg-trainers').textContent=tr.length;
  document.getElementById('mg-trainees').textContent=tr.reduce((s,t)=>s+(+t.trainee_count||0),0);
  document.getElementById('mg-csat').textContent=pct(tr.reduce((s,t)=>s+(+t.total_csat||0),0),tr.reduce((s,t)=>s+(+t.total_dsat||0),0));
  document.getElementById('mg-dsat').textContent=pct(tr.reduce((s,t)=>s+(+t.total_dsat||0),0),tr.reduce((s,t)=>s+(+t.total_csat||0),0));
  var rLbl={'trainer':'Trainer','training_lead':'Training Lead','coordinator':'Coordinator'}, rBd={'trainer':'badge-green','training_lead':'badge-blue','coordinator':'badge-purple'};
  document.getElementById('mgrTbody').innerHTML=!tr.length?'<tr><td colspan="7"><div class="empty"><div class="empty-icon">👥</div><div class="empty-title">No trainers yet</div></div></td></tr>':
    tr.map(t=>'<tr class="manager-trainer-row"><td><div class="tbl-name">'+esc(t.display_name||t.email)+'</div><div class="tbl-email">'+esc(t.email)+'</div></td><td><span class="badge '+esc(rBd[t.role||'trainer']||'badge-gray')+'">'+esc(rLbl[t.role||'trainer']||t.role||'trainer')+'</span></td><td style="font-family:var(--mono)">'+esc(t.batch_count||0)+'</td><td style="font-family:var(--mono)">'+esc(t.trainee_count||0)+'</td><td><span class="badge badge-green">'+pct(t.total_csat,t.total_dsat)+'</span></td><td><span class="badge badge-red">'+pct(t.total_dsat,t.total_csat)+'</span></td><td>'+(t.avg_qa?'<span style="font-family:var(--mono);font-weight:700;color:'+scoreColor(+t.avg_qa)+'">'+Math.round(+t.avg_qa)+'%</span>':'—')+'</td></tr>').join('');
});
}




var _lT=null,_lD=null,_lTab='conv',_lTix=0,_lInt=null;
var _lPrevStates = {}; // tracks last known status per ticket id for closed-alert detection

function _playAlert(){
  try {
    var ctx = new (window.AudioContext||window.webkitAudioContext)();
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.6);
  } catch(e){}
}

function _flashLiveBanner(msg){
  var banner = document.getElementById('liveClosedBanner');
  if(!banner){
    banner = document.createElement('div');
    banner.id = 'liveClosedBanner';
    banner.style.cssText = 'position:absolute;top:0;left:0;right:0;padding:10px 16px;background:#16a34a;color:#fff;font-size:13px;font-weight:600;text-align:center;z-index:10;border-radius:8px 8px 0 0;transition:opacity .3s';
    var modal = document.querySelector('.live-modal');
    if(modal) modal.style.position='relative', modal.insertBefore(banner, modal.firstChild);
  }
  banner.textContent = msg;
  banner.style.opacity = '1';
  setTimeout(function(){ banner.style.opacity = '0'; setTimeout(function(){ if(banner.parentNode) banner.remove(); }, 300); }, 4000);
}

function openLive(tid,name){
  _lT=tid; _lTab='conv'; _lTix=0; _lPrevStates={};
  document.getElementById('liveName').textContent=name;
  document.getElementById('liveOverlay').style.display='flex';
  document.getElementById('ltConv').className='live-tab on';
  document.getElementById('ltQA').className='live-tab';
  refreshLive();
  _lInt=setInterval(refreshLive,10000);
}

function closeLive(){document.getElementById('liveOverlay').style.display='none';if(_lInt)clearInterval(_lInt);_lInt=null;_lT=null;}
function lTab(t){_lTab=t;document.getElementById('ltConv').className='live-tab'+(t==='conv'?' on':'');document.getElementById('ltQA').className='live-tab'+(t==='qa'?' on':'');if(_lD)renderLive(_lD);}

function refreshLive(){
  if(!_lT) return;
  api('live_ticket',{trainee_id:_lT}).then(function(d){
    // Check for newly closed tickets since last poll
    if(d.ok && d.tickets){
      d.tickets.forEach(function(tk){
        var key = 'tk_'+tk.id;
        var prev = _lPrevStates[key];
        if(prev && prev !== 'closed' && tk.status === 'closed'){
          var label = tk.ticket_index === 1 ? 'AR' : 'EN';
          _playAlert();
          _flashLiveBanner('✅ Trainee closed Ticket ' + (tk.ticket_index||'') + ' (' + label + ') — QA result ready');
          // Auto-switch to QA tab so trainer sees the score immediately
          _lTab = 'qa';
          _lTix = d.tickets.indexOf(tk);
          document.getElementById('ltConv').className='live-tab';
          document.getElementById('ltQA').className='live-tab on';
        }
        _lPrevStates[key] = tk.status;
      });
    }
    _lD=d; renderLive(d);
  });
}
function renderLive(d){
  var B=document.getElementById('liveBody');
  if(!d.ok){B.innerHTML='<div class="live-empty"><div style="font-size:28px;margin-bottom:8px">&#128564;</div><b>'+esc(d.error||'Offline')+'</b>'+(d.name?'<br><small>'+esc(d.name)+'</small>':'')+'</div>';return;}
  var tix=d.tickets||[];
  if(!tix.length){B.innerHTML='<div class="live-empty">Session active — no tickets yet.</div>';return;}
  var html='<div style="display:flex;border-bottom:1px solid #e5e7eb;background:#f9fafb;padding:0 16px">';
  tix.forEach(function(tk,i){var a=i===_lTix;var dot=tk.status==='open'?'<span class="live-dot"></span>':'';html+='<div onclick="_lTix='+i+';renderLive(_lD)" style="padding:8px 14px;font-size:12px;font-weight:600;cursor:pointer;border-bottom:2px solid '+(a?'#179958':'transparent')+';color:'+(a?'#179958':'#6b7280')+'">'+dot+'Ticket '+(i+1)+' ('+(tk.ticket_index===1?'AR':'EN')+')</div>';});html+='</div>';
  var tk=tix[_lTix]||tix[0];
  html+='<div style="padding:8px 16px;background:#f9fafb;border-bottom:1px solid #e5e7eb;display:flex;gap:12px;flex-wrap:wrap;align-items:center;font-size:12px"><span style="color:#6b7280;font-weight:600">TOPIC:</span><span>'+esc(tk.topic||'')+'</span><span style="margin-left:8px;color:#6b7280;font-weight:600">MOOD:</span><span class="badge badge-yellow">'+esc(tk.mood||'')+'</span><span style="margin-left:auto;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;background:'+(tk.status==='open'?'#dcfce7':'#f3f4f6')+';color:'+(tk.status==='open'?'#16a34a':'#6b7280')+'">'+(tk.status==='open'?'&#128994; Live':'&#9989; Closed')+'</span></div>';
  if(_lTab==='conv'){
    var c=tk.conversation||[];
    if(!c.length){html+='<div class="live-empty">No messages yet.</div>';}
    else{html+='<div class="live-conv">';c.forEach(function(m){var a=m.role==='agent';html+='<div style="display:flex;flex-direction:column;align-items:'+(a?'flex-end':'flex-start')+'"><div class="'+(a?'live-msg-a':'live-msg-c')+'">'+esc(m.content)+'</div><div class="live-meta" style="text-align:'+(a?'right':'left')+'">'+(a?'Agent':'Customer')+' &middot; '+(m.ts||'')+'</div></div>';});html+='</div>';}
  } else {
    if(tk.status!=='closed'||!tk.evaluation){html+='<div class="live-empty"><div style="font-size:28px;margin-bottom:8px">&#9203;</div><b>QA not available yet</b><br><small>Generated when trainee closes the ticket</small></div>';}
    else{
      var ev=tk.evaluation,sc=ev.score||0,scc=sc>=85?'#16a34a':sc>=70?'#d97706':sc>=50?'#2563eb':'#dc2626';
      html+='<div style="padding:16px">';
      if(ev.critical_error_triggered)html+='<div style="background:#fee2e2;border:1px solid #fca5a5;border-radius:8px;padding:12px;margin-bottom:12px;display:flex;gap:10px"><span style="font-size:18px">&#128680;</span><div><b style="color:#dc2626">'+esc(ev.ce_name||'CE')+'</b><div style="font-size:12px;color:#7f1d1d;margin-top:3px">'+esc(ev.critical_error_detail||'')+'</div></div></div>';
      html+='<div style="display:flex;align-items:center;gap:16px;padding:12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:14px"><div style="font-size:38px;font-weight:700;color:'+scc+';font-family:monospace">'+sc+'</div><div><b style="font-size:14px">'+esc(ev.grade||'')+'</b><div style="font-size:12px;color:#6b7280;margin-top:2px">'+esc(tk.customer_name||'')+'</div></div></div>';
      var bd=ev.breakdown||{},ck=['welcome_closure','timely_replies','clarity','soft_skills','understanding','resolution','promoting','processes'],cl={'welcome_closure':'Welcome & Closure','timely_replies':'Timely Replies','clarity':'Clarity','soft_skills':'Soft Skills','understanding':'Understanding','resolution':'Resolution','promoting':'Self-Service','processes':'Processes'},cw={'welcome_closure':10,'timely_replies':5,'clarity':10,'soft_skills':15,'understanding':15,'resolution':25,'promoting':10,'processes':10};
      html+='<table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f9fafb"><th style="padding:7px 10px;text-align:left;font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;border-bottom:1px solid #e5e7eb">Criterion</th><th style="padding:7px 8px;text-align:center;width:60px;border-bottom:1px solid #e5e7eb;font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase">Result</th><th style="padding:7px 10px;text-align:left;font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;border-bottom:1px solid #e5e7eb">Notes</th></tr></thead><tbody>';
      ck.forEach(function(k){var c=bd[k]||{},v=(c.verdict||'').toUpperCase(),vc=v==='YES'?'#16a34a':v==='NO'?'#dc2626':'#6b7280',vb=v==='YES'?'#dcfce7':v==='NO'?'#fee2e2':'#f3f4f6';html+='<tr style="border-bottom:1px solid #f3f4f6"><td style="padding:8px 10px;font-weight:500">'+esc(cl[k])+' <span style="color:#9ca3af;font-weight:400">'+(cw[k]||0)+'pts</span></td><td style="padding:8px;text-align:center"><span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;background:'+vb+';color:'+vc+'">'+v+'</span></td><td style="padding:8px 10px;color:#6b7280;font-size:11px">'+esc(c.comment||'')+'</td></tr>';});
      html+='</tbody></table>';
      if(ev.overall_feedback)html+='<div style="margin-top:12px;padding:10px 12px;background:#fffae0;border:1px solid #ffe16b;border-radius:6px;font-size:12px;color:#7c4a00">&#128161; '+esc(ev.overall_feedback)+'</div>';
      var wp=ev.weak_points||[],sp=ev.strong_points||[];
      if(wp.length){html+='<div style="margin-top:12px"><div style="font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;margin-bottom:6px">Weak Points</div>';wp.forEach(function(w){html+='<div style="font-size:12px;color:#dc2626;padding:3px 0 3px 10px;border-left:3px solid #fca5a5;margin-bottom:4px">'+esc(w)+'</div>';});html+='</div>';}
      if(sp.length){html+='<div style="margin-top:10px"><div style="font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;margin-bottom:6px">Strong Points</div>';sp.forEach(function(s){html+='<div style="font-size:12px;color:#16a34a;padding:3px 0 3px 10px;border-left:3px solid #86efac;margin-bottom:4px">'+esc(s)+'</div>';});html+='</div>';}
      html+='</div>';
    }
  }
  B.innerHTML=html;
}

// ═══════════════════════════════════════════════════════
// MANAGER DASHBOARD FIX — merged from managerDashboardFix.js
// ═══════════════════════════════════════════════════════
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
        '<small>' + esc(t.count) + ' evals · ' + esc(t.critical_errors) + ' CE · ' + esc(t.controllable) + ' controllable</small>' +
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
        '<td><div class="tbl-name">' + esc(t.name) + '</div><div class="tbl-email" style="font-family:var(--mono)">@' + esc(t.username || t.email || '—') + '</div></td>' +
        '<td>' + esc(t.batch_name || '-') + '</td>' +
        '<td><span class="badge ' + (isLive ? 'badge-green' : 'badge-gray') + '">' + (isLive ? 'Live' : 'Offline') + '</span></td>' +
        '<td style="font-family:var(--mono)">' + esc(t.session_count || 0) + '</td>' +
        '<td><span class="badge badge-green">' + pct(t.csat, t.dsat) + '</span></td>' +
        '<td><span class="badge badge-red">' + pct(t.dsat, t.csat) + '</span></td>' +
        '<td style="font-family:var(--mono);font-weight:700">' + score(t.avg_qa) + '</td>' +
        '<td><span class="badge ' + (risk === 'Healthy' ? 'badge-green' : 'badge-yellow') + '">' + esc(risk) + '</span></td>' +
        '<td style="white-space:nowrap"><span style="display:flex;gap:6px;flex-wrap:wrap">' +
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadManagerInsights);
  } else {
    loadManagerInsights();
  }
})();

// ═══════════════════════════════════════════════════════
// MESSAGING SYSTEM — Manager side
// ═══════════════════════════════════════════════════════

// Compose & send direct message to a trainee
function openComposeMessage(traineeEmail, traineeName) {
  var modal = document.getElementById('msgComposeModal');
  if (!modal) modal = _createMsgComposeModal();
  document.getElementById('msgComposeTarget').value = traineeEmail;
  document.getElementById('msgComposeTitle').textContent = 'Message to ' + traineeName;
  document.getElementById('msgComposeBody').value = '';
  document.getElementById('msgComposeErr').textContent = '';
  modal.style.display = 'flex';
  setTimeout(function(){ document.getElementById('msgComposeBody').focus(); }, 50);
}

function openAnnounce() {
  var modal = document.getElementById('msgComposeModal');
  if (!modal) modal = _createMsgComposeModal();
  document.getElementById('msgComposeTarget').value = '__announcement__';
  document.getElementById('msgComposeTitle').textContent = '📢 Announce to All Online Trainees';
  document.getElementById('msgComposeBody').value = '';
  document.getElementById('msgComposeErr').textContent = '';
  modal.style.display = 'flex';
  setTimeout(function(){ document.getElementById('msgComposeBody').focus(); }, 50);
}

function _createMsgComposeModal() {
  var modal = document.createElement('div');
  modal.id = 'msgComposeModal';
  modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:10000;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML =
    '<div style="background:#fff;border-radius:12px;width:min(100%,520px);box-shadow:0 20px 60px rgba(0,0,0,.2);overflow:hidden">' +
      '<div style="padding:16px 20px;border-bottom:1px solid #e5e7eb;display:flex;align-items:center;justify-content:space-between">' +
        '<span id="msgComposeTitle" style="font-size:15px;font-weight:700;color:#111827">New Message</span>' +
        '<button onclick="document.getElementById(\'msgComposeModal\').style.display=\'none\'" style="background:none;border:none;cursor:pointer;font-size:18px;color:#6b7280;line-height:1">✕</button>' +
      '</div>' +
      '<div style="padding:20px">' +
        '<input type="hidden" id="msgComposeTarget">' +
        '<textarea id="msgComposeBody" rows="5" placeholder="Write your message…" style="width:100%;border:1px solid #d1d5db;border-radius:8px;padding:10px 12px;font-size:13px;font-family:inherit;resize:vertical;outline:none;line-height:1.5"></textarea>' +
        '<div id="msgComposeErr" style="color:#ef4444;font-size:12px;margin-top:6px"></div>' +
        '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">' +
          '<button onclick="document.getElementById(\'msgComposeModal\').style.display=\'none\'" class="btn btn-ghost">Cancel</button>' +
          '<button onclick="submitComposeMessage()" class="btn btn-primary" id="msgComposeSendBtn">Send</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(modal);
  modal.addEventListener('click', function(e){ if(e.target===modal) modal.style.display='none'; });
  return modal;
}

function submitComposeMessage() {
  var target = document.getElementById('msgComposeTarget').value;
  var body = document.getElementById('msgComposeBody').value.trim();
  var errEl = document.getElementById('msgComposeErr');
  var btn = document.getElementById('msgComposeSendBtn');
  errEl.textContent = '';
  if (!body) { errEl.textContent = 'Message cannot be empty.'; return; }
  btn.textContent = 'Sending…'; btn.disabled = true;
  var isAnnouncement = target === '__announcement__';
  var action = isAnnouncement ? 'send_announcement' : 'send_message';
  var payload = isAnnouncement ? {body:body} : {body:body, to_email:target};
  api(action, payload).then(function(d){
    btn.textContent = 'Send'; btn.disabled = false;
    document.getElementById('msgComposeModal').style.display = 'none';
    toast(isAnnouncement ? '📢 Announcement sent to online trainees' : '💬 Message sent!', 'success');
    // Refresh manager inbox
    loadManagerInbox();
  }).catch(function(e){
    btn.textContent = 'Send'; btn.disabled = false;
    errEl.textContent = e.message || 'Failed to send.';
  });
}

// ── Manager Inbox (floating panel) ──────────────────────────
var _managerInboxVisible = false;

function toggleManagerInbox() {
  _managerInboxVisible = !_managerInboxVisible;
  var panel = document.getElementById('managerInboxPanel');
  if (!panel) { panel = _createManagerInboxPanel(); }
  panel.style.display = _managerInboxVisible ? 'flex' : 'none';
  if (_managerInboxVisible) loadManagerInbox();
}

function _createManagerInboxPanel() {
  var panel = document.createElement('div');
  panel.id = 'managerInboxPanel';
  panel.style.cssText = 'display:none;position:fixed;bottom:80px;right:24px;width:380px;max-height:520px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.18);z-index:9998;flex-direction:column;overflow:hidden';
  panel.innerHTML =
    '<div style="padding:12px 16px;border-bottom:1px solid #e5e7eb;display:flex;align-items:center;justify-content:space-between;flex-shrink:0">' +
      '<span style="font-size:14px;font-weight:700;color:#111827">💬 Sent Messages & Replies</span>' +
      '<button onclick="toggleManagerInbox()" style="background:none;border:none;cursor:pointer;color:#6b7280;font-size:16px">✕</button>' +
    '</div>' +
    '<div id="managerInboxBody" style="flex:1;overflow-y:auto;padding:12px"></div>';
  document.body.appendChild(panel);
  return panel;
}

function loadManagerInbox() {
  var body = document.getElementById('managerInboxBody');
  if (!body) return;
  body.innerHTML = '<div style="color:#9ca3af;font-size:12px;text-align:center;padding:20px">Loading…</div>';
  api('get_inbox_manager').then(function(d){
    if (!d.messages || !d.messages.length) {
      body.innerHTML = '<div style="color:#9ca3af;font-size:12px;text-align:center;padding:20px">No messages sent yet.</div>';
      return;
    }
    body.innerHTML = d.messages.map(function(msg) {
      var repliesHtml = (msg.replies||[]).map(function(r) {
        return '<div style="margin-top:6px;padding:7px 10px;background:#f0fdf4;border-radius:6px;border-left:3px solid #16a34a">' +
          '<div style="font-size:10px;color:#6b7280;margin-bottom:2px">' + esc(r.from_name||r.from_email) + ' · ' + esc((r.created_at||'').slice(11,16)) + '</div>' +
          '<div style="font-size:12px;color:#111827">' + esc(r.body) + '</div>' +
        '</div>';
      }).join('');
      var toLabel = msg.is_announcement ? '<span style="background:#fef3c7;color:#92400e;font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px">📢 Announcement</span>' : '<span style="font-size:11px;color:#6b7280">To: ' + esc(msg.to_email||'') + '</span>';
      var hasNewReply = (msg.replies||[]).length > 0;
      return '<div style="border:1px solid ' + (hasNewReply ? '#86efac' : '#e5e7eb') + ';border-radius:8px;padding:12px;margin-bottom:10px;background:' + (hasNewReply ? '#f0fdf4' : '#fff') + '">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
          toLabel +
          '<span style="font-size:10px;color:#9ca3af">' + esc((msg.created_at||'').slice(5,16)) + '</span>' +
        '</div>' +
        '<div style="font-size:12px;color:#374151;line-height:1.5;margin-bottom:6px">' + esc(msg.body) + '</div>' +
        repliesHtml +
      '</div>';
    }).join('');
  }).catch(function(){ body.innerHTML = '<div style="color:#ef4444;font-size:12px;text-align:center;padding:20px">Failed to load.</div>'; });
}

// Auto-refresh inbox every 30s if visible
setInterval(function(){
  if (_managerInboxVisible) loadManagerInbox();
}, 30000);

// ── Floating Inbox Button ─────────────────────────────────────
(function createInboxButton() {
  if (!(window.__DASHBOARD_BOOTSTRAP__ && window.__DASHBOARD_BOOTSTRAP__.isTrainer)) return;
  var btn = document.createElement('button');
  btn.id = 'managerInboxBtn';
  btn.onclick = toggleManagerInbox;
  btn.title = 'Message Inbox';
  btn.style.cssText = 'position:fixed;bottom:24px;right:24px;width:52px;height:52px;border-radius:50%;background:#179958;color:#fff;border:none;cursor:pointer;font-size:20px;box-shadow:0 4px 16px rgba(23,153,88,.35);z-index:9997;display:flex;align-items:center;justify-content:center;transition:transform .15s';
  btn.innerHTML = '💬';
  btn.onmouseenter = function(){ btn.style.transform='scale(1.1)'; };
  btn.onmouseleave = function(){ btn.style.transform=''; };
  document.body.appendChild(btn);
})();