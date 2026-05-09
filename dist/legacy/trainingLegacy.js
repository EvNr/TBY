/* Extracted from legacy index.php. React renders the DOM; this file preserves production training behavior. */


// ═══ BOOT — resolve auth state from API, then show correct view ═══
var _appState = {isAuth: false, isAdmin: false, email: '', name: ''};
window._agentEmail = '';

var TABBY_AR_PLACEHOLDER = '\u062a\u0641\u0636\u0644 \u0645\u0645\u0643\u0646 \u062a\u0648\u0636\u062d \u0644\u064a \u0623\u064a\u0634 \u0627\u0633\u062a\u0641\u0633\u0627\u0631\u0643\u061f';
function markLatestApiReplyAsCustomer(conv, agentMessage) {
  if (!Array.isArray(conv) || !conv.length) return conv;
  var last = conv[conv.length - 1];
  if (last && agentMessage && String(last.content || '').trim() === String(agentMessage || '').trim()) return conv;
  if (last && !last.isNote) last.role = 'customer';
  return conv;
}
function normalizeConversationRolesForDisplay(conv) {
  if (!Array.isArray(conv)) return conv;
  for (var i = 1; i < conv.length; i++) {
    var msg = conv[i];
    var prev = conv[i - 1];
    if (!msg || !prev || msg.isNote || msg.role !== 'agent' || prev.role !== 'agent') continue;
    var text = String(msg.content || '');
    if (/أهلاً|اهلاً|آسف|اسف|يرجى|تزويدنا|سنقوم|التحقق|إيصال|ايصال|التحويل/.test(text)) {
      msg.role = 'customer';
      msg._roleCorrected = true;
    }
  }
  return conv;
}
function repairArabicComposerNow() {
  Array.prototype.forEach.call(document.querySelectorAll('#agentInput, #agentInput1, textarea.chat-textarea'), function(input) {
    if (!input) return;
    var id = input.id || '';
    if (/agentInput[2-4]/.test(id)) return;
    if (!input.classList.contains('note-mode')) input.placeholder = TABBY_AR_PLACEHOLDER;
    input.style.direction = 'rtl';
    input.style.textAlign = 'right';
    input.style.unicodeBidi = 'plaintext';
    var value = String(input.value || '');
    if (/ط·|ط¸|ظ¾|â€|آ·|آ£|آ§|آ±|آ¶|آ³|آµ|آ»|آ«/.test(value)) input.value = '';
  });
}
repairArabicComposerNow();
if (!window.__tabbyArabicComposerEarlyRepair) window.__tabbyArabicComposerEarlyRepair = setInterval(repairArabicComposerNow, 250);

(function bootApp() {
  fetch('/api/?api=whoami', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'})
  .then(function(r){ return r.json(); })
  .then(function(d) {
    if (!d.ok || !d.isAuth) {
      document.getElementById('boot-loader').style.display = 'none';
      // login view is already visible by default — nothing to do
      maybeInitGoogle();
      return;
    }
    _appState.isAuth   = true;
    _appState.isAdmin  = d.isAdmin;
    _appState.email    = d.email;
    _appState.name     = d.name;
    window._agentEmail = d.email;

    // Populate all email placeholders
    document.querySelectorAll('.agent-email-display').forEach(function(el) {
      el.textContent = d.email;
    });

    // Show dashboard link for admins and trainers
    var al = document.getElementById('adminLink');
    if (al && d.isAdmin) {
      al.style.display = '';
    } else if (al && d.email && (d.email.indexOf('@tabby') !== -1)) {
      // Show for all tabby staff — they may be trainers
      al.style.display = '';
    }

    // Authenticated — hide the login view and show the training app
    document.getElementById('view-login').style.display = 'none';
    document.getElementById('boot-loader').style.display = 'none';
    document.getElementById('view-app').style.display = '';
    initTraining();
  })
  .catch(function() {
    document.getElementById('boot-loader').style.display = 'none';
    // login view is already visible — just init Google
    maybeInitGoogle();
  });
})();

var state = {email:'',sessionId:null,currentTicket:null,customerName:'العميل',ticketsDone:0,scores:[],evaluations:[],activeTab:'message',notes:[],ticket2Loaded:false,_t1closed:false,_t2closed:false,maxTickets:2};

// ═══ LOGIN ═══

function validateEmail(email) {
  return email.endsWith('@tabby.sa') || email.endsWith('@tabby.ai');
}

function showOTPFallback() {
  document.getElementById('step-google').classList.remove('active');
  document.getElementById('step1').classList.add('active');
  var back = document.getElementById('backToGoogleBtn');
  if (back && GOOGLE_CLIENT_ID) back.style.display = 'block';
}

function showGoogleLogin() {
  document.getElementById('step1').classList.remove('active');
  document.getElementById('step2').classList.remove('active');
  document.getElementById('step-google').classList.add('active');
}

// Google calls this after the user picks their account.
// We forward the signed JWT to the backend for server-side verification.
function handleGoogleCredential(response) {
  var errEl = document.getElementById('gErr');
  errEl.classList.remove('show');
  fetch('/api/?api=google_auth', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({credential: response.credential}),
  })
  .then(function(r){ return r.json(); })
  .then(function(d) {
    if (!d.ok) {
      errEl.textContent = d.error || 'Sign-in failed. Please try again.';
      errEl.classList.add('show');
      return;
    }
    setTimeout(function(){ window.location.reload(); }, 100);
  })
  .catch(function() {
    errEl.textContent = 'Connection error. Please try again.';
    errEl.classList.add('show');
  });
}

// No JavaScript library. The Google button is a plain server-rendered link.
// This function only handles the edge case where Google is not configured at all.
function maybeInitGoogle() {
  if (!GOOGLE_CLIENT_ID) {
    // No Google credentials in .env — show OTP form immediately
    showOTPFallback();
  }
}

var emailInput = document.getElementById('emailInput');
if (emailInput) {
  emailInput.addEventListener('input', function() {
    var v = this.value.trim();
    var err = document.getElementById('emailError');
    if (v.length > 5 && v.includes('@') && !validateEmail(v)) {
      this.classList.add('error'); err.classList.add('show');
    } else {
      this.classList.remove('error'); err.classList.remove('show');
    }
  });
  emailInput.addEventListener('keydown', function(e){ if(e.key==='Enter') sendOTP(); });
}

function sendOTP() {
  var emailEl = document.getElementById('emailInput');
  var err = document.getElementById('s1Err');
  var btn = document.getElementById('sendOtpBtn');
  var spin = document.getElementById('s1Spin');
  var txt = document.getElementById('s1Txt');
  var email = emailEl.value.trim();
  err.classList.remove('show');
  emailEl.classList.remove('error');
  document.getElementById('emailError').classList.remove('show');
  if (!email) { err.textContent='Please enter your email.'; err.classList.add('show'); return; }
  if (!validateEmail(email)) {
    emailEl.classList.add('error');
    document.getElementById('emailError').classList.add('show');
    err.textContent='Only @tabby.sa and @tabby.ai emails are allowed.';
    err.classList.add('show'); return;
  }
  state.email = email;
  btn.disabled=true; spin.style.display='block'; txt.textContent='Sending...';
  fetch('/api/?api=send_otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email})})
  .then(r=>r.json()).then(d=>{
    btn.disabled=false; spin.style.display='none'; txt.textContent='Send verification code';
    if (!d.ok) { err.textContent=d.error; err.classList.add('show'); return; }
    document.getElementById('emailDisplay').textContent=email;
    document.getElementById('step1').classList.remove('active');
    document.getElementById('step2').classList.add('active');
    setTimeout(()=>{ var d0=document.getElementById('d0'); if(d0)d0.focus(); },100);
  }).catch(e=>{ btn.disabled=false; spin.style.display='none'; txt.textContent='Send verification code'; err.textContent='Connection error: '+e.message; err.classList.add('show'); });
}

for (var i=0;i<6;i++) {
  (function(idx){
    var el=document.getElementById('d'+idx); if(!el)return;
    el.addEventListener('input',function(){
      this.value=this.value.replace(/\D/g,'');
      this.classList.toggle('filled',!!this.value);
      if(this.value&&idx<5)document.getElementById('d'+(idx+1)).focus();
      if(getOTP().length===6)verifyOTP();
    });
    el.addEventListener('keydown',function(e){
      if(e.key==='Backspace'&&!this.value&&idx>0)document.getElementById('d'+(idx-1)).focus();
    });
    el.addEventListener('paste',function(e){
      e.preventDefault();
      var p=(e.clipboardData||window.clipboardData).getData('text').replace(/\D/g,'').slice(0,6);
      p.split('').forEach(function(c,i){var d=document.getElementById('d'+i);if(d){d.value=c;d.classList.add('filled');}});
      if(p.length===6)verifyOTP();
    });
  })(i);
}

function getOTP(){return[0,1,2,3,4,5].map(i=>{var d=document.getElementById('d'+i);return d?d.value:''}).join('');}

function verifyOTP(){
  var code=getOTP(); var err=document.getElementById('s2Err');
  var btn=document.getElementById('verifyBtn'); var spin=document.getElementById('s2Spin'); var txt=document.getElementById('s2Txt');
  err.classList.remove('show');
  if(code.length!==6){err.textContent='Enter all 6 digits.';err.classList.add('show');return;}
  btn.disabled=true;spin.style.display='block';txt.textContent='Verifying...';
  fetch('/api/?api=verify_otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:state.email,code:code})})
  .then(r=>r.json()).then(d=>{
    if(!d.ok){btn.disabled=false;spin.style.display='none';txt.textContent='Verify & sign in';err.textContent=d.error;err.classList.add('show');
      [0,1,2,3,4,5].forEach(i=>{var el=document.getElementById('d'+i);if(el){el.value='';el.classList.remove('filled');}});
      var d0=document.getElementById('d0');if(d0)d0.focus();
    } else { setTimeout(()=>window.location.reload(),200); }
  }).catch(e=>{btn.disabled=false;spin.style.display='none';txt.textContent='Verify & sign in';err.textContent='Connection error.';err.classList.add('show');});
}

function resendOTP(){
  [0,1,2,3,4,5].forEach(i=>{var el=document.getElementById('d'+i);if(el){el.value='';el.classList.remove('filled');}});
  var d0=document.getElementById('d0');if(d0)d0.focus();
  fetch('/api/?api=send_otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:state.email})})
  .then(r=>r.json()).then(d=>toast(d.ok?'New code sent':'Failed to send'));
}

function goBack(){
  var s1=document.getElementById('step1'),s2=document.getElementById('step2');
  var e1=document.getElementById('s1Err'),e2=document.getElementById('s2Err');
  if(s2)s2.classList.remove('active');if(s1)s1.classList.add('active');
  if(e1)e1.classList.remove('show');if(e2)e2.classList.remove('show');
}

// Called by bootApp after authentication is confirmed
function initTraining(){
  var ls = document.getElementById('loadingState');
  if(ls){ ls.style.display='flex'; ls.style.flex='1'; ls.style.flexDirection='column';
    ls.innerHTML='<div style="text-align:center"><div style="width:36px;height:36px;border:3px solid var(--gray-200);border-top-color:var(--tabby-green);border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 16px"></div><div style="font-size:14px;font-weight:500;color:var(--tui-chrome-700);margin-bottom:6px">Connecting to your session...</div><div style="font-size:13px;color:var(--tui-chrome-400)">Just a moment</div></div>';
  }
  fetch('/api/?api=start_session',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  .then(r=>r.text()).then(raw=>{
    var d; try{d=JSON.parse(raw);}catch(e){showError('Server error: '+raw.slice(0,200));return;}
    if(!d.ok){
      if(d.access_disabled){showError('Your access has been disabled. Please contact your trainer.');return;}
      showError('Could not start session: '+d.error);return;
    }
    state.sessionId = d.session_id;
    // Store how many tickets this agent is allowed — controls whether tab 2 is shown at all
    state.maxTickets = d.max_tickets || 2;
    // Hide tabs beyond maxTickets
    for(var ti=2; ti<=4; ti++){
      var ttab=document.getElementById('topTab'+ti);
      if(ttab) ttab.style.display='none'; // hidden by default; loadTicket2/loadExtraTickets shows them
    }
    // If the backend found open tickets from a previous session, show resume message
    if(d.resumed){
      if(ls) ls.innerHTML='<div style="text-align:center"><div style="font-size:28px;margin-bottom:12px">↩</div><div style="font-size:14px;font-weight:600;color:var(--tui-chrome-800);margin-bottom:6px">Resuming your session</div><div style="font-size:13px;color:var(--tui-chrome-400)">Restoring your open ticket...</div></div>';
    }
    loadNextTicket();
  }).catch(e=>showError('Connection error: '+e.message));
}

function loadNextTicket(){
  document.getElementById('loadingState').style.display='block';
  document.getElementById('ticketView').style.display='none';
  document.getElementById('evalView').style.display='none';
  document.getElementById('completeView').style.display='none';
  var ls=document.getElementById('loadingState');
  if(ls){ls.style.display='flex';ls.style.flex='1';ls.style.flexDirection='column';ls.innerHTML='<div style="text-align:center"><div style="width:36px;height:36px;border:3px solid var(--gray-200);border-top-color:var(--tabby-green);border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 16px"></div><div style="font-size:14px;font-weight:500;color:var(--tui-chrome-700);margin-bottom:6px">Generating customer ticket...</div><div style="font-size:13px;color:var(--tui-chrome-400)">This takes a few seconds</div></div>';}
  fetch('/api/?api=generate_ticket',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:state.sessionId})})
  .then(r=>r.text()).then(raw=>{
    var d; try{d=JSON.parse(raw);}catch(e){
      // Show first 400 chars of the raw server response so the exact error is visible
      showError('API error (not JSON):<br><code style="font-size:11px;word-break:break-all">'+escHtml(raw.slice(0,400))+'</code>');
      return;
    }
    if(!d.ok){showError('Error: '+JSON.stringify(d));return;}
    state.currentTicket=d.ticket;
    state._ticket1=d.ticket; // keep a permanent reference for tab switching
    if(d.ticket.order_seed) window._restoredOrderSeed1 = d.ticket.order_seed;
    renderTicket(d.ticket);
  }).catch(e=>showError('Connection error: '+e.message));
}

// ── Tab Switching ──
var _activeTicketTab = 1; // tracks which tab is active: 1 or 2

var _activeTicketTab = 1;
function switchTicketTab(tabNum) {
  _activeTicketTab = tabNum;
  // Hide all panels and deactivate all tabs
  for(var n=1;n<=4;n++){
    var tab=document.getElementById('topTab'+n);
    var panel=document.getElementById('chatPanel'+n);
    if(tab) tab.classList.remove('active');
    if(panel) panel.classList.remove('active');
  }
  // Activate selected
  var selTab=document.getElementById('topTab'+tabNum);
  var selPanel=document.getElementById('chatPanel'+tabNum);
  if(selTab) selTab.classList.add('active');
  if(selPanel) selPanel.classList.add('active');

  if(tabNum===1){
    // Restore ticket 1 state
    if(state._ticket1) state.currentTicket=state._ticket1;
    if(state.currentTicket){
      generateOrderCards(state.currentTicket.topic);
      if(typeof _updateHints==='function') _updateHints(state.currentTicket.topic,state.currentTicket.mood);
    }
  } else if(tabNum===2){
    var dot2=document.getElementById('unreadDot2');
    if(dot2) dot2.style.display='none';
    if(state2&&state2.ticket){
      generateOrderCards(state2.ticket.topic);
      if(typeof _updateHints==='function') _updateHints(state2.ticket.topic,state2.ticket.mood);
    }
  } else {
    // Tickets 3-4: use stateN
    var dot=document.getElementById('unreadDot'+tabNum);
    if(dot) dot.style.display='none';
    var nt=stateN[tabNum];
    if(nt&&nt.ticket){
      generateOrderCards(nt.ticket.topic);
      if(typeof _updateHints==='function') _updateHints(nt.ticket.topic,nt.ticket.mood);
    }
  }
}

function renderTicket(ticket){
  document.getElementById('loadingState').style.display='none';
  var tv=document.getElementById('ticketView');tv.style.display='flex';tv.style.flexDirection='column';tv.style.flex='1';tv.style.overflow='hidden';
  var done=state.ticketsDone;
  var maxT = state.maxTickets || 2;
  document.getElementById('progressFill').style.width=(done/maxT*100)+'%';
  document.getElementById('progressLabel').textContent=(done+1)+' / '+maxT;
  document.getElementById('hdrTitle1').textContent='Open session ch...'; // Using static name to match image
  
  state.customerName=ticket.customer_name||'العميل';
  state.custEmail=ticket.customer_email||(state.customerName.toLowerCase().replace(' ','.'));

  // Populate chat header
  var ticketLang = (state.ticketsDone === 0) ? 'AR 🇸🇦' : 'EN 🇬🇧';
  document.getElementById('chatPanelTitle').textContent='Open session chat ticket · ' + ticketLang;

  // Populate details panel
  var topicWords=ticket.topic.replace(/^Customer (asking|claiming|wanting|confused|upset|frustrated|disputing) /i,'').split(' ').slice(0,2).join(' ');
  var tb=document.getElementById('topicBadge'); if(tb) tb.textContent=topicWords;
  var tv2=document.getElementById('tagsVal');
  var moodColors={angry:'badge-gray',frustrated:'badge-gray',confused:'badge-blue',calm:'badge-green',urgent:'badge-orange',sad:'badge-gray',sarcastic:'badge-gray'};
  if(tv2) tv2.innerHTML='<span class="badge '+( moodColors[ticket.mood]||'badge-gray')+'">'+ticket.mood+'</span>';

  // Stable fake contact info seeded by ticket ID
  var _rpd = _buildPersonalData(ticket.customer_name, ticket.id);
  var custFakeEmail = _rpd.fEmail;
  var custFakePhone = _rpd.fPhone;
  var ev=document.getElementById('custEmailVal'); if(ev) ev.textContent=custFakeEmail;
  var pv=document.getElementById('custPhoneVal'); if(pv) pv.textContent=custFakePhone;
  var _rawN=state.customerName||'العميل';
  var _cleanN=_rawN.includes('@')?_rawN.split('@')[0].replace(/\./g,' ').trim():_rawN.trim();
  var _cleanU=_cleanN.toUpperCase();
  var tn=document.getElementById('custShortName'); if(tn) tn.textContent=_cleanU.slice(0,18)+(_cleanU.length>18?'..':'');

  // Populate related panel
  var cnr=document.getElementById('custNameRelated'); if(cnr) cnr.textContent=_cleanU;
  var cpr=document.getElementById('custPhoneRelated'); if(cpr) cpr.textContent=custFakePhone;

  renderConv(ticket.conversation);
  startImpatienceTimer(); // Start timer
  // Populate productsContent with the products shell HTML
  var pc = document.getElementById('productsContent');
  if (pc && !pc.innerHTML.trim()) {
    pc.innerHTML = '<div class="ps-filter-row"><button class="ps-ftab active">Active</button><button class="ps-ftab">Closed</button><button class="ps-ftab">All</button></div>' +
      '<div class="pl-section-header"><span class="pl-section-title">Pay Later purchases</span><span class="pl-section-count" id="orderCountLabel"></span></div>' +
      '<div id="orderCardsContainer" class="order-cards"></div>' +
      '<div class="cashback-card"><div class="cashback-icon">💳</div><div><div class="cashback-name">Cashback wallet</div><div class="cashback-amounts"><div><div class="cashback-amt">﷼0.00</div><div class="cashback-lbl">Available</div></div><div><div class="cashback-amt">﷼0.00</div><div class="cashback-lbl">Pending</div></div></div></div></div>';
  }
  generateOrderCards(ticket.topic, 1, ticket.order_seed || window._restoredOrderSeed1 || null);
  window._restoredOrderSeed1 = null;
  
  // Auto-switch to Products tab
  var prodBtn = document.querySelector('.details-top-tab[data-tab="products"]');
  if(prodBtn) switchDetailsTab('products', prodBtn);
  
  // Make sure tab 1 is active
  switchTicketTab(1);

  // Load ticket 2 simultaneously — only if the trainer has allowed >= 2 tickets
  if(state.maxTickets >= 2 && state.ticketsDone === 0 && !state.ticket2Loaded){
    state.ticket2Loaded = true;
    loadTicket2(state.sessionId);
  }
  // Load tickets 3+ if allowed
  if(state.maxTickets >= 3 && state.ticketsDone === 0) {
    loadExtraTickets(state.sessionId);
  }
  
  document.getElementById('closeTicketBtn').disabled=false;
  document.getElementById('closeTicketBtn').textContent='Close Ticket';
  setTimeout(()=>{ var a=document.getElementById('agentInput'); if(a)a.focus(); },300);
}

function renderConv(conv){
  conv = normalizeConversationRolesForDisplay(conv);
  var c=document.getElementById('chatMsgs'); c.innerHTML='';

  // "Today" separator
  var sep=document.createElement('div'); sep.className='date-sep'; sep.textContent='Today'; c.appendChild(sep);

  var shownAssist=false;
  (conv||[]).forEach(function(m){
    if(m.role==='customer'){
      var wrap=document.createElement('div'); wrap.className='msg-customer-wrap';
      var lbl=document.createElement('div'); lbl.className='cust-sender-label';
      lbl.textContent=state.custEmail||state.customerName||'Customer';
      wrap.appendChild(lbl);
      var bubble=document.createElement('div'); bubble.className='msg-customer-bubble';
      bubble.textContent=m.content; wrap.appendChild(bubble);
      var ts=document.createElement('div'); ts.className='msg-ts';
      ts.textContent=m.ts||''; wrap.appendChild(ts);
      c.appendChild(wrap);

      if(!shownAssist){
        shownAssist=true;
        var aw=document.createElement('div'); aw.className='assistant-wrap';
        var aname=document.createElement('div'); aname.className='assistant-name';
        aname.textContent='Tabby_assistant'; aw.appendChild(aname);
        var ab=document.createElement('div'); ab.className='assistant-bubble';
        ab.textContent='شكراً لتواصلك. سأقوم بتحويلك إلى أحد زملائي من فريق الدعم لمساعدتك في حل هذا الأمر.';
        aw.appendChild(ab);
        var ats=document.createElement('div'); ats.className='msg-ts';
        ats.textContent=m.ts||''; aw.appendChild(ats);
        c.appendChild(aw);

        var s1=document.createElement('div'); s1.className='sys-line';
        s1.innerHTML='Ticket unassigned by <span class="hl">Tabby_assistant</span>';
        c.appendChild(s1);
        var s2=document.createElement('div'); s2.className='sys-line';
        s2.innerHTML='Assigned to <span class="hl"><span class="agent-email-display"></span></span> by helpdesk_service';
        c.appendChild(s2);
      }
    } else if(m.role==='agent'){
      if(m.isNote){
        var nw=document.createElement('div');
        nw.style.cssText='background:#fefce8;border:1px solid #fef08a;border-radius:6px;padding:8px 12px;font-size:12px;color:#92400e;margin-bottom:10px;direction:ltr';
        nw.innerHTML='<div style="font-size:10px;font-weight:700;margin-bottom:3px;color:#b45309">📝 Internal Note</div>'+
          escHtml(m.content)+'<div style="font-size:10px;color:#d97706;margin-top:3px">'+m.ts+'</div>';
        c.appendChild(nw);
        return;
      }
      var wrap=document.createElement('div'); wrap.className='msg-agent-wrap';
      var lbl=document.createElement('div'); lbl.className='agent-sender-label';
      lbl.textContent=window._agentEmail||''; wrap.appendChild(lbl);
      var bubble=document.createElement('div'); bubble.className='msg-agent-bubble';
      bubble.textContent=m.content; wrap.appendChild(bubble);
      var ts=document.createElement('div'); ts.className='msg-ts';
      ts.style.textAlign='right'; ts.textContent=m.ts||''; wrap.appendChild(ts);
      c.appendChild(wrap);
    }
  });
  c.scrollTop=c.scrollHeight;
}

function switchTab(tab){
  state.activeTab=tab;
  var msgBtn=document.getElementById('tabMessage');
  var noteBtn=document.getElementById('tabNote');
  var inp=document.getElementById('agentInput');
  var hint=document.getElementById('noteHint');
  if(tab==='message'){
    msgBtn.classList.add('active'); noteBtn.classList.remove('active');
    inp.placeholder='تفضل ممكن توضح لي أيش استفسارك؟';
    inp.classList.remove('note-mode');
    if(hint) hint.classList.remove('show');
  } else {
    noteBtn.classList.add('active'); msgBtn.classList.remove('active');
    inp.placeholder='Add an internal note... (not visible to customer)';
    inp.classList.add('note-mode');
    if(hint) hint.classList.add('show');
  }
}

var impatienceTimer=null;

// agentHasReplied1 tracks whether agent replied at least once in ticket 1
// First nudge: 3min if agent hasn't replied yet, 5min after each agent reply
var _agentReplied1 = false;

function startImpatienceTimer(){
  clearImpatienceTimer();
  // Check if agent has already replied in this conversation
  var conv = (state.currentTicket && state.currentTicket.conversation) || [];
  _agentReplied1 = conv.some(function(m){ return m.role === 'agent'; });
  // 3 min if no agent reply yet, 5 min if agent already replied
  var delay = _agentReplied1 ? 300000 : 180000;
  impatienceTimer = setTimeout(function(){
    triggerImpatience();
  }, delay);
}

function clearImpatienceTimer(){
  if(impatienceTimer){clearTimeout(impatienceTimer);impatienceTimer=null;}
}

function triggerImpatience(){
  if(!state.currentTicket||state.currentTicket.status!=='open') return;
  var conv=state.currentTicket.conversation||[];
  var lastMsg=conv[conv.length-1];
  if(!lastMsg||lastMsg.role!=='customer') return;

  fetch('/api/?api=customer_impatient',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({ticket_id:state.currentTicket.id})})
  .then(r=>r.json()).then(d=>{
    if(d.ok){
      state.currentTicket.conversation=d.conversation;
      renderConv(d.conversation);
    }
  }).catch(()=>{});
}

function sendReply(){
  var inp=document.getElementById('agentInput');
  var msg=inp.value.trim(); if(!msg||!state.currentTicket)return;

  if(state.activeTab==='note'){
    var now=new Date(); var ts=(now.getHours()<10?'0':'')+now.getHours()+':'+(now.getMinutes()<10?'0':'')+now.getMinutes();
    state.notes.push({content:msg,ts:ts});
    inp.value='';
    var c=document.getElementById('chatMsgs');
    var noteEl=document.createElement('div');
    noteEl.style.cssText='align-self:stretch;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:8px 12px;font-size:12px;color:#92400e;direction:ltr;';
    noteEl.innerHTML='<div style="font-size:10px;font-weight:700;margin-bottom:3px;color:#b45309">📝 Internal Note</div>'+escHtml(msg)+
      '<div style="font-size:10px;color:#d97706;margin-top:3px">'+ts+'</div>';
    c.appendChild(noteEl); c.scrollTop=c.scrollHeight;
    toast('Note saved — not visible to customer');
    return;
  }

  var btn=document.getElementById('sendBtn'), ti=document.getElementById('typing');
  var conv=state.currentTicket.conversation||[];
  var now=new Date(); var ts=(now.getHours()<10?'0':'')+now.getHours()+':'+(now.getMinutes()<10?'0':'')+now.getMinutes();
  conv.push({role:'agent',content:msg,ts:ts}); renderConv(conv);
  state.currentTicket.conversation=conv; inp.value=''; btn.disabled=true; ti.style.display='flex';
  clearImpatienceTimer();
  document.getElementById('chatMsgs').scrollTop=9999;
  fetch('/api/?api=agent_reply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket_id:state.currentTicket.id,message:msg})})
  .then(r=>r.json()).then(d=>{
    ti.style.display='none';btn.disabled=false;
    if(!d.ok){toast('Error: '+d.error);return;}
    d.conversation = markLatestApiReplyAsCustomer(d.conversation, msg);

    // If backend flagged a pending delay (agent asked customer for something)
    if(d.pending_delay && d.pending_delay > 0) {
      var delaySec = Math.min(d.pending_delay, 540); // cap at 9 min for UX
      var delayMin = Math.round(delaySec / 60);
      // Store the reply but don't show it yet — let agent naturally put ticket to pending
      state.currentTicket.conversation = d.conversation.slice(0, -1); // remove last customer msg temporarily
      renderConv(state.currentTicket.conversation);
      // Show a soft indicator that customer will take a while
      toast('Customer is looking for the requested information — they may take ' + delayMin + '–' + (delayMin+2) + ' min to reply. You can put this ticket on Pending.', 'info', 8000);
      // Actually reveal the customer reply after the delay
      var pendingRevealTimer = setTimeout(function(){
        state.currentTicket.conversation = d.conversation;
        renderConv(d.conversation);
        // Show unread dot if not on this ticket tab
        var unread = document.getElementById('unreadDot1');
        if(unread) unread.style.display='block';
        toast('Customer replied on Ticket 1!', 'success');
        _agentReplied1 = true;
        startImpatienceTimer();
      }, delaySec * 1000);
      // Store timer so pending button cancels/preserves it
      state._pendingRevealTimer1 = pendingRevealTimer;
    } else {
      // Normal instant reply
      state.currentTicket.conversation=d.conversation;
      if(state._ticket1 && state._ticket1.id === state.currentTicket.id) state._ticket1.conversation=d.conversation;
      renderConv(d.conversation);
      _agentReplied1 = true;
      startImpatienceTimer();
    }
  })
  .catch(()=>{ti.style.display='none';btn.disabled=false;toast('Connection error.');});
}

document.getElementById('agentInput')&&document.getElementById('agentInput').addEventListener('keydown',function(e){if(e.ctrlKey&&e.key==='Enter')sendReply();});

function closeTicket(){
  if(!state.currentTicket)return;
  var conv=state.currentTicket.conversation||[];
  if(!conv.find(m=>m.role==='agent')){toast('Send at least one reply first.');return;}
  clearImpatienceTimer();
  if(!confirm('Close this ticket and continue?'))return;
  var btn=document.getElementById('closeTicketBtn');
  btn.textContent='Closing...'; btn.disabled=true;
  document.getElementById('sendBtn').disabled=true;
  fetch('/api/?api=close_ticket',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket_id:state.currentTicket.id})})
  .then(r=>r.json()).then(d=>{
    if(!d.ok){btn.disabled=false;btn.textContent='Close Ticket';document.getElementById('sendBtn').disabled=false;toast('Error: '+d.error);return;}
    if(d.evaluation_disabled){
      state._t1closed = true;
      continueAfterCloseWithoutEval(1, d);
      return;
    }
    state.ticketsDone=d.tickets_done; state.scores.push(d.evaluation.score||0);
    state.evaluations.push({ticket:state.currentTicket,evaluation:d.evaluation});
    state._t1closed = true;

    // Hide tab 1
    document.getElementById('topTab1').style.display = 'none';

    // If only 1 ticket is allowed, closing ticket 1 is always the final one
    var t2AlreadyClosed = state._t2closed || d.session_complete || state.maxTickets < 2;
    showEvaluation(d.evaluation, state.currentTicket, t2AlreadyClosed);
  }).catch(function(e){btn.disabled=false;btn.textContent='Close Ticket';document.getElementById('sendBtn').disabled=false;toast('Error: '+e.message);});
}

function continueAfterCloseWithoutEval(closedIdx, d){
  state.ticketsDone = d.tickets_done || state.ticketsDone;
  var closedTab = document.getElementById('topTab' + closedIdx);
  if(closedTab) closedTab.style.display = 'none';
  var closedSend = document.getElementById('sendBtn' + (closedIdx === 1 ? '' : closedIdx));
  if(closedSend) closedSend.disabled = false;

  if(d.session_complete){
    showComplete();
    toast('Ticket closed. Session complete.');
    return;
  }

  var nextIdx = d.next_ticket_index || (closedIdx + 1);
  if(nextIdx === 2){
    if(!state2.ticket) loadTicket2(state.sessionId);
    var t2 = document.getElementById('topTab2');
    if(t2) t2.style.display = 'flex';
    window.setTimeout(function(){ switchTicketTab(2); startImpatienceTimer2(); }, state2.ticket ? 0 : 450);
    toast('Ticket closed. Moving to ticket 2.');
    return;
  }

  if(nextIdx >= 3){
    var tab = document.getElementById('topTab' + nextIdx);
    if(tab) tab.style.display = 'flex';
    window.setTimeout(function(){ switchTicketTab(nextIdx); startImpatienceTimerN(nextIdx); }, 0);
    toast('Ticket closed. Moving to ticket ' + nextIdx + '.');
  }
}

function showEvaluation(ev, ticket, isLast) {
  document.getElementById('ticketView').style.display='none';
  document.getElementById('loadingState').style.display='none';
  var evalDiv=document.getElementById('evalView');
  evalDiv.style.display='flex';
  evalDiv.style.flex='1';
  evalDiv.style.overflowY='auto';
  evalDiv.style.flexDirection='column';
  evalDiv.style.background='#f5f6f8';
  var score=ev.score||0;
  var scoreColor=score>=85?'var(--green)':score>=70?'#d97706':score>=50?'#2563eb':'var(--red)';
  var grade=ev.grade||getGrade(score);
  var hasCE=ev.critical_error_triggered;
  var bd=ev.breakdown||{};

  var rows=[
    {label:'Welcome & Closure',            key:'welcome_closure', weight:10, hint:'Skills — CCE'},
    {label:'Timely Replies',               key:'timely_replies',  weight:5,  hint:'Skills — BCE'},
    {label:'Clarity',                      key:'clarity',         weight:10, hint:'Skills — CCE'},
    {label:'Soft Skills',                  key:'soft_skills',     weight:15, hint:'Skills — CCE'},
    {label:'Understanding the Issue',      key:'understanding',   weight:15, hint:'Knowledge — CCE'},
    {label:'Resolution',                   key:'resolution',      weight:25, hint:'Knowledge — CCE'},
    {label:'Promoting Tabby Products',     key:'promoting',       weight:10, hint:'Knowledge — BCE'},
    {label:'Following Internal Processes', key:'processes',       weight:10, hint:'Knowledge — BCE'},
  ];

  var tableRows='';
  rows.forEach(function(r){
    var section=bd[r.key]||{};
    var verdict=hasCE?'N/A':(section.verdict||'N/A');
    var comment=section.comment||'';
    var badgeClass=verdict==='YES'?'verdict-yes':verdict==='NO'?'verdict-no':'verdict-na';
    var earned = (verdict==='NO') ? 0 : r.weight;
    var ptsLabel = verdict==='NO' ? '0/'+r.weight+'pts' : r.weight+'/'+r.weight+'pts';
    var ptsColor = verdict==='NO' ? 'var(--red)' : verdict==='N/A' ? 'var(--tui-chrome-400)' : 'var(--green)';
    var barColor = verdict==='NO' ? '#ef4444' : verdict==='N/A' ? '#9ca3af' : '#179958';
    var barFill  = Math.round(earned / r.weight * 100);
    var weightLabel='<span style="font-family:var(--mono);font-size:10px;color:'+ptsColor+';margin-left:4px">'+ptsLabel+'</span>';
    var progressBar='<div style="display:flex;align-items:center;gap:5px;margin-top:4px">'
      +'<div style="flex:1;height:3px;background:var(--tui-chrome-100);border-radius:2px;overflow:hidden">'
      +'<div style="width:'+barFill+'%;height:100%;background:'+barColor+';border-radius:2px;transition:width .4s ease"></div>'
      +'</div>'
      +'<span style="font-size:9px;font-weight:700;color:'+ptsColor+';min-width:28px;text-align:right">'+earned+'/'+r.weight+'</span>'
      +'</div>';
    tableRows+='<div class="eval-row">'+
      '<div class="eval-criterion">'+escHtml(r.label)+weightLabel+progressBar+'<div style="font-size:11px;color:var(--tui-chrome-400);margin-top:2px">'+escHtml(r.hint)+'</div></div>'+
      '<div class="eval-verdict"><span class="verdict-badge '+badgeClass+'">'+verdict+'</span></div>'+
      '<div class="eval-comment">'+escHtml(comment)+'</div>'+
    '</div>';
  });

  var ceBannerHTML='';
  // Show CE banner if flag is set, OR if score is 0 (CE may have been missed by model)
  var showCE = hasCE || (score === 0);
  if(showCE){
    var ceName   = ev.ce_name    || (score===0 && !hasCE ? 'Critical Error Detected' : 'Critical Error');
    var ceDetail = ev.critical_error_detail || (score===0 && !hasCE
      ? 'A critical error was detected in this conversation. This immediately results in a score of 0. Review the conversation carefully to identify what went wrong.'
      : 'A critical error was detected.');
    ceBannerHTML='<div class="ce-banner"><div class="ce-banner-icon">🚨</div><div><div class="ce-banner-title">Critical Error — Final Score: 0</div><div style="font-size:12px;font-weight:600;color:var(--tui-lipstick-500);margin-bottom:4px">'+escHtml(ceName)+'</div><div class="ce-banner-detail">'+escHtml(ceDetail)+'</div></div></div>';
  }

  var banned=Array.isArray(ev.banned_words_found)?ev.banned_words_found:[];
  var bannedHTML=banned.length?'<div class="eval-list-item weak">Banned words found: '+banned.map(escHtml).join(', ')+'</div>':'';
  var strong=(Array.isArray(ev.strong_points)?ev.strong_points:[]).map(p=>'<div class="eval-list-item strong">'+escHtml(p)+'</div>').join('');
  var weak=(Array.isArray(ev.weak_points)?ev.weak_points:[]).map(p=>'<div class="eval-list-item weak">'+escHtml(p)+'</div>').join('');
  // isLast is now set correctly by closeTicket/closeTicket2 using the closed flags
  var nextBtn = isLast
    ? '<button class="btn-next" onclick="showComplete()">See Final Results →</button>'
    : '<button class="btn-next" onclick="resumeTraining()">Continue to Ticket 2 →</button>';

  evalDiv.innerHTML=
    '<div class="eval-wrap">'+
      ceBannerHTML+
      '<div class="eval-header">'+
        '<div class="eval-score-row">'+
          '<div><div class="eval-score-num" style="color:'+scoreColor+'">'+Math.round(score)+'</div><div class="eval-grade">'+escHtml(grade)+'</div></div>'+
          '<div style="text-align:right"><div class="eval-ticket-tag">Ticket '+state.ticketsDone+' of '+(state.maxTickets||2)+'</div><div style="font-size:12px;color:var(--tui-chrome-400);margin-top:4px">'+escHtml((ticket && ticket.topic ? ticket.topic : 'General Inquiry').slice(0,50))+'...</div></div>'+
        '</div>'+
      '</div>'+
      '<div class="eval-table">'+
        '<div class="eval-table-head"><div>Criteria</div><div style="text-align:center">Result</div><div>Notes</div></div>'+
        tableRows+
      '</div>'+
      '<div class="eval-lists-row">'+
        '<div class="eval-list-card"><div class="eval-list-title">💪 Strong Points</div>'+(strong||'<div class="eval-list-item">Nothing noted.</div>')+'</div>'+
        '<div class="eval-list-card"><div class="eval-list-title">△ Areas to Improve</div>'+(weak+bannedHTML||'<div class="eval-list-item">Keep it up!</div>')+'</div>'+
      '</div>'+
      '<div class="eval-feedback-card"><div class="eval-feedback-title">📝 Overall Feedback</div><div class="eval-feedback-text">'+escHtml(ev.overall_feedback||'')+'</div></div>'+
      '<div class="eval-actions">'+nextBtn+'<button class="btn-view-conv" onclick="showConvModal('+(ticket&&ticket.conversation?JSON.stringify(ticket.conversation).replace(/</g,'\\u003c'):'[]')+')">View Conversation</button></div>'+
    '</div>';
}

function resumeTraining() {
  // Hide eval, go back to whichever ticket is still open
  var ev = document.getElementById('evalView');
  ev.style.display='none'; ev.style.flex='';
  var tv = document.getElementById('ticketView');
  tv.style.display='flex'; tv.style.flex='1'; tv.style.overflow='hidden';

  if (state._t2closed && !state._t1closed) {
    // Ticket 2 was closed first — go back to ticket 1 (AR)
    document.getElementById('topTab1').style.display = 'flex';
    document.getElementById('topTab2').style.display = 'none';
    switchTicketTab(1);
    // Restart impatience for ticket 1
    if (state.currentTicket && state.currentTicket.status === 'open') {
      startImpatienceTimer();
    }
  } else {
    // Normal flow: ticket 1 was closed first — go to ticket 2 (EN)
    document.getElementById('topTab1').style.display = 'none';
    document.getElementById('topTab2').style.display = 'flex';
    switchTicketTab(2);
    if (state2.ticket && state2.ticket.status === 'open') {
      startImpatienceTimer2();
    }
  }
}

function showComplete(){
  var ev=document.getElementById('evalView'); ev.style.display='none'; ev.style.flex='';
  document.getElementById('ticketView').style.display='none';
  document.getElementById('loadingState').style.display='none';
  var cv=document.getElementById('completeView');
  cv.style.display='flex'; cv.style.flex='1'; cv.style.overflowY='auto';
  var avg=state.scores.length?Math.round(state.scores.reduce((a,b)=>a+b,0)/state.scores.length):0;
  var scoreColor=avg>=80?'var(--green)':avg>=60?'#d97706':avg>=40?'#2563eb':'var(--red)';
  var evalOff = !state.scores.length;
  cv.innerHTML='<div class="complete-wrap">'+
    '<span class="complete-icon" style="font-size:32px">'+(evalOff?'✓':(avg>=80?'🏆':avg>=60?'⭐':avg>=40?'📈':'💪'))+'</span>'+
    '<div class="complete-title" style="font-size:20px;font-weight:600;margin:12px 0 4px">Session Complete</div>'+
    '<div class="complete-sub" style="font-size:14px;color:var(--tui-chrome-400);margin-bottom:24px">'+(evalOff?'You completed the tickets. Evaluation is temporarily disabled.':'You completed 2 tickets. Review your results below.')+'</div>'+
    '<div class="scores-row">'+
      '<div class="score-box"><div class="score-box-num" style="color:'+scoreColor+'">'+(evalOff?'Off':avg)+'</div><div class="score-box-lbl">Average Score</div></div>'+
      '<div class="score-box"><div class="score-box-num">'+(evalOff?'Disabled':state.scores.join(' / '))+'</div><div class="score-box-lbl">Ticket Scores</div></div>'+
      '<div class="score-box"><div class="score-box-num" style="color:'+scoreColor+'">'+(evalOff?'Not Evaluated':escHtml(getGrade(avg)))+'</div><div class="score-box-lbl">Final Grade</div></div>'+
    '</div>'+
    '<button class="btn-new-session" onclick="startNewSession()">Start New Session</button>'+
  '</div>';
}

function startNewSession(){
  state.sessionId=null;state.currentTicket=null;state.ticketsDone=0;state.scores=[];state.evaluations=[];
  var evR=document.getElementById('evalView'); evR.style.display='none'; evR.style.flex='';
  var cvR=document.getElementById('completeView'); cvR.style.display='none'; cvR.style.flex='';
  document.getElementById('topTab1').style.display='flex';
  document.getElementById('topTab2').style.display='none';
  document.getElementById('loadingState').style.display='block';
  fetch('/api/?api=start_session',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  .then(r=>r.json()).then(d=>{state.sessionId=d.session_id;loadNextTicket();});
}

function showConvModal(conv){
  if(!conv||!conv.length){toast('No conversation to display.');return;}
  var modal=document.getElementById('convModalAgent');
  if(!modal){modal=document.createElement('div');modal.id='convModalAgent';modal.className='conv-modal';document.body.appendChild(modal);}
  var html='<div class="conv-modal-box"><div class="conv-modal-head"><div class="conv-modal-title" style="font-weight:600;font-size:14px">Conversation</div><button onclick="document.getElementById(\'convModalAgent\').classList.remove(\'open\')" style="background:none;border:none;cursor:pointer;color:var(--tui-chrome-400);font-size:18px">✕</button></div><div class="conv-modal-body">';
  (conv||[]).forEach(function(m){
    var dir = (m.content.match(/[\u0600-\u06FF]/)) ? 'rtl' : 'ltr';
    var align = (m.content.match(/[\u0600-\u06FF]/)) ? 'right' : 'left';
    html+='<div style="margin-bottom:8px; display:flex; flex-direction:column; align-items:'+(m.role==='agent'?'flex-end':'flex-start')+'">'+
      '<div style="font-size:10px; color:var(--tui-chrome-400); margin-bottom:2px">'+(m.role==='agent'?'Agent':'Customer')+'</div>'+
      '<div style="background:'+(m.role==='agent'?'var(--purple-bg)':'var(--white)')+'; border:'+(m.role==='agent'?'none':'1px solid var(--gray-200)')+'; border-radius:8px; padding:8px 12px; font-size:12px; direction:'+dir+'; text-align:'+align+'; max-width:90%">'+escHtml(m.content)+'</div>'+
    '</div>';
  });
  html+='</div></div>'; modal.innerHTML=html; modal.classList.add('open');
}

function getGrade(s){if(s>=95)return'Excellent';if(s>=85)return'Good';if(s>=70)return'Needs Improvement';return'Unsatisfactory';}

// ═══ TICKET 2 (English) ═══
var state2 = {ticket:null,conversation:[],activeTab:'message',notes:[],impatienceTimer:null};

function loadTicket2(sessionId){
  fetch('/api/?api=generate_ticket',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({session_id:sessionId,ticket_index:2})})
  .then(r=>r.json()).then(d=>{
    if(!d.ok){return;}
    state2.ticket=d.ticket;
    renderConv2(d.ticket.conversation);
    document.getElementById('chatPanelTitle2').textContent='Open session chat ticket General';
    
    // Show the secondary tab header with a red dot notification
    var t2 = document.getElementById('topTab2');
    t2.style.display='flex';
    if (!t2.classList.contains('active')) {
        document.getElementById('unreadDot2').style.display = 'block';
    }
    
    startImpatienceTimer2();
  }).catch(function(){});
}

function renderConv2(conv){
  conv = normalizeConversationRolesForDisplay(conv);
  var c=document.getElementById('chatMsgs2'); c.innerHTML='';
  var sep=document.createElement('div'); sep.className='date-sep'; sep.textContent='Today'; c.appendChild(sep);
  var shownAssist=false;
  (conv||[]).forEach(function(m){
    if(m.role==='customer'){
      var wrap=document.createElement('div'); wrap.className='msg-customer-wrap';
      var lbl=document.createElement('div'); lbl.className='cust-sender-label';
      lbl.textContent=state2.ticket?state2.ticket.customer_name:'Customer';
      wrap.appendChild(lbl);
      var bubble=document.createElement('div'); bubble.className='msg-customer-bubble';
      bubble.style.direction='ltr'; bubble.style.textAlign='left';
      bubble.textContent=m.content; wrap.appendChild(bubble);
      var ts=document.createElement('div'); ts.className='msg-ts'; ts.textContent=m.ts||''; wrap.appendChild(ts);
      c.appendChild(wrap);
      if(!shownAssist){
        shownAssist=true;
        var aw=document.createElement('div'); aw.className='assistant-wrap';
        var an=document.createElement('div'); an.className='assistant-name'; an.textContent='Tabby_assistant'; aw.appendChild(an);
        var ab=document.createElement('div'); ab.className='assistant-bubble';
        ab.style.direction='ltr'; ab.style.textAlign='left';
        ab.textContent="Thank you for contacting Tabby. I'll transfer you to one of our support team members."; aw.appendChild(ab);
        c.appendChild(aw);
        var sl=document.createElement('div'); sl.className='sys-line';
        sl.innerHTML='Assigned to <span class="hl"><span class="agent-email-display"></span></span> by helpdesk_service';
        c.appendChild(sl);
      }
    } else if(m.role==='agent'){
      var wrap=document.createElement('div'); wrap.className='msg-agent-wrap';
      var lbl=document.createElement('div'); lbl.className='agent-sender-label';
      lbl.textContent=window._agentEmail||''; wrap.appendChild(lbl);
      var bubble=document.createElement('div'); bubble.className='msg-agent-bubble';
      bubble.style.direction='ltr'; bubble.style.textAlign='left';
      bubble.textContent=m.content; wrap.appendChild(bubble);
      var ts=document.createElement('div'); ts.className='msg-ts'; ts.style.textAlign='right'; ts.textContent=m.ts||''; wrap.appendChild(ts);
      c.appendChild(wrap);
    }
  });
  c.scrollTop=c.scrollHeight;
}

function switchTab2(tab){
  state2.activeTab=tab;
  var msgBtn=document.getElementById('tabMessage2');
  var noteBtn=document.getElementById('tabNote2');
  var inp=document.getElementById('agentInput2');
  var hint=document.getElementById('noteHint2');
  if(tab==='message'){
    msgBtn.classList.add('active'); noteBtn.classList.remove('active');
    inp.placeholder="Let the customer know you'll be taking over 👋";
    inp.classList.remove('note-mode');
    if(hint) hint.classList.remove('show');
  } else {
    noteBtn.classList.add('active'); msgBtn.classList.remove('active');
    inp.placeholder='Add internal note... (not visible to customer)';
    inp.classList.add('note-mode');
    if(hint) hint.classList.add('show');
  }
}

function sendReply2(){
  var inp=document.getElementById('agentInput2');
  var msg=inp.value.trim(); if(!msg||!state2.ticket)return;
  if(state2.activeTab==='note'){
    var now=new Date(); var ts=(now.getHours()<10?'0':'')+now.getHours()+':'+(now.getMinutes()<10?'0':'')+now.getMinutes();
    inp.value='';
    var c=document.getElementById('chatMsgs2');
    var noteEl=document.createElement('div');
    noteEl.style.cssText='background:#fefce8;border:1px solid #fef08a;border-radius:6px;padding:8px 12px;font-size:12px;color:#92400e;margin-bottom:10px;direction:ltr';
    noteEl.innerHTML='<div style="font-size:10px;font-weight:700;margin-bottom:3px">📝 Internal Note</div>'+escHtml(msg)+'<div style="font-size:10px;color:#d97706;margin-top:3px">'+ts+'</div>';
    c.appendChild(noteEl); c.scrollTop=c.scrollHeight;
    toast('📝 Note saved'); return;
  }
  var btn=document.getElementById('sendBtn2'), ti=document.getElementById('typing2');
  var conv=state2.ticket.conversation||[];
  var now=new Date(); var ts=(now.getHours()<10?'0':'')+now.getHours()+':'+(now.getMinutes()<10?'0':'')+now.getMinutes();
  conv.push({role:'agent',content:msg,ts:ts}); renderConv2(conv);
  state2.ticket.conversation=conv; inp.value=''; btn.disabled=true; ti.style.display='flex';
  clearImpatienceTimer2();
  fetch('/api/?api=agent_reply',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({ticket_id:state2.ticket.id,message:msg})})
  .then(r=>r.json()).then(d=>{
    ti.style.display='none'; btn.disabled=false;
    if(!d.ok){toast('Error: '+d.error);return;}
    d.conversation = markLatestApiReplyAsCustomer(d.conversation, msg);
    if(d.pending_delay && d.pending_delay > 0) {
      var delaySec2 = Math.min(d.pending_delay, 540);
      var delayMin2 = Math.round(delaySec2 / 60);
      state2.ticket.conversation = d.conversation.slice(0, -1);
      renderConv2(state2.ticket.conversation);
      toast('Customer is looking for the requested information — they may take ' + delayMin2 + '–' + (delayMin2+2) + ' min to reply. You can put this ticket on Pending.', 'info', 8000);
      state2._pendingRevealTimer = setTimeout(function(){
        state2.ticket.conversation = d.conversation;
        renderConv2(d.conversation);
        var unread2 = document.getElementById('unreadDot2');
        if(unread2) unread2.style.display='block';
        toast('Customer replied on Ticket 2!', 'success');
        _agentReplied2 = true;
        startImpatienceTimer2();
      }, delaySec2 * 1000);
    } else {
      state2.ticket.conversation=d.conversation; renderConv2(d.conversation);
      _agentReplied2 = true;
      startImpatienceTimer2();
    }
  }).catch(function(){ti.style.display='none';btn.disabled=false;toast('Connection error.');});
}

document.getElementById('agentInput2')&&document.getElementById('agentInput2').addEventListener('keydown',function(e){if(e.ctrlKey&&e.key==='Enter')sendReply2();});

var impatienceTimer2=null;
var _agentReplied2 = false;

function startImpatienceTimer2(){
  clearImpatienceTimer2();
  // Check if agent has already replied
  var conv2 = (state2.ticket && state2.ticket.conversation) || [];
  _agentReplied2 = conv2.some(function(m){ return m.role === 'agent'; });
  var delay2 = _agentReplied2 ? 300000 : 180000;
  impatienceTimer2 = setTimeout(function(){
    if(!state2.ticket) return;
    var conv=state2.ticket.conversation||[];
    var last=conv[conv.length-1];
    if(!last||last.role!=='customer') return;
    var phrases=['Hello? Is anyone there?','Anyone available?','Hello?','I am still waiting...','Can someone help me?'];
    var phrase=phrases[Math.floor(Math.random()*phrases.length)];
    var now2=new Date(); var ts2=(now2.getHours()<10?'0':'')+now2.getHours()+':'+(now2.getMinutes()<10?'0':'')+now2.getMinutes();
    conv.push({role:'customer',content:phrase,ts:ts2}); state2.ticket.conversation=conv; renderConv2(conv);
    if (!document.getElementById('topTab2').classList.contains('active')) {
        document.getElementById('unreadDot2').style.display = 'block';
    }
  }, delay2);
}
function clearImpatienceTimer2(){if(impatienceTimer2){clearTimeout(impatienceTimer2);impatienceTimer2=null;}}

function closeTicket2(){
  if(!state2.ticket)return;
  var conv=state2.ticket.conversation||[];
  if(!conv.find(function(m){return m.role==='agent';})){toast('Send at least one reply first.');return;}
  if(!confirm('Close ticket 2 and continue?'))return;
  var btn=document.getElementById('closeTicketBtn2');
  btn.textContent='Closing...'; btn.disabled=true;
  document.getElementById('sendBtn2').disabled=true;
  fetch('/api/?api=close_ticket',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({ticket_id:state2.ticket.id})})
  .then(r=>r.json()).then(d=>{
    if(!d.ok){btn.disabled=false;btn.textContent='Close';document.getElementById('sendBtn2').disabled=false;toast('Error: '+d.error);return;}
    if(d.evaluation_disabled){
      state._t2closed = true;
      continueAfterCloseWithoutEval(2, d);
      return;
    }
    state2.scores=d.evaluation.score||0;
    state.scores.push(d.evaluation.score||0);
    state.evaluations.push({ticket:state2.ticket,evaluation:d.evaluation});
    state._t2closed = true;

    document.getElementById('topTab2').style.display = 'none';

    // If ticket 1 was already closed, this is the last eval → show final results
    // If ticket 1 is still open, agent needs to go back and finish it
    var t1AlreadyClosed = state._t1closed || d.session_complete;
    showEvaluation(d.evaluation, state2.ticket, t1AlreadyClosed);
  }).catch(function(e){btn.disabled=false;btn.textContent='Close';document.getElementById('sendBtn2').disabled=false;toast('Error: '+e.message);});
}

// ═══════════════════════════════════════════════════════════════
// GENERIC TICKET HANDLER — tickets 3 and 4
// ═══════════════════════════════════════════════════════════════
var stateN = {}; // stateN[3], stateN[4]

function loadExtraTickets(sessionId) {
  // Load all extra tickets (3, 4) based on maxTickets
  for(var idx=3; idx<=state.maxTickets; idx++){
    (function(i){
      fetch('/api/?api=generate_ticket',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({session_id:sessionId,ticket_index:i})})
      .then(function(r){return r.json();})
      .then(function(d){
        if(!d.ok)return;
        stateN[i]={ticket:d.ticket,activeTab:'message',impTimer:null};
        renderConvN(i, d.ticket.conversation);
        var hdr=document.getElementById('hdrTitle'+i);
        if(hdr) hdr.textContent=d.ticket.topic.split(' ').slice(0,4).join(' ')+'…';
        var tab=document.getElementById('topTab'+i);
        if(tab){ tab.style.display='flex'; }
        var dot=document.getElementById('unreadDot'+i);
        if(dot) dot.style.display='block';
        startImpatienceTimerN(i);
      }).catch(function(){});
    })(idx);
  }
}

function renderConvN(n, conv){
  conv = normalizeConversationRolesForDisplay(conv);
  var c=document.getElementById('chatMsgs'+n); if(!c)return;
  c.innerHTML='';
  var sep=document.createElement('div'); sep.className='date-sep'; sep.textContent='Today'; c.appendChild(sep);
  var nt=stateN[n];
  var custName=nt&&nt.ticket?nt.ticket.customer_name:'Customer';
  var shownAssist=false;
  (conv||[]).forEach(function(m){
    if(m.role==='customer'){
      var wrap=document.createElement('div'); wrap.className='msg-customer-wrap';
      var lbl=document.createElement('div'); lbl.className='cust-sender-label'; lbl.textContent=custName; wrap.appendChild(lbl);
      var bubble=document.createElement('div'); bubble.className='msg-customer-bubble';
      var isAr=/[؀-ۿ]/.test(m.content);
      bubble.style.direction=isAr?'rtl':'ltr'; bubble.style.textAlign=isAr?'right':'left';
      bubble.textContent=m.content; wrap.appendChild(bubble);
      var ts=document.createElement('div'); ts.className='msg-ts'; ts.textContent=m.ts||''; wrap.appendChild(ts);
      c.appendChild(wrap);
      if(!shownAssist){
        shownAssist=true;
        var aw=document.createElement('div'); aw.className='assistant-wrap';
        var an=document.createElement('div'); an.className='assistant-name'; an.textContent='Tabby_assistant'; aw.appendChild(an);
        var ab=document.createElement('div'); ab.className='assistant-bubble';
        ab.style.direction='rtl'; ab.style.textAlign='right';
        ab.textContent='مرحباً، سعيد بخدمتك في درشة تابي. كيف يمكننا مساعدتك اليوم؟'; aw.appendChild(ab);
        c.appendChild(aw);
        var sl=document.createElement('div'); sl.className='sys-line';
        sl.innerHTML='Assigned to <span class="hl"><span class="agent-email-display"></span></span> by helpdesk_service';
        c.appendChild(sl);
      }
    } else if(m.role==='agent'){
      var wrap=document.createElement('div'); wrap.className='msg-agent-wrap';
      var lbl=document.createElement('div'); lbl.className='agent-sender-label'; lbl.textContent=window._agentEmail||''; wrap.appendChild(lbl);
      var bubble=document.createElement('div'); bubble.className='msg-agent-bubble';
      var isAr=/[؀-ۿ]/.test(m.content);
      bubble.style.direction=isAr?'rtl':'ltr'; bubble.style.textAlign=isAr?'right':'left';
      bubble.textContent=m.content; wrap.appendChild(bubble);
      var ts=document.createElement('div'); ts.className='msg-ts'; ts.style.textAlign='right'; ts.textContent=m.ts||''; wrap.appendChild(ts);
      c.appendChild(wrap);
    }
  });
  c.scrollTop=c.scrollHeight;
}

function switchTabN(n, tab){
  var nt=stateN[n]; if(!nt) return;
  nt.activeTab=tab;
  var msg=document.getElementById('tabMessage'+n);
  var note=document.getElementById('tabNote'+n);
  var inp=document.getElementById('agentInput'+n);
  var hint=document.getElementById('noteHint'+n);
  if(tab==='message'){
    if(msg) msg.classList.add('active'); if(note) note.classList.remove('active');
    if(inp){ var isAr=nt.ticket&&/[؀-ۿ]/.test(nt.ticket.customer_name||''); inp.style.direction=isAr?'rtl':'ltr'; inp.style.textAlign=isAr?'right':'left'; }
    if(hint) hint.classList.remove('show');
  } else {
    if(note) note.classList.add('active'); if(msg) msg.classList.remove('active');
    if(hint) hint.classList.add('show');
  }
}

function sendReplyN(n){
  var nt=stateN[n]; if(!nt||!nt.ticket) return;
  var inp=document.getElementById('agentInput'+n);
  var msg=inp?inp.value.trim():''; if(!msg) return;

  if(nt.activeTab==='note'){
    var now=new Date(); var ts=(now.getHours()<10?'0':'')+now.getHours()+':'+(now.getMinutes()<10?'0':'')+now.getMinutes();
    inp.value='';
    var c=document.getElementById('chatMsgs'+n);
    var noteEl=document.createElement('div');
    noteEl.style.cssText='background:#fefce8;border:1px solid #fef08a;border-radius:6px;padding:8px 12px;font-size:12px;color:#92400e;margin-bottom:10px;direction:ltr';
    noteEl.innerHTML='<div style="font-size:10px;font-weight:700;margin-bottom:3px">📝 Internal Note</div>'+escHtml(msg)+'<div style="font-size:10px;color:#d97706;margin-top:3px">'+ts+'</div>';
    if(c){c.appendChild(noteEl);c.scrollTop=c.scrollHeight;}
    toast('📝 Note saved'); return;
  }

  var btn=document.getElementById('sendBtn'+n);
  var ti=document.getElementById('typing'+n);
  var conv=nt.ticket.conversation||[];
  var now=new Date(); var ts=(now.getHours()<10?'0':'')+now.getHours()+':'+(now.getMinutes()<10?'0':'')+now.getMinutes();
  conv.push({role:'agent',content:msg,ts:ts});
  renderConvN(n,conv);
  nt.ticket.conversation=conv;
  inp.value='';
  if(btn) btn.disabled=true;
  if(ti) ti.style.display='flex';
  if(nt.impTimer){clearTimeout(nt.impTimer);clearInterval(nt.impTimer);nt.impTimer=null;}

  fetch('/api/?api=agent_reply',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({ticket_id:nt.ticket.id,message:msg})})
  .then(function(r){return r.json();})
  .then(function(d){
    if(ti) ti.style.display='none';
    if(btn) btn.disabled=false;
    if(!d.ok){toast('Error: '+d.error);return;}
    d.conversation = markLatestApiReplyAsCustomer(d.conversation, msg);
    if(d.pending_delay&&d.pending_delay>0){
      nt.ticket.conversation=d.conversation.slice(0,-1);
      renderConvN(n,nt.ticket.conversation);
      var delaySec=Math.min(d.pending_delay,540);
      toast('Customer is looking for information — ~'+Math.round(delaySec/60)+' min delay.','info',6000);
      setTimeout(function(){
        nt.ticket.conversation=d.conversation;
        renderConvN(n,d.conversation);
        var dot=document.getElementById('unreadDot'+n);
        if(dot&&!document.getElementById('chatPanel'+n).classList.contains('active')) dot.style.display='block';
        toast('Customer replied on Ticket '+n+'!','success');
        startImpatienceTimerN(n);
      },delaySec*1000);
    } else {
      nt.ticket.conversation=d.conversation;
      renderConvN(n,d.conversation);
      startImpatienceTimerN(n);
    }
  })
  .catch(function(){if(ti)ti.style.display='none';if(btn)btn.disabled=false;toast('Connection error.');});
}

function closeTicketN(n){
  var nt=stateN[n]; if(!nt||!nt.ticket) return;
  var conv=nt.ticket.conversation||[];
  if(!conv.find(function(m){return m.role==='agent';})){toast('Send at least one reply first.');return;}
  if(!confirm('Close ticket '+n+' and continue?'))return;
  var btn=document.getElementById('closeTicketBtn'+n);
  if(btn){btn.textContent='Closing...';btn.disabled=true;}
  var sBtn=document.getElementById('sendBtn'+n);
  if(sBtn) sBtn.disabled=true;
  if(nt.impTimer){clearTimeout(nt.impTimer);clearInterval(nt.impTimer);nt.impTimer=null;}

  fetch('/api/?api=close_ticket',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({ticket_id:nt.ticket.id})})
  .then(function(r){return r.json();})
  .then(function(d){
    if(!d.ok){
      if(btn){btn.disabled=false;btn.textContent='Close';}
      if(sBtn) sBtn.disabled=false;
      toast('Error: '+d.error);return;
    }
    if(d.evaluation_disabled){
      continueAfterCloseWithoutEval(n, d);
      return;
    }
    state.ticketsDone=d.tickets_done;
    state.scores.push(d.evaluation.score||0);
    state.evaluations.push({ticket:nt.ticket,evaluation:d.evaluation});
    var tab=document.getElementById('topTab'+n);
    if(tab) tab.style.display='none';
    // Check if session complete
    var allClosed = (state._t1closed||state.maxTickets<1)
      && (state._t2closed||state.maxTickets<2)
      && (state.maxTickets<3||stateN[3]===undefined||d.session_complete)
      && (state.maxTickets<4||stateN[4]===undefined||d.session_complete);
    showEvaluation(d.evaluation, nt.ticket, d.session_complete||allClosed);
  })
  .catch(function(e){
    if(btn){btn.disabled=false;btn.textContent='Close';}
    if(sBtn) sBtn.disabled=false;
    toast('Error: '+e.message);
  });
}

function startImpatienceTimerN(n){
  var nt=stateN[n]; if(!nt||!nt.ticket) return;
  if(nt.impTimer){clearTimeout(nt.impTimer);clearInterval(nt.impTimer);}
  var conv=nt.ticket.conversation||[];
  var hasReply=conv.some(function(m){return m.role==='agent';});
  var delay=hasReply?300000:180000;
  nt.impTimer=setTimeout(function(){
    if(!nt.ticket)return;
    var c2=nt.ticket.conversation||[];
    var last=c2[c2.length-1];
    if(!last||last.role!=='customer')return;
    fetch('/api/?api=customer_impatient',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ticket_id:nt.ticket.id})})
    .then(function(r){return r.json();})
    .then(function(d){
      if(d.ok){
        nt.ticket.conversation=d.conversation;
        renderConvN(n,d.conversation);
        var dot=document.getElementById('unreadDot'+n);
        if(dot&&!document.getElementById('chatPanel'+n).classList.contains('active')) dot.style.display='block';
      }
    }).catch(function(){});
  },delay);
}


// ═══ ADMIN ═══

// _maybeInjectOrderReference — DISABLED.
// Previously overwrote the customer's first message with a randomly generated
// order reference that didn't match the server-seeded order data, causing the
// customer to mention orders the agent couldn't see in the product tab.
// Order context is now set server-side in generate_ticket and passed via
// ticket.order_seed — the AI customer's opening message already references
// the correct merchant/amount that appears in the product tab.
function _maybeInjectOrderReference(ticketIdx) { /* intentionally disabled */ }




// ═══ MERCHANT DASHBOARD ══════════════════════════════════════
window._merchantStore = {}; // keyed by orderNum

function _storeMerchantOrd(ord) {
  // Called from generateOrderCards after building each order
  if (ord && ord.orderNum) window._merchantStore[ord.orderNum] = ord;
}

function _openMerchant(orderNum) {
  var ord = window._merchantStore[orderNum];
  if (!ord) { toast('Order data not available'); return; }
  var _agentEmail = window._agentEmail || '';
  var _activeIdx = window._activeTicketIndex || 1;
  var _activeTk  = _activeIdx === 2 ? (window.state2 && window.state2.ticket) : (window.state && window.state.currentTicket);
  var _custName  = (_activeTk && _activeTk.customer_name) || '';
  var _pd        = window._lastPersonalData || {};
  var p = new URLSearchParams({
    orderNum:   ord.orderNum,
    orderId:    ord.id || '',
    merchant:   (ord.m && ord.m.name) || '',
    amount:     ord.tot || '0.00',
    status:     ord.status || '',
    pDate:      ord.pDate || '',
    inst:       ord.inst || '0.00',
    paid:       ord.paidSegments || 0,
    hist:       ord.hist || 0,
    payments:   JSON.stringify(ord.payments || []),
    agentEmail: _agentEmail,
    custName:   _custName,
    custPhone:  _pd.fPhone || '',
    custEmail:  _pd.fEmail || '',
  });
  window.open('merchant.php?' + p.toString(), '_blank');
}

// old merchant fn replaced═══════════════════════════════════

// ═══ TICKET STATUS (Resolved / Pending / Hold) ═══════════════

var _ticketPendingTimers = {1: null, 2: null};

function openStatusMenu(e, tabIdx) {
  e.stopPropagation();
  e.preventDefault();
  var menu = document.getElementById('statusMenu' + tabIdx);
  var chevron = document.getElementById('tabChevron' + tabIdx);
  // Close other menus
  [1,2].forEach(function(i){ if(i!==tabIdx){ var m=document.getElementById('statusMenu'+i); if(m) m.classList.remove('open'); }});
  // Position the menu below the chevron
  var rect = chevron.getBoundingClientRect();
  menu.style.top  = (rect.bottom + 4) + 'px';
  menu.style.left = rect.left + 'px';
  menu.classList.toggle('open');
}

// Close menus when clicking elsewhere
document.addEventListener('click', function(e) {
  [1,2].forEach(function(i){
    var menu = document.getElementById('statusMenu'+i);
    var chev = document.getElementById('tabChevron'+i);
    if(menu && chev && !chev.contains(e.target) && !menu.contains(e.target)) {
      menu.classList.remove('open');
    }
  });
});

function setTicketStatus(tabIdx, status) {
  var menu = document.getElementById('statusMenu' + tabIdx);
  var tab  = document.getElementById('topTab' + tabIdx);
  if(menu) menu.classList.remove('open');

  if (status === 'resolved') {
    if (tabIdx === 1) closeTicket(); else closeTicket2();

  } else if (status === 'pending') {
    // Clear any existing pending timer for this ticket
    if (_ticketPendingTimers[tabIdx]) {
      clearTimeout(_ticketPendingTimers[tabIdx]);
      _ticketPendingTimers[tabIdx] = null;
    }
    // Also cancel any pending reply reveal timer
    if (tabIdx === 1 && state._pendingRevealTimer1) {
      clearTimeout(state._pendingRevealTimer1);
      state._pendingRevealTimer1 = null;
    }
    if (tabIdx === 2 && state2._pendingRevealTimer) {
      clearTimeout(state2._pendingRevealTimer);
      state2._pendingRevealTimer = null;
    }

    // Stop the impatience timer — customer is "away"
    if (tabIdx === 1) clearImpatienceTimer(); else clearImpatienceTimer2();

    // HIDE the tab completely
    if(tab) tab.style.display = 'none';

    // Switch to the other ticket if it's open, otherwise show ticketView with no active tab
    var otherIdx = tabIdx === 1 ? 2 : 1;
    var otherTab = document.getElementById('topTab' + otherIdx);
    if (otherTab && otherTab.style.display !== 'none') {
      switchTicketTab(otherIdx);
    }

    // Customer reply delay: 1–4 minutes (random, realistic)
    var delayMs = Math.floor(Math.random() * 3 + 1) * 60000;
    toast('Ticket ' + tabIdx + ' pending — customer will reply in ~' + Math.round(delayMs/60000) + ' min');

    _ticketPendingTimers[tabIdx] = setTimeout(function() {
      _resumeFromPending(tabIdx);
    }, delayMs);
  }
}

function _resumeFromPending(tabIdx) {
  _ticketPendingTimers[tabIdx] = null;
  var tab      = document.getElementById('topTab' + tabIdx);
  var statusEl = document.getElementById('tabStatus' + tabIdx);
  var unreadDot= document.getElementById('unreadDot' + tabIdx);

  // Show the tab again with red notification dot
  if(tab) { tab.style.display = 'flex'; tab.classList.remove('pending'); }
  if(statusEl) statusEl.textContent = 'Opened';
  if(unreadDot) unreadDot.style.display = 'block';

  // Add customer reply to the conversation
  var now = new Date();
  var ts = (now.getHours()<10?'0':'') + now.getHours() + ':' + (now.getMinutes()<10?'0':'') + now.getMinutes();
  var arMsgs = [
    'هلا، رجعت. في أي تحديث؟',
    'مرحبا، أبي أعرف وش صار في موضوعي.',
    'السلام، رجعت. هل في جديد؟',
    'هلا، تأخرت شوي. وش الأخبار؟',
    'أهلاً، قدرت أرد الحين. في أي تطور؟'
  ];
  var enMsgs = [
    "Hi, I'm back. Any updates on my issue?",
    "Hello, just checking in. Any news?",
    "I'm back now, what's the status?",
    "Sorry for the wait. Any update?",
    "Hi again, were you able to look into it?"
  ];

  var msg = tabIdx === 1
    ? arMsgs[Math.floor(Math.random() * arMsgs.length)]
    : enMsgs[Math.floor(Math.random() * enMsgs.length)];

  if (tabIdx === 1 && window.state && window.state.currentTicket) {
    var conv = window.state.currentTicket.conversation || [];
    conv.push({role:'customer', content:msg, ts:ts});
    window.state.currentTicket.conversation = conv;
    if (typeof renderConv === 'function') renderConv(conv);
    // Restart impatience timer now that customer replied
    startImpatienceTimer();
  } else if (tabIdx === 2 && window.state2 && window.state2.ticket) {
    var conv2 = window.state2.ticket.conversation || [];
    conv2.push({role:'customer', content:msg, ts:ts});
    window.state2.ticket.conversation = conv2;
    if (typeof renderConv2 === 'function') renderConv2(conv2);
    startImpatienceTimer2();
  }

  toast('Customer replied on Ticket ' + tabIdx + '!', 'success');
}

// ═══ UTILITIES ═══
function switchDetailsTab(tab, btn){
  // Only hide tabs within the details panel
  var dp = document.querySelector('.details-panel');
  if (dp) {
    dp.querySelectorAll('.tab-content').forEach(function(el){
      el.classList.remove('active');
      el.style.display='none';
    });
  }
  document.querySelectorAll('.details-top-tab').forEach(function(el){el.classList.remove('active');});
  
  var tc=document.getElementById('tab-'+tab);
  if(tc){
    tc.classList.add('active');
    if(tc.classList.contains('prod-detail-tab')){
      tc.style.display='flex';
      tc.style.flexDirection='column';
      tc.style.height='100%';
      tc.style.flex='1';
      tc.style.overflow='hidden';
    } else if(tab==='events'||tab==='personal'){
      tc.style.display='flex';
      tc.style.flexDirection='row';
      tc.style.overflow='hidden';
      tc.style.height='100%';
      tc.style.flex='1';
    } else if(tab==='hints'){
      tc.style.display='flex';
      tc.style.flexDirection='column';
      tc.style.overflow='hidden';
      tc.style.height='100%';
      tc.style.flex='1';
    } else {
      tc.style.display='flex';
      tc.style.flexDirection=(tab==='details'||tab==='details2'||tab.indexOf('prod-')===0)?'row':'column';
      tc.style.overflow='hidden';
      tc.style.height='100%';
      tc.style.flex='1';
    }
  }
  if(btn) btn.classList.add('active');
}

// ─────────────────────────────────────────────────────────────────────────
// Section 2: _buildPersonalData
// ─────────────────────────────────────────────────────────────────────────
function _buildPersonalData(customerName, ticketId) {
  var rawN = (customerName || '').trim();
  var cleanN = rawN.includes('@') ? rawN.split('@')[0].replace(/\./g,' ').trim() : rawN;
  var upper = cleanN.toUpperCase() || 'CUSTOMER';

  // Gender detection from Arabic & English female name pools
  var femaleNamesAr = ['نورة','سارة','ليلى','ريم','منى','دانة','هيا','فاطمة','أميرة','رهف','غلا','جواهر','لجين','شهد','مها'];
  var femaleNamesEn = ['Noura','Sara','Reem','Dana','Haya','Fatima','Amira','Lujain','Nora','Sarah','Layla','Mona','Ghala','Shahad','Maha'];
  var firstName = cleanN.split(' ')[0];
  var isFemale = femaleNamesAr.indexOf(firstName) !== -1 || femaleNamesEn.indexOf(firstName) !== -1;
  // Also check if any arabic female name is a substring of the first word
  if (!isFemale) {
    for (var _fi = 0; _fi < femaleNamesAr.length; _fi++) {
      if (firstName.indexOf(femaleNamesAr[_fi]) !== -1) { isFemale = true; break; }
    }
  }
  var gender = isFemale ? 'Female' : 'Male';

  // Seeded random based on ticket ID for stability
  var nameHash = upper.split('').reduce(function(a,c){return a+c.charCodeAt(0);}, 0);
  var seed = ticketId
    ? (Math.abs(parseInt(ticketId) * 1000003 + nameHash) % 2147483647 || 1)
    : (nameHash % 2147483647 || 1);
  function sr() { seed = (seed * 16807 + 7) % 2147483647; return (seed - 1) / 2147483646; }

  // Phone — unique per ticket
  var phoneNums = [
    '+966501234567','+966512345678','+966523456789','+966534567890',
    '+966545678901','+966556789012','+966567890123','+966578901234',
    '+966589012345','+966590123456','+966551111222','+966552222333',
    '+966553333444','+966554444555','+966555555666'
  ];
  var fPhone = phoneNums[Math.floor(sr() * phoneNums.length)];

  // Email — based on name + seed
  var emailDomains = ['gmail.com','hotmail.com','icloud.com','outlook.com','yahoo.com'];
  var namePart = cleanN.toLowerCase().replace(/\s+/g,'.').replace(/[^a-z.]/g,'').slice(0,12) || 'user';
  var fEmail = namePart + Math.floor(sr()*90+10) + '@' + emailDomains[Math.floor(sr()*emailDomains.length)];

  // National ID — 1=Saudi, 2=expat (Eslam Badwy is Egyptian)
  var isExpat = (cleanN === 'Eslam Badwy' || cleanN === 'eslam badwy');
  var fId = (isExpat ? '2' : '1') + Math.floor(sr()*100000000 + 100000000).toString().slice(0,9);

  // DOB — age between 20 and 45
  var dob_year = new Date().getFullYear() - Math.floor(sr()*25 + 20);
  var dob_months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var dob_month = dob_months[Math.floor(sr()*12)];
  var dob_day = Math.floor(sr()*28 + 1);
  var fDob = dob_month + ' ' + dob_day + ', ' + dob_year;

  // ID expiry — 5 to 10 years from now
  var exp_year = new Date().getFullYear() + Math.floor(sr()*5 + 5);
  var exp_months = dob_months;
  var fIdExpiry = exp_months[Math.floor(sr()*12)] + ' ' + Math.floor(sr()*28+1) + ', ' + exp_year;

  // Customer ID (short masked)
  var fCustId = '...' + Math.floor(sr()*90000+10000);

  // Card numbers — unique 4-digit endings
  var allLast4 = ['1234','5678','9012','3456','7890','2345','6789','0123','4567','8901',
                  '1111','2222','3333','4444','5555','6666','7777','8888','9999','0000'];
  var card1 = allLast4[Math.floor(sr()*allLast4.length)];
  var card2 = allLast4[Math.floor(sr()*allLast4.length)];
  var card3 = allLast4[Math.floor(sr()*allLast4.length)];
  // Ensure uniqueness
  while (card2 === card1) card2 = allLast4[Math.floor(sr()*allLast4.length)];
  while (card3 === card1 || card3 === card2) card3 = allLast4[Math.floor(sr()*allLast4.length)];

  var exp1 = (Math.floor(sr()*12)+1).toString().padStart(2,'0') + '/' + (new Date().getFullYear()-2000+Math.floor(sr()*5+2));
  var exp2 = (Math.floor(sr()*12)+1).toString().padStart(2,'0') + '/' + (new Date().getFullYear()-2000+Math.floor(sr()*5+2));
  var exp3 = (Math.floor(sr()*12)+1).toString().padStart(2,'0') + '/' + (new Date().getFullYear()-2000+Math.floor(sr()*5+2));

  // Registration date
  var reg_year = new Date().getFullYear() - Math.floor(sr()*3+1);
  var fRegDate = dob_months[Math.floor(sr()*12)] + ' ' + Math.floor(sr()*27+1) + ', ' + reg_year;

  return {
    rawN: rawN, cleanN: cleanN, upper: upper,
    isFemale: isFemale, gender: gender,
    fPhone: fPhone, fEmail: fEmail, fId: fId, fCustId: fCustId,
    fDob: fDob, fIdExpiry: fIdExpiry, fRegDate: fRegDate,
    cards: [{last4:card1,exp:exp1,isDefault:true},{last4:card2,exp:exp2,isDefault:false},{last4:card3,exp:exp3,isDefault:false}]
  };
}

// ─────────────────────────────────────────────────────────────────────────
// Section 3: _collBox, _payMethod
// ─────────────────────────────────────────────────────────────────────────
function _collBox(val,lbl,isDanger){
  return '<div style="background:var(--tui-chrome-50);border:1px solid var(--line);border-radius:8px;padding:14px;text-align:center">'+
    '<div style="font-size:16px;font-weight:700;color:'+(isDanger?'#dc2626':'var(--text-major)')+';font-family:monospace">'+val+'</div>'+
    '<div style="font-size:10px;color:var(--tui-chrome-400);margin-top:4px">'+lbl+'</div>'+
  '</div>';
}

function _payMethod(last4,expires,isDefault){
  return '<div style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--gray-100)">'+
    '<div style="display:grid;grid-template-columns:repeat(4,6px);gap:1px;padding:4px">'+
      [0,1,2,3].map(function(){return '<div style="display:flex;flex-direction:column;gap:1px">'+
        [0,1,2,3].map(function(){return '<div style="width:6px;height:4px;background:var(--gray-300);border-radius:1px"></div>';}).join('')+
      '</div>';}).join('')+
    '</div>'+
    '<div style="flex:1">'+
      '<div style="font-size:12px;font-weight:600;color:var(--tui-chrome-800)">\u2022\u2022\u2022\u2022 '+last4+'</div>'+
      '<div style="font-size:11px;color:var(--tui-chrome-400);margin-top:2px">Expires '+expires+'</div>'+
    '</div>'+
    (isDefault?'<span style="background:var(--tui-chrome-50);color:var(--tui-chrome-700);font-size:10px;font-weight:600;padding:2px 8px;border-radius:4px">DEFAULT</span>':'')+
  '</div>';
}

// ─────────────────────────────────────────────────────────────────────────
// Section 4: _renderScenarioHints, _updateHints, toggleHintSection
// ─────────────────────────────────────────────────────────────────────────
function _renderScenarioHints(topic) {
  var listEl = document.getElementById('hintsList');
  var lblEl  = document.getElementById('hintTopicLabel');
  var barEl  = document.getElementById('hintsQaBar');
  if (!listEl) return;
  var tl = String(topic || '').toLowerCase();
  var isBlocked   = /block/.test(tl);
  var isRejection = /reject|not approv|declin|checkout/.test(tl) && !isBlocked;
  var label = isBlocked ? 'Account Blocked' : isRejection ? 'Order Rejection' : (topic || 'Active case');
  if (lblEl) lblEl.textContent = label;
  if (barEl) barEl.innerHTML =
    '<span style="font-size:12px;font-weight:700;color:#0f172a">' + label + '</span>' +
    '<span style="font-size:11px;color:#64748b;margin-left:8px">Follow the 4-step framework for every case.</span>';
  var investigateItems = isBlocked
    ? ['Check the Events tab — look for a REJECTION event.', 'Check Personal Info: historical overdue days.', 'Account status confirms the block reason.']
    : ['Check the Events tab — find the REJECTION event.', 'Note the rejection reason shown in the event details.', 'Check Personal Info: collections and overdue days.'];
  var routeItems = isBlocked
    ? ['Search HelpJuice for: Account Blocked.', 'Find the actionable vs. non-actionable section.', 'Draft guidance based on the block reason.']
    : ['Search HelpJuice for: BNPL Rejections.', 'Find the actionable vs. non-actionable section.', 'Draft guidance based on the rejection reason.'];
  function _esc(v) { var d = document.createElement('div'); d.textContent = String(v == null ? '' : v); return d.innerHTML; }
  function _card(num, title, bullets) {
    return '<div style="border:1px solid #e2e8f0;border-radius:12px;background:#fff;padding:18px 20px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px">' +
      '<div style="display:flex;align-items:center;gap:10px">' +
        '<span style="display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;background:#0f172a;color:#fff;font-size:12px;font-weight:900;flex-shrink:0">' + num + '</span>' +
        '<span style="font-size:13.5px;font-weight:900;color:#0f172a">' + _esc(title) + '</span>' +
      '</div>' +
      '<ul style="margin:0;padding:0 0 0 14px;list-style:disc;color:#475569;font-size:12.5px;line-height:1.7">' +
        bullets.map(function(b) { return '<li>' + _esc(b) + '</li>'; }).join('') +
      '</ul>' +
    '</div>';
  }
  listEl.innerHTML =
    '<div data-scenario-hints="1" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px;height:100%;overflow:auto;background:#f8fafc;box-sizing:border-box">' +
      _card('1', 'Frame the Issue', ["What is the customer's surface issue?", 'What is their real need?', 'Is this emotional or informational?']) +
      _card('2', 'Investigate', investigateItems) +
      _card('3', 'Route — find it in HJ', routeItems) +
      _card('4', 'Transfer the confidence', ['How do you confirm the customer understands next steps?', 'How do you ensure they feel reassured before closing?']) +
    '</div>';
}
function _updateHints(topic) { _renderScenarioHints(topic); }

function toggleHintSection(id){
  var el = document.getElementById(id);
  var si = id.replace('hs-','');
  var chev = document.getElementById('hs-chev-'+si);
  if(!el) return;
  var isOpen = el.style.display !== 'none';
  el.style.display = isOpen ? 'none' : 'block';
  if(chev) chev.textContent = isOpen ? '▼' : '▲';
}

// ─────────────────────────────────────────────────────────────────────────
// Section 5: generateSummary ... keydown handler
// ─────────────────────────────────────────────────────────────────────────
function generateSummary(ticketIdx){
  var ticket = ticketIdx === 2
    ? (window.state2 && window.state2.ticket)
    : (window.state && window.state.currentTicket);
  if(!ticket) return;

  var conv = ticket.conversation || [];
  if(conv.length < 2){ toast('Not enough conversation to summarize yet.'); return; }

  var btn = ticketIdx === 2
    ? document.querySelector('#chatPanel2 .chat-left-icon[onclick*="generateSummary"]')
    : document.querySelector('#chatPanel1 .chat-left-icon[onclick*="generateSummary"]');

  var origText = btn ? btn.textContent : '✨';
  if(btn){ btn.textContent = '⏳'; btn.disabled = true; }

  fetch('/api/?api=chat_summary', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ ticket_id: ticket.id })
  })
  .then(function(r){ return r.json(); })
  .then(function(d){
    if(btn){ btn.textContent = origText; btn.disabled = false; }
    if(!d.ok || !d.summary){ toast('Could not generate summary.'); return; }
    _insertSummaryBubble(d.summary, ticketIdx);
  })
  .catch(function(){
    if(btn){ btn.textContent = origText; btn.disabled = false; }
    toast('Summary failed — check connection.');
  });
}

function _insertSummaryBubble(text, ticketIdx){
  // Insert the summary as an internal note bubble (light pink) directly in the chat stream
  var msgsEl = document.getElementById(ticketIdx === 2 ? 'chatMsgs2' : 'chatMsgs');
  if(!msgsEl) return;

  // Remove any existing summary bubble first (only one at a time)
  var existing = msgsEl.querySelector('.summary-bubble-wrap');
  if(existing) existing.remove();

  var lines = text.split('\n').filter(function(l){ return l.trim(); });
  var linesHtml = lines.map(function(l){
    return '<div style="padding:3px 0;font-size:12px;line-height:1.55;color:#7c2d5e">'
      + escHtml(l) + '</div>';
  }).join('');

  var wrap = document.createElement('div');
  wrap.className = 'summary-bubble-wrap';
  wrap.style.cssText = 'display:flex;flex-direction:column;align-items:flex-start;margin:10px 0;';

  wrap.innerHTML =
    '<div style="font-size:10px;font-weight:600;color:#9d174d;margin-bottom:3px;letter-spacing:.03em">✨ AI Summary (internal)</div>' +
    '<div style="background:#fce7f3;border:1px solid #f9a8d4;border-radius:0 8px 8px 8px;padding:10px 13px;max-width:90%;word-break:break-word">' +
      linesHtml +
    '</div>' +
    '<div style="font-size:10px;color:var(--tui-chrome-400);margin-top:3px">Not visible to customer</div>';

  msgsEl.appendChild(wrap);
  wrap.scrollIntoView({ behavior: 'smooth', block: 'end' });
}



// Poll every 30 seconds to detect if the trainer has reset our session/tickets.
// If our session disappears, prompt the agent to reload and get fresh tickets.
(function startSessionHealthCheck(){
  setInterval(function(){
    // Only check when the agent is actively in a ticket (not on eval/complete/loading)
    if (!state.sessionId) return;
    var tv = document.getElementById('ticketView');
    if (!tv || tv.style.display === 'none') return;

    fetch('/api/?api=whoami', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'})
    .then(function(r){ return r.json(); })
    .then(function(d){
      if (!d.ok || !d.isAuth) {
        // Session expired — redirect to login
        window.location.reload();
      }
    }).catch(function(){ /* network blip — ignore */ });
  }, 30000);
})();

function toggleUserMenu(){
  var m=document.getElementById('userMenu');
  if(!m)return;
  m.style.display=m.style.display==='none'?'block':'none';
}

function doLogout(){
  fetch('/api/?api=logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  .then(function(){ window.location.href='/'; })
  .catch(function(){ window.location.href='/'; });
}
document.addEventListener('click',function(e){
  var btn=document.getElementById('userMenuBtn');
  var menu=document.getElementById('userMenu');
  if(menu&&btn&&!btn.contains(e.target)&&!menu.contains(e.target)){menu.style.display='none';}
});

function escHtml(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function toast(msg,type,dur){var t=document.getElementById('toast');t.textContent=msg;t.className='toast show'+(type?' toast-'+type:'');clearTimeout(t._tid);t._tid=setTimeout(function(){t.classList.remove('show');},dur||2500);}
function showError(msg){var l=document.getElementById('loadingState');if(l)l.innerHTML='<div style="text-align:center;padding:60px 20px"><div style="font-size:32px;margin-bottom:12px">⚠️</div><div style="font-size:14px;color:var(--tui-lipstick-500)">'+escHtml(msg)+'</div></div>';}
document.addEventListener('keydown',function(e){if(e.key==='Escape'){var m=document.getElementById('convModal');if(m)m.classList.remove('open');var m2=document.getElementById('convModalAgent');if(m2)m2.classList.remove('open');}});


// ─────────────────────────────────────────────────────────────────────────
// Section 6: Module globals
// ─────────────────────────────────────────────────────────────────────────
window._ticketOrders = {};
window._activeTicketIndex = 1;

// ── Merchant pool ────────────────────────────────────────────
var _MERCHANTS = [
  {name:"Laverne",         abbr:"L",  bg:"var(--gray-400)", fg:"#fff"},
  {name:"SHEIN",           abbr:"S",  bg:"var(--text-major)", fg:"#fff"},
  {name:"Knoz Elhekma",    abbr:"K",  bg:"#0369a1", fg:"#fff"},
  {name:"Arabian Oud",     abbr:"AO", bg:"#92400e", fg:"#fff"},
  {name:"Al Maha Optical", abbr:"M",  bg:"var(--gray-700)", fg:"#fff"},
  {name:"Amazon.sa",       abbr:"A",  bg:"#f97316", fg:"#fff"},
  {name:"Noon.com",        abbr:"N",  bg:"#d97706", fg:"#111"},
  {name:"NAMSHI",          abbr:"NS", bg:"#e11d48", fg:"#fff"},
  {name:"Sayyar",          abbr:"SY", bg:"#4b5563", fg:"#fff"},
  {name:"H&M",             abbr:"H",  bg:"#1d4ed8", fg:"#fff"},
];

function _rM(ex) {
  var p = _MERCHANTS.filter(function(m){return !ex || m.name !== ex.name;});
  return p[Math.floor(Math.random() * p.length)];
}
function _rA(a, b) { return (Math.random()*(b-a)+a).toFixed(2); }
function _rId()    { return "..." + Math.floor(Math.random()*90000+10000); }
function _rOrd()   { return Math.floor(Math.random()*900000+100000).toString(); }
function _rDate(mo) {
  var d = new Date(); d.setMonth(d.getMonth() - (mo||0));
  var mn = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return mn[d.getMonth()] + " " + d.getDate() + " '" + String(d.getFullYear()).slice(2);
}

// ─────────────────────────────────────────────────────────────────────────
// Section 7: _renderPLCards, openProductTab, closeProductTab, _buildPDT
// ─────────────────────────────────────────────────────────────────────────
// ── Render Pay Later cards (3-col grid) ──────────────────────
function _renderPLCards(ticketIdx) {
  var orders = window._ticketOrders[ticketIdx] || window._tabbyOrders || [];
  var cont   = document.getElementById("orderCardsContainer");
  if (!cont) return;

  var completed = orders.filter(function(o){ return o.status === "Paid"; }).length;
  var lbl = document.getElementById("orderCountLabel");
  if (lbl) lbl.textContent = completed + " Completed";

  var html = "";
  orders.forEach(function(ord) {
    var stCls = ord.status === "Paid" ? "paid" : ord.status === "Overdue" ? "overdue" : "topay";
    var extraCls = "";
    html += '<div class="pl-card' + extraCls + '" onclick="openProductTab(' + ord.idx + ',' + ticketIdx + ')">' +
      '<div class="pl-card-top">' +
        '<div class="pl-card-logo" style="background:' + ord.m.bg + ';color:' + ord.m.fg + '">' + escHtml(ord.m.abbr) + '</div>' +
        '<div style="min-width:0">' +
          '<div class="pl-card-merchant">' + escHtml(ord.m.name) + '</div>' +
          '<div class="pl-card-id">' + ord.id + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="pl-card-status ' + stCls + '">' + escHtml(ord.status) + '</div>' +
      '<div class="pl-card-amounts">' +
        '<div><div class="pl-card-amt-val">⃁' + ord.fullyPaid + '</div><div class="pl-card-amt-lbl">Fully paid</div></div>' +
        '<div style="text-align:right"><div class="pl-card-amt-val">⃁' + ord.tot + '</div><div class="pl-card-amt-lbl">Total amount</div></div>' +
      '</div>' +
      '<div class="pl-card-divider"></div>' +
      '<div class="pl-card-date">' + escHtml(ord.pDate) + '<br><span style="font-size:10px;color:var(--tui-chrome-400)">Purchased</span></div>' +
    '</div>';
  });
  cont.innerHTML = html;
}

// ── Open product as new TAB in the tab strip ─────────────────
function openProductTab(ordIdx, ticketIdx) {
  ticketIdx = ticketIdx || window._activeTicketIndex || 1;
  var orders = window._ticketOrders[ticketIdx] || window._tabbyOrders || [];
  var ord = orders[ordIdx];
  if (!ord) return;

  var tabId = "prod-" + ticketIdx + "-" + ordIdx;

  // If this exact tab already exists, just switch to it
  var existingBtn = document.querySelector('[data-tabid="' + tabId + '"]');
  var existingContent = document.getElementById("tab-" + tabId);
  if (existingBtn && existingContent) {
    switchDetailsTab(tabId, existingBtn);
    return;
  }

  // Remove any existing dynamic product tabs
  document.querySelectorAll(".dyn-tab").forEach(function(t) {
    var tid = t.getAttribute("data-tabid");
    var tc  = document.getElementById("tab-" + tid);
    if (tc) tc.remove();
    t.remove();
  });

  // Build content div
  var div = document.createElement("div");
  div.className = "tab-content prod-detail-tab";
  div.id = "tab-" + tabId;
  div.innerHTML = _buildPDT(ord);

  var wrapper = document.querySelector(".tab-content-wrapper");
  if (!wrapper) wrapper = document.querySelector(".details-panel");
  if (wrapper) wrapper.appendChild(div);

  // Build tab button
  var strip  = document.getElementById("detailsTopTabs");
  var addBtn = strip ? strip.querySelector(".add") : null;
  var label  = (ord.m.name.length > 10 ? ord.m.name.slice(0,10)+".." : ord.m.name) + " Pay in 4";

  var tabBtn = document.createElement("button");
  tabBtn.className = "details-top-tab dyn-tab";
  tabBtn.setAttribute("data-tabid", tabId);
  tabBtn.innerHTML = escHtml(label) +
    '<button class="dyn-tab-close" onclick="closeProductTab(\'' + tabId + '\',event)" title="Close">&#x2715;</button>';

  tabBtn.addEventListener("click", function(e) {
    if (e.target.classList.contains("dyn-tab-close")) return;
    switchDetailsTab(tabId, tabBtn);
  });

  if (addBtn)        strip.insertBefore(tabBtn, addBtn);
  else if (strip)    strip.appendChild(tabBtn);

  switchDetailsTab(tabId, tabBtn);
  // Scroll tab strip to show new tab
  if (strip) strip.scrollLeft = strip.scrollWidth;
}

function closeProductTab(tabId, e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  var tc  = document.getElementById("tab-" + tabId);
  var btn = document.querySelector('[data-tabid="' + tabId + '"]');
  if (tc)  tc.remove();
  if (btn) btn.remove();
  // Go back to products tab
  var prodBtn = document.querySelector('.details-top-tab[onclick*="products"]');
  if (prodBtn) switchDetailsTab("products", prodBtn);
}

// ── Build product detail tab HTML ────────────────────────────
function _buildPDT(ord) {
  var now = new Date();
  var lastUpd = (now.getHours()%12||12) + ":" + (now.getMinutes()<10?"0":"") + now.getMinutes() + " " + (now.getHours()<12?"AM":"PM");

  var stBadgeBg  = ord.status==="Paid" ? "#dcfce7" : ord.status==="Overdue" ? "#fee2e2" : ord.status==="Refunded" ? "#dbeafe" : "var(--gray-100)";
  var stBadgeFg  = ord.status==="Paid" ? "#16a34a" : ord.status==="Overdue" ? "#dc2626" : ord.status==="Refunded" ? "#1d4ed8" : "var(--gray-700)";

  function pBadgeCls(s){ return s==="PAID"?"paid":s==="OVERDUE"?"overdue":"pending"; }
  function pBadgeTxt(s){ return s; }

  // ── LEFT: purchase detail ──
  var left =
    '<div class="pdt-header">' +
      '<div class="pdt-logo" style="background:' + ord.m.bg + ';color:' + ord.m.fg + '">' + escHtml(ord.m.abbr) + '</div>' +
      '<div><div class="pdt-title">Pay in 4 purchase</div>' +
        '<div class="pdt-subtitle">' + escHtml(ord.m.name) + '</div>' +
      '</div>' +
      '<span class="pdt-paid-badge" style="background:' + stBadgeBg + ';color:' + stBadgeFg + '">' + escHtml(ord.status.toUpperCase()) + '</span>' +
    '</div>' +
    '<div class="pdt-section">Purchase <span class="pdt-more">\u22EF</span></div>' +
    '<div class="pdt-row"><span class="pdt-key">ID</span><span class="pdt-val mono">' + ord.id + '</span></div>' +
    '<div class="pdt-row"><span class="pdt-key">Order number</span><span class="pdt-val link" style="cursor:pointer" onclick="_openMerchant(' + "'" + ord.orderNum + "'" + ')" title="View merchant dashboard">' + escHtml(ord.orderNum) + ' ↗</span></div>' +
    '<div class="pdt-row"><span class="pdt-key">Order date</span><span class="pdt-val">' + escHtml(ord.pDate) + '</span></div>' +
    '<div class="pdt-row"><span class="pdt-key">Amount due</span><span class="pdt-val">⃁' + (ord.status==="Paid"?"0.00":ord.inst) + '</span></div>' +
    '<div class="pdt-row"><span class="pdt-key">Current overdue days</span><span class="pdt-val' + (ord.hist>0?" red":"") + '">' + ord.hist + '</span></div>' +
    '<div class="pdt-row"><span class="pdt-key">Historical overdue days</span><span class="pdt-val' + (ord.hist>0?" red":"") + '">' + ord.hist + '</span></div>' +
    '<div class="pdt-section" style="margin-top:16px">Payment plan</div>';

  var _isRef2 = /refund/i.test(String(ord.status || '') + ' ' + String(ord.merchantStatus || ''));
  ord.payments.forEach(function(p) {
    var dispAmt2  = _isRef2 ? '0.00' : p.amt;
    var dispSt2   = _isRef2 ? 'REFUNDED' : p.st;
    var dispCls2  = _isRef2 ? 'pdt-plan-badge' : 'pdt-plan-badge ' + pBadgeCls(p.st);
    var dispStyle2= _isRef2 ? 'background:#dbeafe;color:#1d4ed8' : '';
    left +=
      '<div class="pdt-plan-row">' +
        '<span class="pdt-plan-arrow">&#x203A;</span>' +
        '<div style="flex:1">' +
          '<div class="pdt-plan-date">' + escHtml(p.date) + '</div>' +
          '<span class="pdt-plan-n">' + p.n + ' of ' + p.of + '</span>' +
        '</div>' +
        '<div style="text-align:right">' +
          '<div class="pdt-plan-amt">⃁' + dispAmt2 + '</div>' +
          '<span class="' + dispCls2 + '" style="' + dispStyle2 + '">' + dispSt2 + '</span>' +
        '</div>' +
      '</div>';
  });

  var isRefunded = /refund/i.test(String(ord.status || '') + ' ' + String(ord.merchantStatus || ''));
  var refundedAmt = isRefunded ? (ord.refundAmount || ord.tot) : '0.00';
  var recItems = [
    ["Order total",                  "⃁" + ord.tot],
    ["Collection charges",           "⃁0.00"],
    ["Processing fee",               "⃁0.00"],
    ["Shipping fee",                 "⃁" + (Math.random()*18+5).toFixed(2)],
    ["Refunded to card",             "⃁" + refundedAmt],
    ["Refunded to cashback wallet",  "⃁0.00"],
    ["Deducted from purchase",       "⃁0.00"],
  ];
  left += '<div class="pdt-section" style="margin-top:16px">Receipt</div><div class="pdt-receipt-card">';
  recItems.forEach(function(r) {
    // Highlight refund row in blue when there's an actual refund amount
    var isRefundRow = (r[0] === 'Refunded to card' && isRefunded);
    var valStyle = isRefundRow ? 'color:#1d4ed8;font-weight:600' : '';
    left += '<div class="pdt-row"><span class="pdt-key">' + r[0] + '</span><span class="pdt-val" style="' + valStyle + '">' + r[1] + '</span></div>';
  });
  left +=
    '<div class="pdt-row" style="border-top:1px solid var(--line);margin-top:2px;padding-top:8px">' +
      '<span class="pdt-key" style="font-weight:600;color:var(--tui-chrome-800)">Total amount</span>' +
      '<span class="pdt-val" style="font-weight:700">⃁' + ord.tot + '</span>' +
    '</div></div>' +
    '<div class="pdt-section" style="margin-top:14px">Attachments <span class="pdt-more" style="font-size:18px;font-weight:300">+</span></div>' +
    '<div style="font-size:12px;color:var(--tui-chrome-400);padding:8px 0">No attachments</div>';

  // ── RIGHT: events timeline ──
  function tStr(minsAgo) {
    var d = new Date(new Date() - minsAgo*60000);
    return (d.getHours()%12||12) + ":" + (d.getMinutes()<10?"0":"") + d.getMinutes() + " " + (d.getHours()<12?"AM":"PM");
  }

  // Format date for right panel header  e.g. "MAY 1, 2024"
  function fmtHdr(dateStr) {
    try {
      var p = dateStr.replace(/'/g,"").split(" ");
      var mo = {Jan:"JANUARY",Feb:"FEBRUARY",Mar:"MARCH",Apr:"APRIL",May:"MAY",Jun:"JUNE",
                Jul:"JULY",Aug:"AUGUST",Sep:"SEPTEMBER",Oct:"OCTOBER",Nov:"NOVEMBER",Dec:"DECEMBER"};
      return (mo[p[0]]||p[0].toUpperCase()) + " " + p[1] + ", 20" + (p[2]||"24");
    } catch(e){ return dateStr; }
  }

  var right = '<div class="pdt-last-updated">Last updated at ' + lastUpd + '</div>';
  right += '<div class="pdt-right-date">' + fmtHdr(ord.pDate) + '</div>';

  var paidPayments = ord.payments.filter(function(p){ return p.st === "PAID"; });
  paidPayments.forEach(function(p, i) {
    right +=
      '<div class="pdt-event-row">' +
        '<div class="pdt-event-time">' + tStr(180 - i*40) + '</div>' +
        '<div class="pdt-event-body">' +
          '<div class="pdt-event-type">REPAYMENT</div>' +
          '<div class="pdt-event-desc">' + escHtml(ord.m.name) + '<br>payment ' + p.n + ' of ' + p.of + ' &nbsp; ' +
            '<span style="color:var(--tui-iris-600);font-family:monospace;font-size:10px">...' + Math.floor(Math.random()*90000+10000) + '</span>' +
            '<span style="background:var(--tabby-green-bg);color:var(--tabby-green);padding:1px 5px;border-radius:3px;font-size:9px;margin-left:3px">ID</span>' +
          '</div>' +
          '<div class="pdt-event-amt">⃁' + p.amt + '</div>' +
        '</div>' +
      '</div>';
  });
  right += '<div class="pdt-end-msg">You\'ve reached the end of this customer\'s events.</div>';

  return '<div class="pdt-layout"><div class="pdt-left">' + left + '</div><div class="pdt-right">' + right + '</div></div>';
}

// ─────────────────────────────────────────────────────────────────────────
// Section 8: window._renderDetails2
// ─────────────────────────────────────────────────────────────────────────
window._renderDetails2 = function(ticket, customerName) {
  var div = document.getElementById('tab-details2');
  if (!div) return;
  var rawN   = customerName || (window.state && window.state.customerName) || 'CUSTOMER';
  var cleanN = rawN.includes('@') ? rawN.split('@')[0].replace(/\./g,' ').trim() : rawN.trim();
  var upper  = cleanN.toUpperCase();
  var activeIdx2 = window._activeTicketIndex || 1;
  var activeT2 = activeIdx2 === 2
    ? (window.state2 && window.state2.ticket)
    : (window.state && window.state.currentTicket);
  var resolvedName2 = customerName
    || (activeT2 && activeT2.customer_name)
    || (activeIdx2 === 1 && window.state && window.state.customerName)
    || '';
  var tid2 = activeT2 ? activeT2.id : null;
  var pd2 = _buildPersonalData(resolvedName2, tid2);
  var fEmail = pd2.fEmail;
  var fPhone = pd2.fPhone;
  var fRef   = pd2.fId.replace('1','').slice(0,8) + '-' + Math.floor(Math.random()*9000+1000) + '-4ddd-b453-' + pd2.fCustId.replace('...','');
  var fCustId= pd2.fCustId;
  var now    = new Date();
  var dateStr= '14/0'+Math.floor(Math.random()*2+1)+'/'+now.getFullYear()+' '+Math.floor(Math.random()*12+8)+':'+Math.floor(Math.random()*59+10);
  function _e(s){var d=document.createElement('div');d.textContent=String(s||'');return d.innerHTML;}
  function row(k,v){return '<div style="display:flex;justify-content:space-between;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--bg-minor);font-size:12px"><span style="color:var(--tui-chrome-400);min-width:150px;flex-shrink:0">'+k+'</span><span style="color:var(--tui-chrome-800);font-weight:500;text-align:right;word-break:break-all;max-width:55%">'+v+'</span></div>';}
  function sec(t){return '<div style="display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;color:var(--tui-chrome-800);margin:16px 0 10px"><span>'+t+'</span><span style="color:var(--tui-chrome-400);font-size:14px;cursor:pointer">&#x25BE;</span></div>';}
  var leftHTML=sec('General')+
    row('Country','<span style="background:var(--tui-chrome-50);color:var(--tui-chrome-700);font-size:11px;font-weight:500;padding:2px 9px;border-radius:4px">Saudi Arabia</span>')+
    row('DeactivatedAt','<span style="color:var(--tui-chrome-400)">—</span>')+
    row('DeletedAt','<span style="color:var(--tui-chrome-400)">—</span>')+
    row('Email','<span style="color:var(--tui-iris-600)">'+fEmail+'</span>')+
    row('EmailVerifyDate','18/09/2024 22:18')+
    row('IsPasswordSet','<span style="background:var(--tui-chrome-50);color:var(--tui-chrome-700);font-size:11px;font-weight:500;padding:2px 9px;border-radius:4px">Yes</span>')+
    row('Language','ara')+
    row('Phone','<span style="color:var(--tui-iris-600)">'+fPhone+'</span>')+
    sec('System properties')+
    row('Reference ID','<span style="font-family:monospace;font-size:10px;color:var(--tui-chrome-400)">'+fRef+'</span>')+
    row('Name',_e(upper))+
    row('Owner','<span style="color:var(--tui-chrome-400)">—</span>')+
    row('Co-Owners','<span style="color:var(--tui-chrome-400)">—</span>')+
    row('Created At',dateStr)+row('Updated At',dateStr)+
    row('Assignee','<span style="color:var(--tui-chrome-400)">—</span>')+
    row('Previous assignee','<span style="color:var(--tui-chrome-400)">—</span>');
  function relCard(title,tag,status,isOld){
    var d=isOld?'28/02/2024 20:30':'09/04/2026 16:53';
    var sc=status==='Resolved'?'#16a34a':'var(--text-minor)';
    return '<div style="display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid var(--gray-100)">'+
      '<div style="width:28px;height:28px;background:var(--tui-chrome-50);border:1px solid var(--line);border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0">🎫</div>'+
      '<div style="flex:1;min-width:0"><div style="font-size:12px;font-weight:500;color:var(--tui-chrome-800);margin-bottom:3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">'+
        _e(title)+'<span style="background:var(--tui-chrome-50);color:var(--tui-chrome-700);font-size:10px;font-weight:600;padding:1px 6px;border-radius:3px">'+tag+'</span></div>'+
        '<div style="font-size:11px;color:var(--tui-chrome-400)">'+d+' &nbsp;<span style="color:'+sc+'">'+status+'</span></div></div>'+
      '<button style="background:none;border:none;cursor:pointer;color:var(--tui-chrome-400);font-size:16px;padding:0">&#x22EF;</button></div>';
  }
  var rightHTML='<div style="padding:14px 16px">'+
    '<div style="display:flex;gap:0;margin-bottom:16px">'+
      '<button style="flex:1;padding:8px;font-size:12px;font-weight:600;background:#fff;border:1px solid var(--line);border-radius:6px 0 0 6px;cursor:pointer;font-family:inherit;color:var(--tui-chrome-800)">Related</button>'+
      '<button style="flex:1;padding:8px;font-size:12px;font-weight:500;background:var(--tui-chrome-50);border:1px solid var(--line);border-left:none;border-radius:0 6px 6px 0;cursor:pointer;font-family:inherit;color:var(--tui-chrome-400)">History</button>'+
    '</div>'+
    '<div style="font-size:10px;font-weight:700;color:var(--tui-chrome-400);text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">CUSTOMER_TO_TICKET / TICKET</div>'+
    relCard('Open session chat ticket','General','Resolved',false)+
    relCard('\u0627\u0644\u0633\u0644\u0627\u0645 \u0639\u0644\u064a\u0643\u0645','General','Closed',true)+
  '</div>';
  div.innerHTML='<div style="display:flex;height:100%;overflow:hidden">'+
    '<div style="flex:1;overflow-y:auto;padding:16px 20px;border-right:1px solid var(--line)">'+leftHTML+'</div>'+
    '<div style="width:280px;flex-shrink:0;overflow-y:auto;background:#fff">'+rightHTML+'</div>'+
  '</div>';
};

// ─────────────────────────────────────────────────────────────────────────
// Section 9: _populateTicketTab + switchDetailsTab/switchTicketTab hooks
// ─────────────────────────────────────────────────────────────────────────
  function getActiveTicket() { var isT2 = document.getElementById('topTab2') && document.getElementById('topTab2').classList.contains('active'); return isT2 ? (window.state2 && window.state2.ticket) : (window.state && window.state.currentTicket); }
  window._populateTicketTab = function() {
    var dc = document.getElementById('detailsContent'); var rc = document.getElementById('relatedContent'); if (!dc) return;
    var t = getActiveTicket();
    var rawN = t ? (t.customer_name || 'Customer') : 'Customer';
    var cleanN = rawN.includes('@') ? rawN.split('@')[0].replace(/\./g,' ').trim() : rawN.trim();
    var ticketId = t ? parseInt(t.id) : 1; var h = ticketId * 777;
    for(var i=0; i<cleanN.length; i++) { h = Math.abs((h<<5)-h+cleanN.charCodeAt(i)); }
    var isAr = /[\u0600-\u06FF]/.test(cleanN);
    var asciiName = cleanN.replace(/[^\w\s]/gi, '').replace(/\s+/g, '.').toLowerCase();
    if (asciiName.length < 2) asciiName = 'user';
    var fEmail = asciiName + (h % 999) + '@gmail.com';
    function genHash(seed, len) { var chars = '0123456789abcdef'; var res = ''; for(var j=0; j<len; j++) res += chars[(seed + j * 13) % 16]; return res; }
    var objId = genHash(h, 8) + '-' + genHash(h+1, 4) + '-4207-ac26-' + genHash(h+2, 12);
    var refId = genHash(h+5, 8) + '-e77e-4f21-a9fc-' + genHash(h+6, 12);
    var queueId = genHash(h+9, 8) + '-' + genHash(h+10, 4) + '-4e8e-8e24-' + genHash(h+11, 12);
    var prevId = genHash(h+14, 8) + '-' + genHash(h+15, 4) + '-49a7-9909-' + genHash(h+16, 12);
    var d = new Date(); d.setDate(d.getDate() - (h%5));
    var dd = (d.getDate()<10?'0':'')+d.getDate(); var mm = ((d.getMonth()+1)<10?'0':'')+(d.getMonth()+1); var yy = d.getFullYear();
    var cAt = dd + '/' + mm + '/' + yy + ' ' + (10+(h%12)) + ':07';
    var uAt = dd + '/' + mm + '/' + yy + ' ' + (12+(h%10)) + ':32';
    var agentEmail = document.querySelector('.topbar-user-email') ? document.querySelector('.topbar-user-email').innerText : 'agent@tabby.sa';
    var leftHTML = '<div class="tkt-sec"><div class="tkt-sec-head"><span>General</span><span>^</span></div><div class="tkt-row"><span class="tkt-lbl">BCC</span><span class="tkt-val" style="color:var(--tui-chrome-400)">—</span></div><div class="tkt-row"><span class="tkt-lbl">Email</span><span class="tkt-val link">'+fEmail+'</span></div><div class="tkt-row"><span class="tkt-lbl">Phone</span><span class="tkt-val" style="color:var(--tui-chrome-400)">—</span></div><div class="tkt-row"><span class="tkt-lbl">Exclude from dispute Queue</span><span class="tkt-val">0</span></div></div>' +
      '<div class="tkt-sec"><div class="tkt-sec-head"><span>Escalations</span><span>v</span></div><div class="tkt-row"><span class="tkt-lbl">Escalation reason</span><span class="tkt-val" style="color:var(--tui-chrome-400)">—</span></div><div class="tkt-row"><span class="tkt-lbl">Escalated from</span><span class="tkt-val" style="color:var(--tui-chrome-400)">—</span></div><div class="tkt-row"><span class="tkt-lbl">Escalated to</span><span class="tkt-val" style="color:var(--tui-chrome-400)">—</span></div></div>' +
      '<div class="tkt-sec"><div class="tkt-sec-head"><span>System properties</span><span>^</span></div><div class="tkt-row"><span class="tkt-lbl">Object ID</span><span class="tkt-val">'+objId+'</span></div><div class="tkt-row"><span class="tkt-lbl">Reference ID</span><span class="tkt-val">'+refId+'</span></div><div class="tkt-row"><span class="tkt-lbl">Owner</span><span class="tkt-val link">'+agentEmail+'</span></div><div class="tkt-row"><span class="tkt-lbl">Created At</span><span class="tkt-val">'+cAt+'</span></div><div class="tkt-row"><span class="tkt-lbl">Updated At</span><span class="tkt-val">'+uAt+'</span></div><div class="tkt-row"><span class="tkt-lbl">Postpone Date</span><span class="tkt-val" style="color:var(--tui-chrome-400)">—</span></div><div class="tkt-row"><span class="tkt-lbl">Postpone Source Stage</span><span class="tkt-val" style="color:var(--tui-chrome-400)">—</span></div><div class="tkt-row"><span class="tkt-lbl">Queue Score</span><span class="tkt-val">0</span></div><div class="tkt-row"><span class="tkt-lbl">Queue ID</span><span class="tkt-val">'+queueId+'</span></div><div class="tkt-row"><span class="tkt-lbl">Previous Assigned ID</span><span class="tkt-val">'+prevId+'</span></div></div>';
    var rightHTML = '<div class="inner-tabs"><div class="inner-tab active">Related</div><div class="inner-tab">History</div></div><div style="font-size:10px;font-weight:700;color:var(--tui-chrome-400);margin-bottom:12px">AGENT_NEW_ASSIGNMENT / USER</div><div style="display:flex;align-items:center;gap:10px"><div style="width:36px;height:36px;background:var(--gray-300);border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:600">88</div><div><div style="font-size:13px;font-weight:500;color:var(--tui-chrome-800);margin-bottom:4px">'+agentEmail+'</div><span style="background:#16a34a;color:#fff;font-size:10px;font-weight:600;padding:2px 8px;border-radius:12px">Online</span></div></div>';
    dc.innerHTML = leftHTML; if (rc) { rc.style.background = 'var(--bg-minor)'; rc.innerHTML = rightHTML; }
  };
  if (window.switchDetailsTab) { var origDT = window.switchDetailsTab; window.switchDetailsTab = function(tab, btn) { origDT(tab, btn); if (tab === 'details' && window._populateTicketTab) window._populateTicketTab(); }; }
  if (window.switchTicketTab) { var origTT = window.switchTicketTab; window.switchTicketTab = function(tabNum) { origTT(tabNum); if (window._populateTicketTab) window._populateTicketTab(); }; }

// ─────────────────────────────────────────────────────────────────────────
// Section 10: CANONICAL generateOrderCards + helpers (from 900ms block)
// ─────────────────────────────────────────────────────────────────────────
  if (window.__tabbyTicketBindingFixesInstalled) return;
  window.__tabbyTicketBindingFixesInstalled = true;

  function intVal(value, fallback) {
    var n = parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
  }

  function html(s) {
    if (typeof escHtml === 'function') return escHtml(s);
    var d = document.createElement('div');
    d.textContent = String(s == null ? '' : s);
    return d.innerHTML;
  }

  function activeTicketIndex() {
    for (var i = 1; i <= 4; i++) {
      var tab = document.getElementById('topTab' + i);
      if (tab && tab.classList.contains('active')) return i;
    }
    return intVal(window._activeTicketIndex, 1);
  }

  function getTicket(ticketIdx) {
    ticketIdx = intVal(ticketIdx, activeTicketIndex());
    if (ticketIdx === 1) return (window.state && (window.state._ticket1 || window.state.currentTicket)) || null;
    if (ticketIdx === 2) return (window.state2 && window.state2.ticket) || null;
    return (window.stateN && window.stateN[ticketIdx] && window.stateN[ticketIdx].ticket) || null;
  }

  function cleanCustomerName(rawName) {
    var raw = String(rawName || 'Customer');
    return raw.indexOf('@') > -1 ? raw.split('@')[0].replace(/\./g, ' ').trim() : raw.trim();
  }

  function updateCustomerChrome(ticketIdx, ticket) {
    if (!ticket) return;
    var clean = cleanCustomerName(ticket.customer_name);
    var upper = (clean || 'Customer').toUpperCase();
    var shortEl = document.getElementById('custShortName');
    var related = document.getElementById('custNameRelated');
    var phone = document.getElementById('custPhoneRelated');
    if (shortEl) shortEl.textContent = upper.slice(0, 18) + (upper.length > 18 ? '..' : '');
    if (related) related.textContent = upper;

    if (typeof _buildPersonalData === 'function') {
      var pd = _buildPersonalData(ticket.customer_name, ticket.id);
      if (phone) phone.textContent = pd.fPhone;
      window._lastPersonalData = pd;
    }

    var hdr = document.getElementById('hdrTitle' + ticketIdx);
    if (hdr && ticket.topic) hdr.textContent = ticket.topic.split(' ').slice(0, 3).join(' ') + '...';

    var topicBadge = document.getElementById('topicBadge');
    if (topicBadge && ticket.topic) {
      topicBadge.textContent = ticket.topic
        .replace(/^Customer (asking|claiming|wanting|confused|upset|frustrated|disputing) /i, '')
        .split(' ')
        .slice(0, 2)
        .join(' ');
    }

    var titleId = ticketIdx === 1 ? 'chatPanelTitle' : 'chatPanelTitle' + ticketIdx;
    var title = document.getElementById(titleId);
    if (title) title.textContent = 'Open session chat ticket General';

    var sub = document.getElementById('chatPanelSub' + ticketIdx);
    if (sub) sub.textContent = 'Ticket ' + ticketIdx + ' of ' + (window.state && window.state.maxTickets || 2);
  }

  var basePopulatePersonal = window._populatePersonal;
  if (typeof basePopulatePersonal === 'function') {
    window._populatePersonal = function(ord, overrideName) {
      var ticketIdx = activeTicketIndex();
      var ticket = getTicket(ticketIdx);
      var previousTicket = window.state && window.state.currentTicket;

      if (ticket && ticketIdx !== 1 && window.state) {
        window.state.currentTicket = ticket;
      }

      try {
        return basePopulatePersonal.call(this, ord, overrideName || (ticket && ticket.customer_name));
      } finally {
        if (ticket && ticketIdx !== 1 && window.state) {
          window.state.currentTicket = previousTicket;
        }
      }
    };
  }

  var basePopulateTicketTab = window._populateTicketTab;
  if (typeof basePopulateTicketTab === 'function') {
    window._populateTicketTab = function() {
      var ticketIdx = activeTicketIndex();
      var ticket = getTicket(ticketIdx);
      var previousTicket = window.state && window.state.currentTicket;

      if (ticket && ticketIdx !== 1 && window.state) {
        window.state.currentTicket = ticket;
      }

      try {
        return basePopulateTicketTab.apply(this, arguments);
      } finally {
        if (ticket && ticketIdx !== 1 && window.state) {
          window.state.currentTicket = previousTicket;
        }
      }
    };
  }

  function ticketSeed(ticket, ticketIdx) {
    var base = intVal(ticket && ticket.id, 1000 + ticketIdx);
    return Math.abs(base * 1000003 + ticketIdx * 7919) || 1;
  }

  function rng(seed) {
    return function() {
      seed += 0x6D2B79F5;
      var t = Math.imul(seed ^ seed >>> 15, seed | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function dateText(random, minMonth, maxMonth) {
    var d = new Date();
    var offset = Math.floor(random() * (maxMonth - minMonth + 1)) + minMonth;
    d.setMonth(d.getMonth() - offset);
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  function merchantList() {
    var fallback = [
      {name:'Noon', abbr:'N', bg:'#fecd00', fg:'#111'},
      {name:'SHEIN', abbr:'S', bg:'#111827', fg:'#fff'},
      {name:'Temu', abbr:'T', bg:'#f97316', fg:'#fff'},
      {name:'Amazon.sa', abbr:'A', bg:'#f97316', fg:'#fff'},
      {name:'Laverne', abbr:'L', bg:'#9ca3af', fg:'#fff'},
      {name:'Ygym', abbr:'Y', bg:'#10b981', fg:'#fff'},
      {name:'MAX', abbr:'MAX', bg:'#3b82f6', fg:'#fff'},
      {name:'Style shake', abbr:'SS', bg:'#ec4899', fg:'#fff'},
      {name:'Sayyar', abbr:'SY', bg:'#6b7280', fg:'#fff'},
      {name:'NAMSHI', abbr:'NS', bg:'#e11d48', fg:'#fff'}
    ];
    var legacy = Array.isArray(window._MERCHANTS) && window._MERCHANTS.length ? window._MERCHANTS : [];
    var merged = legacy.slice();
    fallback.forEach(function(item) {
      if (!merged.some(function(existing) { return existing.name === item.name; })) {
        merged.push(item);
      }
    });
    return merged;
  }

  function merchantByName(name, random, exceptName) {
    var list = merchantList();
    var matched = list.filter(function(m) { return m.name === name; })[0];
    if (matched) return matched;
    var pool = list.filter(function(m) { return !exceptName || m.name !== exceptName; });
    return pool[Math.floor(random() * pool.length)] || list[0];
  }

  function classifyTopic(topic) {
    var text = String(topic || '').toLowerCase();
    if (/block|account.*block|cannot.*purch|purchase.*block/.test(text)) return 'blocked';
    if (/overdue|extension|late|collection/.test(text)) return 'overdue';
    if (/refund|cancel|return/.test(text)) return 'refund';
    if (/double|duplicate|charged twice|overpaid/.test(text)) return 'double';
    if (/reject|not approv|declined|checkout/.test(text)) return 'rejection';
    if (/pay in full|pif/.test(text)) return 'pif';
    return 'general';
  }

  function statusFor(seedStatus, topicType) {
    var raw = String(seedStatus || '').toLowerCase();
    if (topicType === 'overdue' || raw === 'overdue') return 'Overdue';
    if (topicType === 'refund') return 'Refunded';
    if (topicType === 'rejection' || topicType === 'blocked' || topicType === 'double' || raw === 'open') return 'Open';
    return raw === 'paid' ? 'Paid' : 'Open';
  }

  function buildOrder(idx, merchant, amount, status, random, topicType, isProblem) {
    var total = parseFloat(amount);
    if (!Number.isFinite(total) || total <= 0) total = random() * 450 + 50;

    var inst = (total / 4).toFixed(2);
    var isClosed = status === 'Paid' || status === 'Refunded';
    var paidSegments = status === 'Overdue' ? 1 : (isClosed ? 4 : 2 + Math.floor(random() * 2));
    var hist = status === 'Overdue' || topicType === 'blocked' ? Math.floor(random() * 31 + 10) : 0;

    return {
      idx: idx,
      id: '...' + Math.floor(random() * 90000 + 10000),
      orderNum: String(Math.floor(random() * 900000 + 100000)),
      m: merchant,
      tot: total.toFixed(2),
      inst: inst,
      status: status,
      subStatus: isClosed ? 'Paid' : 'To pay',
      paidSegments: paidSegments,
      pDate: dateText(random, 1, 3),
      dDate: isClosed ? dateText(random, 1, 8) : dateText(random, -1, 0),
      isProblem: !!isProblem,
      hist: hist,
      payments: [
        {n:1, of:4, amt:inst, date:dateText(random, 3, 4), st:'PAID'},
        {n:2, of:4, amt:inst, date:dateText(random, 2, 3), st:paidSegments >= 2 ? 'PAID' : 'OVERDUE'},
        {n:3, of:4, amt:inst, date:dateText(random, 1, 2), st:paidSegments >= 3 ? 'PAID' : 'OVERDUE'},
        {n:4, of:4, amt:inst, date:dateText(random, 0, 1), st:paidSegments >= 4 ? 'PAID' : 'OVERDUE'}
      ]
    };
  }

  window.generateOrderCards = function(topic, ticketIdx, orderSeed) {
    ticketIdx = intVal(ticketIdx, activeTicketIndex());
    window._activeTicketIndex = ticketIdx;

    var ticket = getTicket(ticketIdx);
    var seedSource = Array.isArray(orderSeed) && orderSeed.length
      ? orderSeed
      : (ticket && Array.isArray(ticket.order_seed) ? ticket.order_seed : []);
    var random = rng(ticketSeed(ticket, ticketIdx));
    var topicType = classifyTopic(topic || (ticket && ticket.topic));
    window._customerIsBlocked = topicType === 'blocked';

    var firstSeed = seedSource[0] || {};
    var firstMerchant = merchantByName(firstSeed.merchant, random);
    var firstStatus = statusFor(firstSeed.status, topicType);
    var firstOrder = buildOrder(0, firstMerchant, firstSeed.amount, firstStatus, random, topicType, true);

    // Rejected/blocked purchases never appear in Products — keep refs for Events tab only
    var isRejection = topicType === 'rejection';
    var isBlocked   = topicType === 'blocked';
    if (isRejection) window._rejectedPurchaseRef = firstOrder;
    if (isBlocked)   window._blockedPurchaseRef  = firstOrder;
    var orders = (isRejection || isBlocked) ? [] : [firstOrder];

    var nextIdx = (isRejection || isBlocked) ? 0 : 1;
    // Blocked customers have no additional seed orders to show
    for (var s = 1; s < seedSource.length; s++) {
      if (isBlocked) break;
      var seedOrder = seedSource[s] || {};
      var seedMerchant = merchantByName(seedOrder.merchant, random, firstMerchant.name);
      orders.push(buildOrder(nextIdx++, seedMerchant, seedOrder.amount, statusFor(seedOrder.status || 'Paid', 'general'), random, 'general', false));
    }

    // Blocked accounts have no active orders
    if (!isBlocked) {
      var activeCount = Math.floor(random() * 2) + 1;
      for (var a = 0; a < activeCount; a++) {
        var activeMerchant = merchantByName('', random, firstMerchant.name);
        orders.push(buildOrder(nextIdx++, activeMerchant, random() * 400 + 60, 'Open', random, 'general', false));
      }
    }

    // Blocked: 0 or 1-2 closed orders at most; others: 4-8 closed
    var closedCount = isBlocked
      ? (random() < 0.5 ? 0 : (Math.floor(random() * 2) + 1))
      : (Math.floor(random() * 5) + 4);
    for (var c = 0; c < closedCount; c++) {
      var closedMerchant = merchantByName('', random, firstMerchant.name);
      orders.push(buildOrder(nextIdx++, closedMerchant, random() * 800 + 80, 'Paid', random, 'general', false));
    }

    window._ticketOrders = window._ticketOrders || {};
    orders._ticketId = ticket && ticket.id;
    orders._seededByFix = true;
    window._ticketOrders[ticketIdx] = orders;
    window._tabbyOrders = orders;
    orders.forEach(function(order) {
      if (typeof _storeMerchantOrd === 'function') _storeMerchantOrd(order);
    });

    if (typeof window.renderOrderCards === 'function') {
      window.renderOrderCards();
    } else if (typeof window._renderPLCards === 'function') {
      window._renderPLCards(ticketIdx);
    }

    // Use scenario purchase refs for Events so merchant/amount are always populated
    var evtRef = (isRejection && window._rejectedPurchaseRef) ? window._rejectedPurchaseRef
               : (isBlocked   && window._blockedPurchaseRef)  ? window._blockedPurchaseRef
               : orders[0];
    if (typeof window._populateEvents === 'function') window._populateEvents(evtRef, topic || (ticket && ticket.topic));
    if (typeof window._populatePersonal === 'function') window._populatePersonal(orders[0], ticket && ticket.customer_name);
    if (typeof window._updateHints === 'function') window._updateHints(topic || (ticket && ticket.topic), ticket && ticket.mood);
  };

  function closeDynamicProductTabs() {
    document.querySelectorAll('[data-tabid^="prod-"],[data-tab^="prod-"]').forEach(function(btn) { btn.remove(); });
    document.querySelectorAll('.tab-content[id^="tab-prod-"]').forEach(function(content) { content.remove(); });
  }

  function refreshTicketContext(ticketIdx, options) {
    ticketIdx = intVal(ticketIdx, activeTicketIndex());
    var ticket = getTicket(ticketIdx);
    if (!ticket) return;

    window._activeTicketIndex = ticketIdx;
    updateCustomerChrome(ticketIdx, ticket);

    window._ticketOrders = window._ticketOrders || {};
    var orders = window._ticketOrders[ticketIdx];
    var expectedMerchant = ticket.order_seed && ticket.order_seed[0] && ticket.order_seed[0].merchant;
    var hasSeedMismatch = expectedMerchant && orders && orders[0] && orders[0].m && orders[0].m.name !== expectedMerchant;
    var hasTicketMismatch = orders && String(orders._ticketId || '') !== String(ticket.id || '');

    if (!orders || !orders.length || hasSeedMismatch || hasTicketMismatch || !orders._seededByFix || options && options.forceGenerate) {
      window.generateOrderCards(ticket.topic, ticketIdx, ticket.order_seed || null);
      return;
    }

    window._tabbyOrders = orders;
    if (typeof window.renderOrderCards === 'function') {
      window.renderOrderCards();
    } else if (typeof window._renderPLCards === 'function') {
      window._renderPLCards(ticketIdx);
    }

    if (typeof window._populateEvents === 'function') window._populateEvents(orders[0], ticket.topic);
    if (typeof window._populatePersonal === 'function') window._populatePersonal(orders[0], ticket.customer_name);
    if (typeof window._updateHints === 'function') window._updateHints(ticket.topic, ticket.mood);
    if (typeof window._populateTicketTab === 'function') window._populateTicketTab();
  }

  window.__tabbyGetActiveTicket = function(ticketIdx) {
    return getTicket(ticketIdx);
  };
  window.__tabbyRefreshTicketContext = refreshTicketContext;

  var baseSwitchTicketTab = window.switchTicketTab;
  if (typeof baseSwitchTicketTab === 'function') {
    window.switchTicketTab = function(tabNum) {
      var result = baseSwitchTicketTab.apply(this, arguments);
      var ticketIdx = intVal(tabNum, 1);
      window._activeTicketIndex = ticketIdx;
      closeDynamicProductTabs();
      refreshTicketContext(ticketIdx);
      return result;
    };
  }

  var baseSwitchDetailsTab = window.switchDetailsTab;
  if (typeof baseSwitchDetailsTab === 'function') {
    window.switchDetailsTab = function(tab, btn) {
      var result = baseSwitchDetailsTab.apply(this, arguments);
      if (tab === 'products' || tab === 'events' || tab === 'personal' || tab === 'details' || tab === 'hints') {
        refreshTicketContext(activeTicketIndex());
      }
      return result;
    };
  }

  refreshTicketContext(activeTicketIndex());

// ─────────────────────────────────────────────────────────────────────────
// Section 11: hashString, refundMeta, _populateEvents CANONICAL (from 1100ms)
// ─────────────────────────────────────────────────────────────────────────
  function htmlEsc(value) {
    var div = document.createElement('div');
    div.textContent = String(value == null ? '' : value);
    return div.innerHTML;
  }

  function hashString(value) {
    var h = 2166136261;
    value = String(value || 'tabby');
    for (var i = 0; i < value.length; i++) {
      h ^= value.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function stableDigits(seed, len) {
    var h = hashString(seed);
    var out = '';
    for (var i = 0; i < len; i++) {
      h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
      out += String(h % 10);
    }
    return out;
  }

  function money(value) {
    var n = parseFloat(value);
    return Number.isFinite(n) ? n.toFixed(2) : '0.00';
  }

  function refundMeta(ord) {
    ord = ord || {};
    var seed = (ord.orderNum || '') + '|' + (ord.id || '') + '|' + (ord.tot || '');
    var total = parseFloat(ord.tot);
    if (!Number.isFinite(total) || total <= 0) total = 0;
    var h = hashString(seed);
    var isPartial = h % 4 !== 0;
    var amount = isPartial ? total * (0.22 + ((h % 35) / 100)) : total;
    if (amount > total) amount = total;
    var d = new Date();
    d.setDate(d.getDate() - (h % 6));
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var refundDate = months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
    return {
      rrn: ord.refundRrn || stableDigits(seed + '|rrn', 12),
      last4: ord.cardLast4 || stableDigits(seed + '|card', 4),
      refundDate: ord.refundDate || refundDate,
      refundAmount: money(ord.refundAmount || amount),
      statusLabel: ord.merchantStatus || (isPartial ? 'PARTIALLY REFUND' : 'REFUNDED')
    };
  }

  function decorateOrder(ord) {
    if (!ord) return ord;
    var status = String(ord.status || '');
    if (Array.isArray(ord.payments)) {
      ord.payments.forEach(function(payment) {
        if (!payment) return;
        payment.st = String(payment.st || '').toUpperCase() === 'PAID' ? 'PAID' : 'OVERDUE';
      });
    }
    var paidCount = Array.isArray(ord.payments)
      ? ord.payments.filter(function(payment) { return String(payment && payment.st || '').toUpperCase() === 'PAID'; }).length
      : Number(ord.paidSegments || 0);
    ord.merchantStatus = /refund/i.test(status)
      ? refundMeta(ord).statusLabel
      : (status === 'Open' && paidCount < 2 ? 'NEW' : 'CAPTURED');
    if (/refund/i.test(status)) {
      var meta = refundMeta(ord);
      ord.refundRrn = meta.rrn;
      ord.cardLast4 = meta.last4;
      ord.refundDate = meta.refundDate;
      ord.refundAmount = meta.refundAmount;
      ord.merchantStatus = meta.statusLabel;
    }
    return ord;
  }

  function decorateAllOrders(ticketIdx) {
    var all = window._ticketOrders || {};
    Object.keys(all).forEach(function(key) {
      if (ticketIdx && String(key) !== String(ticketIdx)) return;
      if (Array.isArray(all[key])) all[key].forEach(decorateOrder);
    });
    if (Array.isArray(window._tabbyOrders)) window._tabbyOrders.forEach(decorateOrder);
    Object.keys(window._merchantStore || {}).forEach(function(key) { decorateOrder(window._merchantStore[key]); });
  }

  if (typeof window.generateOrderCards === 'function' && !window.generateOrderCards.__refundEvidenceWrapped) {
    var baseGenerateOrderCards = window.generateOrderCards;
    window.generateOrderCards = function(topic, ticketIdx, orderSeed) {
      var result = baseGenerateOrderCards.apply(this, arguments);
      ticketIdx = ticketIdx || window._activeTicketIndex || 1;
      decorateAllOrders(ticketIdx);
      return result;
    };
    window.generateOrderCards.__refundEvidenceWrapped = true;
  }

  if (typeof window._openMerchant === 'function' && !window._openMerchant.__refundEvidenceWrapped) {
    window._openMerchant = function(orderNum) {
      var ord = window._merchantStore && window._merchantStore[orderNum];
      if (!ord) { if (typeof toast === 'function') toast('Order data not available'); return; }
      decorateOrder(ord);
      var meta = refundMeta(ord);
      var activeIdx = window._activeTicketIndex || 1;
      var activeTk = activeIdx === 2 ? (window.state2 && window.state2.ticket) : (window.state && window.state.currentTicket);
      var pd = window._lastPersonalData || {};
      var params = new URLSearchParams({
        orderNum: ord.orderNum || '',
        orderId: ord.id || '',
        merchant: (ord.m && ord.m.name) || '',
        amount: ord.tot || '0.00',
        status: ord.status || '',
        merchantStatus: ord.merchantStatus || '',
        refundAmount: ord.refundAmount || meta.refundAmount,
        refundDate: ord.refundDate || meta.refundDate,
        rrn: ord.refundRrn || meta.rrn,
        last4: ord.cardLast4 || meta.last4,
        pDate: ord.pDate || '',
        inst: ord.inst || '0.00',
        paid: ord.paidSegments || 0,
        hist: ord.hist || 0,
        payments: JSON.stringify(ord.payments || []),
        agentEmail: window._agentEmail || '',
        custName: (activeTk && activeTk.customer_name) || '',
        custPhone: pd.fPhone || '',
        custEmail: pd.fEmail || ''
      });
      window.open('merchant.php?' + params.toString(), '_blank');
    };
    window._openMerchant.__refundEvidenceWrapped = true;
  }

  if (typeof window.openProductTab === 'function' && !window.openProductTab.__installmentStatusWrapped) {
    var baseOpenProductTab = window.openProductTab;
    window.openProductTab = function(idx, tIdx) {
      tIdx = tIdx || window._activeTicketIndex || 1;
      var orders = window._ticketOrders && window._ticketOrders[tIdx];
      if (orders) orders.forEach(decorateOrder);
      return baseOpenProductTab.apply(this, arguments);
    };
    window.openProductTab.__installmentStatusWrapped = true;
  }

  window.toggleEventDetails = function(row) {
    var detail = row && row.querySelector ? row.querySelector('.tabby-event-details') : null;
    var caret = row && row.querySelector ? row.querySelector('.tabby-event-caret') : null;
    if (!detail) return;
    var opening = detail.style.display === 'none' || !detail.style.display;
    detail.style.display = opening ? 'grid' : 'none';
    if (caret) caret.innerHTML = opening ? '&#x25B4;' : '&#x25BE;';
  };

  window._populateEvents = function(ord, topic) {
    decorateOrder(ord);
    var c = document.getElementById('eventsContent');
    var sidebar = document.getElementById('eventsSidebar');
    var lastEl = document.getElementById('eventsLastUpdated');
    if (!c) return;
    var now = new Date();
    var lu = (now.getHours() % 12 || 12) + ':' + (now.getMinutes() < 10 ? '0' : '') + now.getMinutes() + ' ' + (now.getHours() < 12 ? 'AM' : 'PM');
    if (lastEl) lastEl.textContent = 'Last updated at ' + lu;
    var tl = String(topic || '').toLowerCase();
    var merchant = ord && ord.m && ord.m.name ? ord.m.name : 'Tabby';
    var total = ord && ord.tot ? ord.tot : '0.00';
    var isRefund = /refund|cancel|return/.test(tl) || /refund/i.test(String(ord && ord.status || ''));
    var meta = refundMeta(ord || {});

    // ── Stable per-order rejection reason (seed = order number) ──────────────
    var REJECTION_REASONS = [
      'This is a general automated decision. Our agents cannot override or explain it further.',
      'Your purchase could not be approved at this time. Please try again in 30 days.',
      'Your account has a pending review — new purchases are paused until it is resolved.',
      'Your available purchase limit has been reached. Clearing your balance may help.',
      'Your order was flagged during an account activity check. Reach out if you need further help.',
      'This merchant is currently restricted for your account tier.'
    ];
    function _evtHashStr(s) {
      var h = 2166136261;
      s = String(s || 'ord');
      for (var _i = 0; _i < s.length; _i++) h = Math.imul(h ^ s.charCodeAt(_i), 16777619) >>> 0;
      return h;
    }
    var _rejectionReason = REJECTION_REASONS[_evtHashStr(ord && ord.orderNum) % REJECTION_REASONS.length];

    function timeAgo(minutes) {
      var d = new Date(now.getTime() - minutes * 60000);
      return (d.getHours() % 12 || 12) + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes() + ' ' + (d.getHours() < 12 ? 'AM' : 'PM');
    }

    function dateHead(offset) {
      var d = new Date(now);
      d.setDate(d.getDate() - offset);
      var months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
      return months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
    }

    function detailGrid(items, open) {
      if (!items || !items.length) return '';
      return '<div class="tabby-event-details" style="display:' + (open ? 'grid' : 'none') + ';grid-template-columns:135px 1fr;gap:6px 12px;margin-top:10px;padding:10px 12px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;font-size:11px;color:#334155">' +
        items.map(function(pair) {
          return '<div style="color:#64748b">' + htmlEsc(pair[0]) + '</div><div style="font-family:var(--mono,monospace);font-weight:600;color:#0f172a;word-break:break-word">' + htmlEsc(pair[1]) + '</div>';
        }).join('') +
      '</div>';
    }

    function eventRow(time, type, desc, amount, status, details, open) {
      var typeColor = type === 'REJECTION' ? '#dc2626' : type === 'PAYMENTS API' || type === 'REPAYMENT' ? '#16a34a' : '#334155';
      var statusHtml = status ? '<span style="display:inline-block;margin-left:8px;background:' + (/reject|fail/i.test(status) ? '#fee2e2;color:#dc2626' : '#dcfce7;color:#15803d') + ';font-size:10px;font-weight:800;padding:2px 8px;border-radius:10px">' + htmlEsc(status) + '</span>' : '';
      return '<div class="tabby-event-row" onclick="toggleEventDetails(this)" style="display:flex;align-items:flex-start;gap:12px;padding:13px 0;border-bottom:1px solid #eef2f7;cursor:pointer">' +
        '<div style="font-size:12px;color:#8492a6;min-width:64px;text-align:right;padding-top:2px">' + htmlEsc(time) + '</div>' +
        '<div style="width:1px;align-self:stretch;background:#dbe2ea;margin-top:3px"></div>' +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-size:10px;font-weight:800;color:' + typeColor + ';text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px">' + htmlEsc(type) + '</div>' +
          '<div style="font-size:14px;color:#1f2937;line-height:1.45">' + htmlEsc(desc) + statusHtml + '</div>' +
          (details && details.length ? '<div style="font-size:11px;color:#6d28d9;font-weight:700;margin-top:5px">Click event to ' + (open ? 'collapse' : 'expand') + ' details</div>' : '') +
          detailGrid(details, open) +
        '</div>' +
        (amount ? '<div style="font-size:14px;font-weight:800;color:#334155;white-space:nowrap">SAR ' + htmlEsc(amount) + '</div>' : '') +
        '<div class="tabby-event-caret" style="font-size:14px;color:#94a3b8;padding-top:2px">' + (open ? '&#x25B4;' : '&#x25BE;') + '</div>' +
      '</div>';
    }

    var html = '<div style="font-size:12px;font-weight:800;color:#1f2937;letter-spacing:.05em;text-transform:uppercase;padding:14px 0 10px">TODAY</div>';
    html += eventRow(timeAgo(1), 'ACTIVE TICKET', merchant + ' - ' + (topic || 'Customer inquiry'), total, '', [
      ['Order number', ord && ord.orderNum || ''],
      ['Visible guidance', 'Use Events and merchant order status before confirming refund or capture state.']
    ]);

    if (isRefund) {
      html += eventRow(timeAgo(4), 'PAYMENTS API', 'Refund approved to card ending ' + meta.last4, meta.refundAmount, 'SUCCESS', [
        ['Refund date', meta.refundDate],
        ['RRN', meta.rrn],
        ['Card last 4', meta.last4],
        ['Refund amount', 'SAR ' + meta.refundAmount],
        ['Merchant status', meta.statusLabel],
        ['Agent note', 'Quote this evidence only. Do not promise merchant processing unless merchant status confirms it.']
      ], true);
      html += eventRow(timeAgo(5), 'PURCHASE HISTORY', merchant + ' Purchase status changed to ' + meta.statusLabel.toLowerCase(), meta.refundAmount, meta.statusLabel, [
        ['Purchase ID', ord && ord.id || ''],
        ['Original amount', 'SAR ' + total],
        ['Refunded amount', 'SAR ' + meta.refundAmount],
        ['RRN', meta.rrn]
      ]);
    } else if (/reject|not approv|declin|checkout/.test(tl) && !/block/.test(tl)) {
      html += eventRow(timeAgo(5), 'REJECTION', merchant + ' — Your purchase was not approved', total, 'DECLINED', [
        ['Purchase ID', ord && ord.id || ''],
        ['Rejection reason', _rejectionReason]
      ]);
    } else if (/block/.test(tl)) {
      html += eventRow(timeAgo(5), 'REJECTION', merchant + ' — Purchase blocked', total, 'DECLINED', [
        ['Purchase ID', ord && ord.id || ''],
        ['Account status', 'Blocked — customer cannot make new purchases'],
        ['Next step', 'Check Personal Info for overdue days and Collections section']
      ]);
    } else if (/overdue|extension|late|collection/.test(tl)) {
      html += eventRow(timeAgo(30), 'COLLECTION', 'Payment overdue - ' + (ord && ord.hist || 0) + ' days', ord && ord.inst || '0.00', 'OPEN', [
        ['Current overdue days', String(ord && ord.hist || 0)],
        ['Next installment', 'SAR ' + (ord && ord.inst || '0.00')]
      ]);
    }

    html += eventRow(timeAgo(8), 'NOTIFICATIONS', 'Customer chat notification delivered', '', 'DELIVERED', [
      ['Channel', 'Push notification'],
      ['Delivery state', 'Delivered']
    ]);
    html += '<div style="font-size:12px;font-weight:800;color:#1f2937;letter-spacing:.05em;text-transform:uppercase;padding:18px 0 10px">' + dateHead(2) + '</div>';
    html += eventRow('11:45 AM', 'PURCHASE HISTORY', merchant + ' Purchase created', total, 'CREATED', [
      ['Order number', ord && ord.orderNum || ''],
      ['Purchase ID', ord && ord.id || '']
    ]);
    html += '<div style="display:flex;align-items:center;justify-content:center;gap:6px;padding:16px;color:#6d28d9;font-size:13px;cursor:pointer;font-weight:600">Show events for previous period &#x25BE;</div>';
    c.innerHTML = html;

    if (sidebar) {
      sidebar.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid var(--line)">' +
          '<span style="font-size:13px;font-weight:600;color:#1f2937">Filters</span><span style="font-size:12px;color:#6d28d9">Reset to defaults</span></div>' +
        '<div style="padding:14px 16px;border-bottom:1px solid #eef2f7">' +
          '<input placeholder="Search events, RRN, card last 4" style="width:100%;padding:8px 10px;border:1px solid #dbe2ea;border-radius:6px;font-size:12px;box-sizing:border-box">' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">' +
            ['TODAY','7D','30D','6 MO','ALL'].map(function(label) { return '<button style="padding:5px 10px;border:1px solid #dbe2ea;background:' + (label === '30D' ? '#111827;color:#fff' : '#fff;color:#334155') + ';border-radius:5px;font-size:11px;font-weight:700">' + label + '</button>'; }).join('') +
          '</div></div>' +
        '<div style="padding:14px 16px;font-size:12px;color:#334155;line-height:2">' +
          '<div><strong>Transactions</strong></div><div style="padding-left:14px">Orders</div><div style="padding-left:14px">Payments API</div><div style="padding-left:14px">Purchase history</div><div style="padding-left:14px">Notifications</div>' +
        '</div>';
    }
  };

  decorateAllOrders();
  var activeIdx = window._activeTicketIndex || 1;
  var activeOrders = window._ticketOrders && window._ticketOrders[activeIdx];
  var activeTicket = activeIdx === 2 ? (window.state2 && window.state2.ticket) : (window.state && window.state.currentTicket);
  if (activeOrders && activeOrders[0]) window._populateEvents(activeOrders[0], activeTicket && activeTicket.topic);

// ─────────────────────────────────────────────────────────────────────────
// Section 12: PENDING→OVERDUE MutationObserver (from 1450ms)
// ─────────────────────────────────────────────────────────────────────────
  function normalizeInstallmentStatuses(root) {
    root = root || document;
    var panels = root.querySelectorAll ? root.querySelectorAll('.prod-detail-tab, .ord-detail-left, .pdt-left, .pdt-layout') : [];
    Array.prototype.forEach.call(panels, function(panel) {
      Array.prototype.forEach.call(panel.querySelectorAll('*'), function(node) {
        if (node.children.length === 0 && /\bPENDING\b/.test(node.textContent || '')) {
          node.textContent = node.textContent.replace(/\bPENDING\b/g, 'OVERDUE');
          node.style.background = '#fee2e2';
          node.style.color = '#dc2626';
        }
      });
    });
  }
  normalizeInstallmentStatuses();
  if (!window.__tabbyNoPendingObserver) {
    window.__tabbyNoPendingObserver = new MutationObserver(function() { normalizeInstallmentStatuses(document); });
    window.__tabbyNoPendingObserver.observe(document.body, { childList: true, subtree: true });
  }
  if (typeof window.openProductTab === 'function' && !window.openProductTab.__noPendingFinalWrap) {
    var prevOpenProductTab = window.openProductTab;
    window.openProductTab = function(idx, tIdx) {
      tIdx = tIdx || window._activeTicketIndex || 1;
      var orders = window._ticketOrders && window._ticketOrders[tIdx];
      if (Array.isArray(orders)) {
        orders.forEach(function(ord) {
          if (ord && Array.isArray(ord.payments)) {
            ord.payments.forEach(function(p) { if (p) p.st = String(p.st || '').toUpperCase() === 'PAID' ? 'PAID' : 'OVERDUE'; });
          }
        });
      }
      var result = prevOpenProductTab.apply(this, arguments);
      setTimeout(function() { normalizeInstallmentStatuses(document); }, 0);
      return result;
    };
    window.openProductTab.__noPendingFinalWrap = true;
  }

// ─────────────────────────────────────────────────────────────────────────
// Section 13: refundInfoFinal, _populatePersonal CANONICAL, renderPracticalHints (from 1900ms)
// ─────────────────────────────────────────────────────────────────────────
  function escFinal(value) {
    var div = document.createElement('div');
    div.textContent = String(value == null ? '' : value);
    return div.innerHTML;
  }
  function moneyFinal(value) {
    var n = parseFloat(value);
    return Number.isFinite(n) ? n.toFixed(2) : '0.00';
  }
  function hashFinal(value) {
    var h = 2166136261;
    value = String(value || 'tabby');
    for (var i = 0; i < value.length; i++) {
      h ^= value.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }
  function refundTruthKeysFinal(ord) {
    var keys = [];
    function add(value) {
      value = String(value || '').trim();
      if (!value || keys.indexOf(value) > -1) return;
      keys.push(value);
      var compact = value.replace(/[^a-z0-9]/gi, '');
      if (compact && compact !== value && keys.indexOf(compact) < 0) keys.push(compact);
      [4, 5, 6, 8].forEach(function(len) {
        if (compact.length >= len) {
          var tail = compact.slice(-len);
          if (keys.indexOf(tail) < 0) keys.push(tail);
        }
      });
    }
    if (ord) {
      add(ord.orderNum);
      add(ord.id);
      if (ord.m && ord.m.name) add(ord.m.name);
    }
    return keys;
  }
  function loadMerchantTruthFinal() {
    window.__merchantRefundTruth = window.__merchantRefundTruth || {};
    try {
      var raw = localStorage.getItem('__tabbyMerchantRefundTruth');
      var stored = raw ? JSON.parse(raw) : {};
      Object.keys(stored || {}).forEach(function(key) {
        if (!window.__merchantRefundTruth[key]) window.__merchantRefundTruth[key] = stored[key];
      });
    } catch (err) {}
    return window.__merchantRefundTruth;
  }
  function rememberMerchantTruthFinal(ord, truth) {
    if (!truth) return;
    var store = loadMerchantTruthFinal();
    refundTruthKeysFinal(ord).forEach(function(key) { store[key] = truth; });
    try {
      var saved = {};
      Object.keys(store).slice(-100).forEach(function(key) { saved[key] = store[key]; });
      localStorage.setItem('__tabbyMerchantRefundTruth', JSON.stringify(saved));
    } catch (err) {}
  }
  function lookupMerchantTruthFinal(ord) {
    var store = loadMerchantTruthFinal();
    var keys = refundTruthKeysFinal(ord);
    for (var i = 0; i < keys.length; i++) {
      if (store[keys[i]]) return store[keys[i]];
    }
    return null;
  }
  function findPanelTruthFinal(panel) {
    var store = loadMerchantTruthFinal();
    var keys = Object.keys(store).filter(Boolean);
    if (!keys.length || !panel) return null;
    var text = String(panel.textContent || '');
    var compactText = text.replace(/[^a-z0-9]/gi, '').toLowerCase();
    var best = null;
    var bestScore = 0;
    keys.forEach(function(key) {
      var compact = String(key || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
      if (!compact) return;
      var score = 0;
      if (text.indexOf(key) > -1 || compactText.indexOf(compact) > -1) score = compact.length;
      if (!score && compact.length >= 5 && compactText.indexOf(compact.slice(-5)) > -1) score = 5;
      if (score > bestScore) {
        bestScore = score;
        best = store[key];
      }
    });
    if (!best && keys.length === 1) best = store[keys[0]];
    return best;
  }
  function refundInfoFinal(ord) {
    ord = ord || {};
    var total = parseFloat(ord.tot);
    if (!Number.isFinite(total) || total <= 0) total = 0;
    var seed = (ord.orderNum || '') + '|' + (ord.id || '') + '|' + total;
    var truth = lookupMerchantTruthFinal(ord);
    var rawAmount = parseFloat(ord.refundAmount);
    if (truth && truth.refundAmount) rawAmount = parseFloat(truth.refundAmount);
    var h = hashFinal(seed);
    var amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : total * (0.22 + ((h % 35) / 100));
    if (amount > total) amount = total;
    var isRefund = !!truth || !!ord._merchantRefundConfirmed || /refund/i.test(String(ord.status || '') + ' ' + String(ord.merchantStatus || '')) || amount > 0 && /refund/i.test(String(ord.merchantStatus || ''));
    var isPartial = isRefund && amount + 0.01 < total;
    var statusLabel = isRefund ? (truth && truth.statusLabel ? truth.statusLabel : (isPartial ? 'PARTIALLY REFUND' : 'REFUNDED')) : String(ord.merchantStatus || ord.status || '');
    return {
      isRefund: isRefund,
      isPartial: isPartial,
      amount: moneyFinal(isRefund ? amount : 0),
      billed: moneyFinal(Math.max(0, total - (isRefund ? amount : 0))),
      statusLabel: statusLabel,
      rrn: (truth && truth.rrn) || ord.refundRrn || String(hashFinal(seed + '|rrn')).slice(0, 12).padStart(12, '7'),
      last4: (truth && truth.last4) || ord.cardLast4 || String(hashFinal(seed + '|card')).slice(0, 4).padStart(4, '5'),
      date: (truth && truth.refundDate) || ord.refundDate || 'Apr 29, 2026'
    };
  }
  function orderHasCurrentOverdue(ord) {
    return !!(ord && (String(ord.status || '').toLowerCase() === 'overdue' || (Array.isArray(ord.payments) && ord.payments.some(function(p) {
      return String(p && p.st || '').toUpperCase() === 'OVERDUE';
    }))));
  }
  function overdueDaysForOrder(ord) {
    if (!ord) return 0;
    var days = Number(ord.currentOverdueDays || ord.currentOverdue || 0);
    if (!days && orderHasCurrentOverdue(ord)) days = Number(ord.hist || 0) || 10;
    return Math.max(0, Math.round(days));
  }
  function overdueSummaryFinal(focusOrder) {
    var idx = window._activeTicketIndex || 1;
    var orders = window._ticketOrders && window._ticketOrders[idx];
    if (!Array.isArray(orders) || !orders.length) orders = focusOrder ? [focusOrder] : [];
    var current = 0;
    var historicalBase = 0;
    var amount = 0;
    orders.forEach(function(ord) {
      var currentDays = overdueDaysForOrder(ord);
      current += currentDays;
      historicalBase += Math.max(Number(ord && (ord.historicalOverdueDays || ord.hist) || 0), currentDays);
      if (currentDays > 0) amount += parseFloat(ord && ord.inst || 0) || 0;
    });
    return {
      current: current,
      historical: Math.max(historicalBase, current),
      amount: moneyFinal(amount)
    };
  }
  function decorateFinal(ord) {
    if (!ord) return ord;
    if (Array.isArray(ord.payments)) {
      ord.payments.forEach(function(p) {
        if (p) p.st = String(p.st || '').toUpperCase() === 'PAID' ? 'PAID' : 'OVERDUE';
      });
    }
    var info = refundInfoFinal(ord);
    if (info.isRefund) {
      ord.refundAmount = info.amount;
      ord.merchantStatus = info.statusLabel;
      if (!/refund/i.test(String(ord.status || ''))) ord.status = info.statusLabel;
      ord.refundRrn = info.rrn;
      ord.cardLast4 = info.last4;
      ord.refundDate = info.date;
    }
    return ord;
  }
  function patchProductDetailDom(ord) {
    var panels = Array.prototype.slice.call(document.querySelectorAll('.prod-detail-tab, .tab-content[id^="tab-prod-"], .ord-detail-left'));
    var panel = null;
    var needles = [ord && ord.orderNum, ord && ord.id].filter(Boolean);
    for (var pi = 0; pi < panels.length; pi++) {
      var txtPanel = panels[pi].textContent || '';
      if (needles.some(function(needle) { return txtPanel.indexOf(String(needle)) > -1; })) {
        panel = panels[pi];
        break;
      }
    }
    if (!panel) {
      panel = panels.filter(function(el) {
        var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
        return !cs || cs.display !== 'none';
      })[0] || document.querySelector('.prod-detail-tab[style*="display: flex"], .prod-detail-tab.active, .prod-detail-tab');
    }
    if (!panel || !ord) return;
    var info = refundInfoFinal(ord);
    var overdue = overdueSummaryFinal(ord);
    Array.prototype.forEach.call(panel.querySelectorAll('.pdt-paid-badge'), function(badge) {
      if (info.isRefund) {
        badge.textContent = info.statusLabel;
        badge.style.background = info.isPartial ? '#fef3c7' : '#dbeafe';
        badge.style.color = info.isPartial ? '#92400e' : '#1d4ed8';
      }
    });
    Array.prototype.forEach.call(panel.querySelectorAll('.pdt-row'), function(row) {
      var key = row.querySelector('.pdt-key');
      var val = row.querySelector('.pdt-val');
      if (!key || !val) return;
      var label = (key.textContent || '').trim();
      if (label === 'Refunded to card') {
        val.textContent = '⃁' + (info.isRefund ? info.amount : '0.00');
        val.style.color = info.isRefund ? '#1d4ed8' : '';
        val.style.fontWeight = info.isRefund ? '700' : '';
        val.textContent = info.isRefund ? ('SAR ' + info.amount) : 'SAR 0.00';
      }
      if (label === 'Current overdue days') {
        val.textContent = String(overdue.current);
        val.classList.toggle('red', overdue.current > 0);
      }
      if (label === 'Historical overdue days') {
        val.textContent = String(overdue.historical);
        val.classList.toggle('red', overdue.historical > 0);
      }
      if (label === 'Total amount' && info.isRefund) {
        val.textContent = 'SAR ' + info.billed;
        val.style.color = '#1d4ed8';
        val.style.fontWeight = '800';
      }
      if (label === 'Amount due') {
        val.textContent = '⃁' + (overdue.current > 0 ? (ord.inst || overdue.amount) : '0.00');
      }
    });
    patchPanelRefundRowsFinal(panel, info, ord);
    patchPanelOverdueRowsFinal(panel, ord);
    if (info.isRefund && !panel.querySelector('[data-refund-evidence="1"]')) {
      var receipt = Array.prototype.find.call(panel.querySelectorAll('.pdt-section'), function(el) { return /Receipt/i.test(el.textContent || ''); });
      if (receipt) {
        var evidence = document.createElement('div');
        evidence.setAttribute('data-refund-evidence', '1');
        evidence.style.cssText = 'margin:8px 0 4px;padding:9px 11px;border:1px solid #dbeafe;background:#eff6ff;border-radius:8px;font-size:12px;color:#1e3a8a;line-height:1.55';
        evidence.innerHTML = '<strong>' + escFinal(info.statusLabel) + '</strong><br>Refund RRN ' + escFinal(info.rrn) + ' · card ....' + escFinal(info.last4) + '<br>Buyer billed SAR ' + escFinal(info.billed);
        receipt.parentNode.insertBefore(evidence, receipt.nextSibling);
      }
    }
    Array.prototype.forEach.call(panel.querySelectorAll('[data-refund-timeline="1"]'), function(el) {
      if (!info.isRefund) el.remove();
    });
    if (info.isRefund) {
      var right = panel.querySelector('.pdt-right');
      if (right && !right.querySelector('[data-refund-timeline="1"]')) {
        var totalRefund = parseFloat(info.amount || '0') || 0;
        var firstRefund = totalRefund;
        var secondRefund = 0;
        if (info.isPartial && totalRefund > 33.64) {
          firstRefund = 33.64;
          secondRefund = Math.max(0, totalRefund - firstRefund);
        }
        function refundTimelineRow(time, amount) {
          return '<div class="pdt-event-row" data-refund-timeline="1">' +
            '<div class="pdt-event-time">' + escFinal(time) + '</div>' +
            '<div class="pdt-event-body">' +
              '<div class="pdt-event-type">PAYMENTS API</div>' +
              '<div class="pdt-event-desc">Refunded SAR ' + escFinal(moneyFinal(amount)) +
                ' <span style="display:inline-block;background:#d7fae5;color:#08935b;border-radius:4px;padding:2px 7px;font-size:9px;font-weight:900;margin-left:6px;vertical-align:middle">SUCCESS</span>' +
                '<div style="margin-top:3px;color:#6b7c93;font-size:11px;font-weight:600">RRN ' + escFinal(info.rrn) + ' · card ....' + escFinal(info.last4) + '</div>' +
              '</div>' +
              '<div class="pdt-event-amt">SAR ' + escFinal(moneyFinal(amount)) + '</div>' +
            '</div>' +
          '</div>';
        }
        var wrap = document.createElement('div');
        wrap.setAttribute('data-refund-timeline', '1');
        wrap.innerHTML = (secondRefund > 0 ? refundTimelineRow('11:46 AM', secondRefund) : '') + refundTimelineRow('11:30 AM', firstRefund);
        var dateHeader = right.querySelector('.pdt-right-date');
        var before = dateHeader ? dateHeader.nextElementSibling : right.querySelector('.pdt-event-row, .pdt-end-msg');
        right.insertBefore(wrap, before || null);
      }
    }
    patchVisibleRefundReceiptsFinal();
  }
  function visibleFinal(el) {
    if (!el) return false;
    var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    return !cs || (cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetParent !== null);
  }
  function findReceiptRowFinal(panel, exactLabel) {
    var rows = Array.prototype.slice.call(panel.querySelectorAll('.pdt-row, .ord-row, div'));
    for (var i = 0; i < rows.length; i++) {
      var key = rows[i].querySelector('.pdt-key');
      if (!key) {
        var firstSpan = rows[i].querySelector('span:first-child');
        if (firstSpan) key = firstSpan;
      }
      if (key && (key.textContent || '').trim() === exactLabel) return rows[i];
    }
    return null;
  }
  function setReceiptValueFinal(panel, label, value, important) {
    var row = findReceiptRowFinal(panel, label);
    if (!row) return;
    var val = row.querySelector('.pdt-val');
    if (!val) {
      var spans = row.querySelectorAll('span');
      if (spans.length > 1) val = spans[spans.length - 1];
    }
    if (!val) return;
    val.textContent = value;
    val.style.color = important ? '#1d4ed8' : '';
    val.style.fontWeight = important ? '800' : '';
  }
  function currentOrdersFinal() {
    var idx = window._activeTicketIndex || 1;
    var orders = window._ticketOrders && window._ticketOrders[idx];
    return Array.isArray(orders) ? orders : [];
  }
  function scoreOrderAgainstPanelFinal(ord, text, compactText) {
    if (!ord) return 0;
    var score = 0;
    refundTruthKeysFinal(ord).forEach(function(key) {
      var raw = String(key || '');
      var compact = raw.replace(/[^a-z0-9]/gi, '').toLowerCase();
      if (!compact) return;
      if (raw && text.indexOf(raw) > -1) score = Math.max(score, compact.length + 8);
      if (compactText.indexOf(compact) > -1) score = Math.max(score, compact.length);
      if (compact.length >= 5 && compactText.indexOf(compact.slice(-5)) > -1) score = Math.max(score, 5);
    });
    var merchant = ord.m && ord.m.name ? String(ord.m.name).replace(/[^a-z0-9]/gi, '').toLowerCase() : '';
    if (merchant && compactText.indexOf(merchant.slice(0, Math.min(merchant.length, 5))) > -1) score = Math.max(score, 4);
    return score;
  }
  function findPanelOrderFinal(panel) {
    if (!panel) return null;
    var idMatch = String(panel.id || '').match(/tab-prod-(\d+)-(\d+)/);
    if (idMatch) {
      var byTicket = window._ticketOrders && window._ticketOrders[Number(idMatch[1])];
      if (Array.isArray(byTicket)) {
        var idx = Number(idMatch[2]);
        var exact = byTicket.find(function(ord) { return Number(ord && ord.idx) === idx; }) || byTicket[idx];
        if (exact) return exact;
      }
    }
    var text = String(panel.textContent || '');
    var compactText = text.replace(/[^a-z0-9]/gi, '').toLowerCase();
    var orders = currentOrdersFinal();
    var best = null;
    var bestScore = 0;
    orders.forEach(function(ord) {
      var score = scoreOrderAgainstPanelFinal(ord, text, compactText);
      if (score > bestScore) {
        bestScore = score;
        best = ord;
      }
    });
    if (!best && orders.length === 1) best = orders[0];
    return best;
  }
  function truthToInfoFinal(truth, ord) {
    if (!truth) return null;
    var total = parseFloat(ord && ord.tot);
    if (!Number.isFinite(total) || total <= 0) total = 0;
    var refund = parseFloat(truth.refundAmount || truth.amount);
    if (!Number.isFinite(refund) || refund < 0) refund = 0;
    return {
      isRefund: refund > 0 || /refund/i.test(String(truth.statusLabel || '')),
      isPartial: total > 0 && refund + 0.01 < total,
      amount: moneyFinal(refund),
      billed: moneyFinal(Math.max(0, total - refund)),
      statusLabel: truth.statusLabel || (total > 0 && refund + 0.01 < total ? 'PARTIALLY REFUND' : 'REFUNDED'),
      rrn: truth.rrn || (ord && ord.refundRrn) || '',
      last4: truth.last4 || (ord && ord.cardLast4) || '',
      date: truth.refundDate || (ord && ord.refundDate) || ''
    };
  }
  function patchPanelRefundRowsFinal(panel, info, ord) {
    if (!panel || !info || !info.isRefund) return;
    var refund = parseFloat(info.amount);
    if (!Number.isFinite(refund) || refund <= 0) return;
    var orderTotal = receiptAmountFinal(panel, 'Order total');
    if ((!Number.isFinite(orderTotal) || orderTotal <= 0) && ord) orderTotal = parseFloat(ord.tot) || 0;
    var billed = Math.max(0, orderTotal - refund);
    Array.prototype.forEach.call(panel.querySelectorAll('.pdt-paid-badge'), function(badge) {
      if (!visibleFinal(badge)) return;
      badge.textContent = info.statusLabel || 'PARTIALLY REFUND';
      badge.style.background = (info.statusLabel || '').toUpperCase().indexOf('PART') > -1 ? '#fef3c7' : '#dbeafe';
      badge.style.color = (info.statusLabel || '').toUpperCase().indexOf('PART') > -1 ? '#92400e' : '#1d4ed8';
    });
    setReceiptValueFinal(panel, 'Refunded to card', 'SAR ' + moneyFinal(refund), true);
    setReceiptValueFinal(panel, 'Refunded to cashback wallet', 'SAR 0.00', false);
    setReceiptValueFinal(panel, 'Deducted from purchase', 'SAR 0.00', false);
    if (orderTotal > 0) setReceiptValueFinal(panel, 'Total amount', 'SAR ' + moneyFinal(billed), true);
    if (!panel.querySelector('[data-refund-evidence="1"]')) {
      var receipt = Array.prototype.find.call(panel.querySelectorAll('.pdt-section, .ord-detail-sec-head, div'), function(el) {
        return /^Receipt$/i.test((el.textContent || '').trim());
      });
      if (receipt && receipt.parentNode) {
        var evidence = document.createElement('div');
        evidence.setAttribute('data-refund-evidence', '1');
        evidence.style.cssText = 'margin:8px 0 4px;padding:8px 10px;border:1px solid #dbeafe;background:#eff6ff;border-radius:7px;font-size:11.5px;color:#1e3a8a;line-height:1.45';
        evidence.innerHTML = '<strong>' + escFinal(info.statusLabel || 'PARTIALLY REFUND') + '</strong><br>Refund RRN ' + escFinal(info.rrn || '') + ' · card ....' + escFinal(info.last4 || '') + (orderTotal > 0 ? '<br>Buyer billed SAR ' + escFinal(moneyFinal(billed)) : '');
        receipt.parentNode.insertBefore(evidence, receipt.nextSibling);
      }
    }
  }
  function patchPanelOverdueRowsFinal(panel, ord) {
    if (!panel) return;
    var overdue = overdueSummaryFinal(ord || findPanelOrderFinal(panel));
    setReceiptValueFinal(panel, 'Current overdue days', String(overdue.current), overdue.current > 0);
    setReceiptValueFinal(panel, 'Historical overdue days', String(overdue.historical), overdue.historical > 0);
  }
  function receiptAmountFinal(panel, label) {
    var row = findReceiptRowFinal(panel, label);
    var val = row && row.querySelector('.pdt-val');
    if (row && !val) {
      var spans = row.querySelectorAll('span');
      if (spans.length > 1) val = spans[spans.length - 1];
    }
    var raw = val ? String(val.textContent || '').replace(/,/g, '').replace(/[^\d.]/g, '') : '';
    var amount = parseFloat(raw);
    return Number.isFinite(amount) ? amount : 0;
  }
  function patchVisibleRefundReceiptsFinal() {
    var truths = loadMerchantTruthFinal();
    var keys = Object.keys(truths).filter(Boolean);
    Array.prototype.forEach.call(document.querySelectorAll('.prod-detail-tab, .tab-content[id^="tab-prod-"], .ord-detail-left'), function(panel) {
      if (!visibleFinal(panel)) return;
      var ord = findPanelOrderFinal(panel);
      var truth = keys.length ? findPanelTruthFinal(panel) : null;
      var info = truthToInfoFinal(truth, ord);
      if (!info && ord) {
        decorateFinal(ord);
        info = refundInfoFinal(ord);
      }
      if (info && info.isRefund) patchPanelRefundRowsFinal(panel, info, ord);
      patchPanelOverdueRowsFinal(panel, ord);
    });
  }
  if (typeof window._populateEvents === 'function' && !window._populateEvents.__refundFinalWrap) {
    var prevPopulateEventsRefund = window._populateEvents;
    window._populateEvents = function(ord, topic) {
      decorateFinal(ord);
      return prevPopulateEventsRefund.apply(this, arguments);
    };
    window._populateEvents.__refundFinalWrap = true;
  }
  if (typeof window.openProductTab === 'function' && !window.openProductTab.__refundFinalWrap) {
    var prevOpenProductTabRefund = window.openProductTab;
    window.openProductTab = function(idx, tIdx) {
      tIdx = tIdx || window._activeTicketIndex || 1;
      var orders = window._ticketOrders && window._ticketOrders[tIdx];
      var ord = Array.isArray(orders) ? (orders.find(function(o) { return Number(o && o.idx) === Number(idx); }) || orders[idx]) : null;
      if (orders) orders.forEach(decorateFinal);
      var result = prevOpenProductTabRefund.apply(this, arguments);
      setTimeout(function() { patchProductDetailDom(ord); patchVisibleRefundReceiptsFinal(); }, 0);
      setTimeout(function() { patchProductDetailDom(ord); patchVisibleRefundReceiptsFinal(); }, 100);
      setTimeout(function() { patchProductDetailDom(ord); patchVisibleRefundReceiptsFinal(); }, 350);
      setTimeout(function() { patchProductDetailDom(ord); patchVisibleRefundReceiptsFinal(); }, 800);
      return result;
    };
    window.openProductTab.__refundFinalWrap = true;
  }
  if (typeof window._openMerchant === 'function' && !window._openMerchant.__refundTruthFinalWrap) {
    var prevOpenMerchantTruth = window._openMerchant;
    window.__merchantRefundTruth = window.__merchantRefundTruth || {};
    window._openMerchant = function(orderNum) {
      var ord = window._merchantStore && window._merchantStore[orderNum];
      if (ord) {
        var refundLike = /refund/i.test(String(ord.status || '') + ' ' + String(ord.merchantStatus || '')) || (parseFloat(ord.refundAmount) || 0) > 0 || ord._merchantRefundConfirmed;
        if (refundLike) {
          var total = parseFloat(ord.tot);
          if (!Number.isFinite(total) || total <= 0) total = 0;
          var seed = (ord.orderNum || '') + '|' + (ord.id || '') + '|' + total;
          var amount = parseFloat(ord.refundAmount);
          if (!Number.isFinite(amount) || amount <= 0) amount = total * (0.22 + ((hashFinal(seed) % 35) / 100));
          if (amount > total) amount = total;
          var isPartial = amount + 0.01 < total;
          var truth = {
            refundAmount: moneyFinal(amount),
            statusLabel: isPartial ? 'PARTIALLY REFUND' : 'REFUNDED',
            rrn: ord.refundRrn || String(hashFinal(seed + '|rrn')).slice(0, 12).padStart(12, '7'),
            last4: ord.cardLast4 || String(hashFinal(seed + '|card')).slice(0, 4).padStart(4, '5'),
            refundDate: ord.refundDate || 'Apr 29, 2026'
          };
          rememberMerchantTruthFinal(ord, truth);
          ord._merchantRefundConfirmed = true;
          ord.refundAmount = truth.refundAmount;
          ord.merchantStatus = truth.statusLabel;
          ord.refundRrn = truth.rrn;
          ord.cardLast4 = truth.last4;
          ord.refundDate = truth.refundDate;
          decorateFinal(ord);
          setTimeout(function() { patchProductDetailDom(ord); patchVisibleRefundReceiptsFinal(); }, 80);
          setTimeout(function() { patchProductDetailDom(ord); patchVisibleRefundReceiptsFinal(); }, 350);
        }
      }
      return prevOpenMerchantTruth.apply(this, arguments);
    };
    window._openMerchant.__refundTruthFinalWrap = true;
  }

  function iconFinal(path, size, color) {
    return '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="' + (color || '#1f2937') + '" style="display:inline-block;vertical-align:middle;flex-shrink:0"><path d="' + path + '"/></svg>';
  }
  var finalIcons = {
    edit: iconFinal('M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.04a1.003 1.003 0 0 0 0-1.42l-2.5-2.5a1.003 1.003 0 0 0-1.42 0l-1.96 1.96 3.75 3.75 2.13-1.79z', 20),
    more: iconFinal('M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z', 20),
    shield: iconFinal('M12 1 4 4v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V4l-8-3zm-1 14.5-3.5-3.5 1.41-1.41L11 12.67l4.59-4.59L17 9.5l-6 6z', 19, '#169b62'),
    plus: iconFinal('M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z', 20),
    tune: iconFinal('M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z', 20)
  };
  function activeTicketFinal() {
    var idx = window._activeTicketIndex || 1;
    if (idx === 2) return window.state2 && window.state2.ticket;
    if (idx > 2 && window.stateN && window.stateN[idx]) return window.stateN[idx].ticket;
    return window.state && window.state.currentTicket;
  }
  function piRow(label, value) {
    return '<div style="display:grid;grid-template-columns:145px minmax(150px,1fr);align-items:center;gap:12px;padding:4px 0;font-size:12.5px;line-height:1.22"><div style="color:#718196;font-weight:650;white-space:nowrap">' + escFinal(label) + '</div><div style="text-align:right;color:#202833;font-weight:500;min-width:0;word-break:normal;overflow-wrap:anywhere">' + value + '</div></div>';
  }
  function piSection(title, rightHtml) {
    return '<div style="display:flex;align-items:center;justify-content:space-between;margin:17px 0 8px"><div style="display:flex;align-items:center;gap:7px;color:#0f172a;font-size:15px;font-weight:850;min-width:0">' + title + '</div><div style="color:#111827;display:flex;align-items:center;flex-shrink:0">' + (rightHtml || '') + '</div></div>';
  }
  function piPill(text, bg, fg) {
    return '<span style="display:inline-flex;align-items:center;justify-content:center;background:' + bg + ';color:' + fg + ';border-radius:7px;padding:3px 9px;font-size:12px;font-weight:900;line-height:1;white-space:nowrap">' + escFinal(text) + '</span>';
  }
  function piMetric(value, label, active) {
    return '<div style="min-height:64px;border:1px solid #e4e9f0;border-radius:10px;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 1px 2px rgba(15,23,42,.045);padding:7px 5px;overflow:hidden"><div style="font-size:18px;line-height:1;color:' + (active ? '#dc2626' : '#071424') + ';font-weight:900;margin-bottom:5px;text-align:center;white-space:nowrap;max-width:100%">' + escFinal(value) + '</div><div style="font-size:12px;line-height:1.12;color:#718196;font-weight:800;text-align:center;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px;max-width:100%">' + escFinal(label) + '</div></div>';
  }
  function piCard(last4, exp) {
    return '<div style="width:190px;border:1px solid #e4e9f0;border-radius:10px;background:#fff;padding:14px 16px;box-shadow:0 1px 2px rgba(15,23,42,.045);margin-bottom:12px"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:15px"><span style="display:inline-block;width:46px;height:26px;border-radius:4px;background:#edf3fb;border:1px solid #dbe4ee"></span><span style="font-size:10px;font-weight:900;color:#1f2937">DEFAULT</span></div><div style="font-size:18px;font-weight:900;color:#202833;letter-spacing:2px">.... ' + escFinal(last4) + '</div><div style="font-size:12.5px;color:#718196;font-weight:700;margin-top:5px">Expires ' + escFinal(exp) + '</div></div>';
  }
  function piNotification(time, text, status, selected) {
    return '<div style="display:grid;grid-template-columns:52px minmax(0,1fr);gap:8px;position:relative;margin-bottom:13px;max-width:100%;overflow:hidden"><div style="color:#8391a5;font-size:11.5px;text-align:right;padding-top:3px;white-space:nowrap">' + escFinal(time) + '</div><div style="position:relative;padding-left:10px;border-left:1px solid #d9e1eb;min-width:0"><div style="position:absolute;left:-4px;top:4px;width:7px;height:7px;background:#d9e1eb;border-radius:50%"></div><div style="' + (selected ? 'border:1px solid #e7ebf0;border-radius:8px;padding:7px 9px;box-shadow:0 1px 5px rgba(15,23,42,.06)' : '') + 'min-width:0;max-width:100%;overflow:hidden"><span style="display:inline-block;background:#f2f5f8;color:#182230;border-radius:5px;padding:2px 7px;font-size:10px;font-weight:900;margin-bottom:4px">NOTIFICATIONS</span><div style="font-size:12px;color:#202833;font-weight:850;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">' + escFinal(text) + '</div><span style="display:inline-block;background:#d7fae5;color:#16a05f;border-radius:4px;padding:2px 7px;font-size:10px;font-weight:900;margin-top:4px">' + escFinal(status) + '</span></div></div></div>';
  }
  window._populatePersonal = function(ord, overrideName) {
    var c = document.getElementById('personalContent');
    var sidebar = document.getElementById('notificationsSidebar');
    if (!c) return;
    var ticket = activeTicketFinal();
    var pd = typeof _buildPersonalData === 'function' ? _buildPersonalData(overrideName || (ticket && ticket.customer_name) || '', ticket && ticket.id) : { upper:'CUSTOMER', fEmail:'customer@gmail.com', fPhone:'+966550000000', fId:'1XXXXXX000', fIdExpiry:'Jan 8, 2029', gender:'Male', fDob:'Oct 3, 2004', fRegDate:'Dec 2, 2023', cards:[{last4:'5555', exp:'01/31'}] };
    window._lastPersonalData = pd;
    var isBlocked = /block/.test(String(ticket && ticket.topic || '').toLowerCase());
    var summary = overdueSummaryFinal(ord);
    if (isBlocked) {
      // Blocked accounts: no current overdue (blocked ≠ overdue), but a historical overdue > 100 days
      var _bHistDays = 105 + (hashFinal(String(ticket && ticket.id || 'blk')) % 60); // 105-164, stable per ticket
      summary = { current: 0, historical: _bHistDays, amount: '0.00' };
    }
    var nationality = /^2/.test(String(pd.fId || '')) ? 'YEM' : 'SAU';
    var card0 = pd.cards && pd.cards[0] ? pd.cards[0] : {last4:'5555', exp:'01/31'}
    var blockedBadge = isBlocked
      ? '<span style="display:inline-flex;align-items:center;margin-left:10px;vertical-align:middle;background:#fee2e2;color:#b42318;border-radius:6px;padding:3px 10px;font-size:11px;font-weight:900;letter-spacing:.05em">BLOCKED</span>'
      : '';
    c.style.cssText = 'height:100%;overflow-y:auto;padding:18px 34px 26px 42px;background:#fff;border-right:1px solid #dbe3ec;box-sizing:border-box;min-width:500px;font-size:13px';
    c.innerHTML =
      '<div style="max-width:440px;margin:0 auto">' +
      '<div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:18px"><div><div style="font-size:18px;color:#101827;font-weight:900;line-height:1.12;max-width:360px;display:flex;align-items:center;flex-wrap:wrap;gap:8px">' + escFinal(pd.upper) + blockedBadge + '</div><div style="display:flex;align-items:center;gap:6px;margin-top:4px"><span style="width:16px;height:16px;border-radius:50%;background:#07884f;display:inline-flex;align-items:center;justify-content:center;color:#fff;font-size:8px;font-weight:900">SA</span><span style="font-size:14px;color:#6e7f93">' + escFinal(nationality) + '</span></div></div><button type="button" style="background:transparent;border:0;padding:0;margin:0;cursor:pointer">' + finalIcons.edit + '</button></div>' +
      piSection('Account details', finalIcons.more) +
      piRow('Email', escFinal(pd.fEmail)) +
      piRow('Customer ID', '<span style="font-family:Consolas,monospace">...' + escFinal(String(pd.fCustId || '').replace('...', '').slice(-5) || '9af96') + '</span>') +
      piRow('Phone number', escFinal(pd.fPhone)) +
      piRow('Nationality', escFinal(nationality)) +
      piRow('Language', 'Arabic') +
      piRow('Password', summary.current > 0 ? 'Disabled' : 'Enabled') +
      piSection('National ID ' + finalIcons.shield, finalIcons.more) +
      piRow('ID number', escFinal(pd.fId)) +
      piRow('Expires', escFinal(pd.fIdExpiry)) +
      piRow('Gender', escFinal(pd.gender)) +
      piRow('Date of birth', escFinal(pd.fDob)) +
      piRow('Tahaquq status', piPill('SUCCESS', '#d7fae5', '#16a05f')) +
      piSection('Onboarding data', '') +
      piRow('Date of registration', escFinal(pd.fRegDate)) +
      piSection('Other contact information', finalIcons.plus) +
      piSection('Collections ' + piPill('SUCCESS', '#d7fae5', '#16a05f'), '') +
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 10px;margin:0 0 22px">' +
        piMetric(summary.current + ' days', 'Current overdue', summary.current > 0) +
        piMetric(summary.historical + ' days', 'Historical overdue', summary.historical > 0) +
        piMetric('-', 'Last call status', false) +
        piMetric('SAR ' + summary.amount, 'Overdue amount', summary.current > 0) +
        piMetric('SAR 0.00', 'Collection charge', false) +
        piMetric('SAR 0.00', 'Legal processing fee', false) +
        piMetric('SAR ' + summary.amount, 'Principal amount', summary.current > 0) +
        piMetric('SAR ' + summary.amount, 'Total owed', summary.current > 0) +
      '</div>' +
      piSection('Payment methods', '') + piCard(card0.last4, card0.exp) +
      '</div>';
    if (sidebar) {
      sidebar.style.cssText = 'width:360px;min-width:320px;max-width:34vw;height:100%;overflow-y:auto;overflow-x:hidden;background:#fff;padding:16px 15px;box-sizing:border-box;position:relative';
      sidebar.innerHTML = '<div style="text-align:right;color:#99a5b7;font-size:12px;margin:2px 0 24px;white-space:nowrap">Last updated at 4:55 PM</div><div style="font-size:12.5px;color:#202833;font-weight:900;margin-bottom:16px">TODAY</div>' +
        piNotification('4:53 PM', 'push Notification chat customer new message', 'DELIVERED', false) +
        piNotification('4:53 PM', 'push Notification chat customer new message', 'DELIVERED', false) +
        piNotification('4:53 PM', 'push Notification chat customer new message', 'SENT', true) +
        piNotification('4:53 PM', 'push Notification chat customer new message', 'SENT', false) +
        '<button type="button" style="position:sticky;margin-left:auto;bottom:12px;display:flex;align-items:center;gap:7px;border:0;background:#f1f4f8;color:#253142;border-radius:8px;padding:9px 12px;font-size:12.5px;font-weight:800;box-shadow:0 2px 8px rgba(15,23,42,.08);max-width:145px">' + finalIcons.tune + 'All filters</button>';
    }
  };

  function hintDetails(title, meta, items, tone, open) {
    var color = tone === 'danger' ? '#b42318' : tone === 'ok' ? '#067647' : '#175cd3';
    var dot = tone === 'danger' ? '#ef4444' : tone === 'ok' ? '#16a34a' : '#2e90fa';
    var body = (items || []).map(function(item) {
      return '<li style="margin:0 0 7px;padding-left:2px">' + item + '</li>';
    }).join('');
    return '<details ' + (open ? 'open' : '') + ' style="border-bottom:1px solid #e5ebf2;background:#fff">' +
      '<summary style="list-style:none;cursor:pointer;display:grid;grid-template-columns:18px minmax(0,1fr) auto 18px;align-items:center;gap:10px;padding:15px 20px;color:#0f172a">' +
        '<span style="width:10px;height:10px;border-radius:50%;background:' + dot + ';display:inline-block"></span>' +
        '<span style="font-size:14px;letter-spacing:.05em;text-transform:uppercase;font-weight:900;color:' + color + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escFinal(title) + '</span>' +
        '<span style="font-size:12px;color:#7b8798;font-weight:800;white-space:nowrap">' + escFinal(meta || '') + '</span>' +
        '<span style="font-size:17px;color:#8b98a8">&#9662;</span>' +
      '</summary>' +
      '<div style="padding:0 20px 16px 48px;color:#334155;font-size:13px;line-height:1.55">' +
        '<ul style="margin:0;padding-left:18px">' + body + '</ul>' +
      '</div>' +
    '</details>';
  }
  // ── Scenario type classifier ──────────────────────────────────────────────
  function scenarioTypeForHints(topic) {
    var t = String(topic || '').toLowerCase();
    if (/block/.test(t)) return 'blocked';
    if (/reject|not approv|declin|checkout/.test(t)) return 'rejection';
    return 'general';
  }

  // ── 4-card scenario hint renderer (matches training scenario slides) ────────
  function renderPracticalHints(topic) {
    var listEl = document.getElementById('hintsList');
    var lblEl  = document.getElementById('hintTopicLabel');
    var barEl  = document.getElementById('hintsQaBar');
    if (!listEl) return;

    var type  = scenarioTypeForHints(topic);
    var label = type === 'blocked' ? 'Account Blocked' : type === 'rejection' ? 'Order Rejection' : (topic || 'Active case');

    if (lblEl) lblEl.textContent = label;
    if (barEl) {
      barEl.innerHTML =
        '<span style="font-size:12px;font-weight:700;color:#0f172a">' + escFinal(label) + '</span>' +
        '<span style="font-size:11px;color:#64748b;margin-left:8px">Follow the 4-step framework for every case.</span>';
    }

    var investigateItems = type === 'blocked'
      ? ['What should you check first in CRM?', 'Hint: account status, Events tab, overdue status.']
      : ['What should you check first in CRM?', 'Hint: Events tab — REJECTION event with reason.', 'Check Personal Info: collections, overdue days.'];

    var routeItems = type === 'blocked'
      ? ['Search HelpJuice for: BNPL Rejections.', 'Find the actionable vs. non-actionable section.', 'Draft your guidance based on the block reason.']
      : ['Search HelpJuice for: BNPL Rejections.', 'Find the actionable vs. non-actionable section.', 'Draft your guidance based on the rejection reason.'];

    function card(num, title, bullets) {
      return (
        '<div style="border:1px solid #e2e8f0;border-radius:12px;background:#fff;padding:18px 20px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px">' +
          '<div style="display:flex;align-items:center;gap:10px">' +
            '<span style="display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;background:#0f172a;color:#fff;font-size:12px;font-weight:900;flex-shrink:0">' + num + '</span>' +
            '<span style="font-size:13.5px;font-weight:900;color:#0f172a">' + escFinal(title) + '</span>' +
          '</div>' +
          '<ul style="margin:0;padding:0 0 0 14px;list-style:disc;color:#475569;font-size:12.5px;line-height:1.7">' +
            bullets.map(function(b) { return '<li>' + escFinal(b) + '</li>'; }).join('') +
          '</ul>' +
        '</div>'
      );
    }

    listEl.innerHTML =
      '<div data-scenario-hints="1" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px;height:100%;overflow:auto;background:#f8fafc;box-sizing:border-box">' +
        card('1', 'Frame the Issue', [
          "What is the customer's surface issue?",
          'What is their real need?',
          'Is this emotional or informational?'
        ]) +
        card('2', 'Investigate', investigateItems) +
        card('3', 'Route — find it in HJ', routeItems) +
        card('4', 'Transfer the confidence', [
          'How do you confirm the customer understands next steps?',
          'How do you ensure they feel reassured before closing?'
        ]) +
      '</div>';
  }
  window.__renderNewQaHints = renderPracticalHints;
  window._updateHints = function(topic, mood) { renderPracticalHints(topic, mood); };
  if (window.__newQaHintsInterval) {
    clearInterval(window.__newQaHintsInterval);
    window.__newQaHintsInterval = null;
  }
  if (window.__newQaBodyObserver && window.__newQaBodyObserver.disconnect) {
    window.__newQaBodyObserver.disconnect();
    window.__newQaBodyObserver = null;
  }
  function enforcePracticalHints() {
    var listEl = document.getElementById('hintsList');
    if (!listEl) return;
    if (!listEl.querySelector('[data-scenario-hints="1"]')) {
      var ticket = activeTicketFinal();
      renderPracticalHints(ticket && ticket.topic);
    }
  }
  if (typeof window.switchDetailsTab === 'function' && !window.switchDetailsTab.__practicalHintsWrap) {
    var prevSwitchDetailsForPractical = window.switchDetailsTab;
    window.switchDetailsTab = function(tab, btn) {
      var result = prevSwitchDetailsForPractical.apply(this, arguments);
      if (tab === 'hints') {
        setTimeout(enforcePracticalHints, 0);
        setTimeout(enforcePracticalHints, 120);
      }
      return result;
    };
    window.switchDetailsTab.__practicalHintsWrap = true;
  }
  if (!window.__practicalHintsClickFix) {
    document.addEventListener('click', function(ev) {
      var tab = ev.target && ev.target.closest ? ev.target.closest('[data-tab="hints"]') : null;
      if (tab) {
        setTimeout(enforcePracticalHints, 0);
        setTimeout(enforcePracticalHints, 120);
      }
    }, true);
    window.__practicalHintsClickFix = true;
  }
  if (!window.__practicalHintsInterval) window.__practicalHintsInterval = setInterval(enforcePracticalHints, 400);
  enforcePracticalHints();

  function repairArabicComposerFinal() {
    var good = window.TABBY_AR_PLACEHOLDER || TABBY_AR_PLACEHOLDER;
    Array.prototype.forEach.call(document.querySelectorAll('#agentInput, textarea.chat-textarea'), function(input) {
      if (!input) return;
      var id = input.id || '';
      if (id === 'agentInput' || id === 'agentInput1' || !/agentInput[2-4]/.test(id)) {
        if (!input.classList.contains('note-mode')) input.placeholder = good;
        input.style.direction = 'rtl';
        input.style.textAlign = 'right';
        input.style.unicodeBidi = 'plaintext';
        if (/ط·|ط¸|ظ¾|â€|آ·|آ£|آ§|آ±|آ¶|آ³|آµ|آ»|آ«/.test(input.value || '')) input.value = '';
      }
    });
  }
  repairArabicComposerFinal();
  if (!window.__arabicComposerRepairInterval) window.__arabicComposerRepairInterval = setInterval(repairArabicComposerFinal, 600);
  if (!window.__refundReceiptRepairInterval) window.__refundReceiptRepairInterval = setInterval(patchVisibleRefundReceiptsFinal, 600);

  var active = activeTicketFinal();
  var activeOrders = window._ticketOrders && window._ticketOrders[window._activeTicketIndex || 1];
  if (activeOrders) activeOrders.forEach(decorateFinal);
  if (activeOrders && activeOrders[0]) {
    if (typeof window._populateEvents === 'function') window._populateEvents(activeOrders[0], active && active.topic);
    window._populatePersonal(activeOrders[0], active && active.customer_name);
  }


// ── Unified switchTicketTab wrapper ──────────────────────────
var _baseSwitchTicketTab = window.switchTicketTab || switchTicketTab;
window.switchTicketTab = function(tabNum) {
  window._activeTicketIndex = tabNum;
  _baseSwitchTicketTab(tabNum);
  if (typeof closeDynamicProductTabs === 'function') closeDynamicProductTabs();
  if (typeof refreshTicketContext === 'function') refreshTicketContext(tabNum);
  if (typeof _populateTicketTab === 'function') _populateTicketTab();
};

// ── Unified switchDetailsTab wrapper ─────────────────────────
var _baseSwitchDetailsTab = window.switchDetailsTab || switchDetailsTab;
window.switchDetailsTab = function(tab, btn) {
  _baseSwitchDetailsTab(tab, btn);
  if (tab === 'details2' && typeof window._renderDetails2 === 'function') window._renderDetails2();
  if (typeof _populateTicketTab === 'function') _populateTicketTab(tab);
  if (typeof refreshTicketContext === 'function') refreshTicketContext();
  if (tab === 'hints' && typeof renderPracticalHints === 'function') {
    var tk = typeof getTicket === 'function' ? getTicket(activeTicketIndex ? activeTicketIndex() : 1) : null;
    renderPracticalHints(tk ? tk.topic : '');
  }
};



// Initial bootstrap
if (typeof refreshTicketContext === 'function') refreshTicketContext(activeTicketIndex ? activeTicketIndex() : 1);


// ─────────────────────────────────────────────────────────────────────────
// Section 15: CSS normalizer (2300ms setTimeout — keep wrapped)
// ─────────────────────────────────────────────────────────────────────────
setTimeout(function installRealCrmPixelNormalizer() {

  function setImp(el, prop, value) {
    if (el && el.style) el.style.setProperty(prop, value, 'important');
  }
  function normalizeTabStrip() {
    var strip = document.getElementById('detailsTopTabs') || document.querySelector('.details-top-tabs, .details-tabs');
    if (!strip) return;
    setImp(strip, 'height', '56px');
    setImp(strip, 'min-height', '56px');
    setImp(strip, 'background', '#f2f5f7');
    setImp(strip, 'padding', '0 22px');
    setImp(strip, 'align-items', 'flex-end');
    Array.prototype.forEach.call(strip.querySelectorAll('.details-top-tab'), function(btn) {
      setImp(btn, 'height', '42px');
      setImp(btn, 'border-radius', '8px 8px 0 0');
      setImp(btn, 'font-size', '14px');
      setImp(btn, 'font-weight', btn.classList.contains('active') ? '700' : '500');
      setImp(btn, 'background', btn.classList.contains('active') ? '#fff' : 'transparent');
      setImp(btn, 'color', btn.classList.contains('active') ? '#11151a' : '#7f8b99');
    });
  }
  function normalizeOrderDetails() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab-content[id^="tab-prod-"], .prod-detail-tab'), function(panel) {
      if (!panel) return;
      setImp(panel, 'background', '#fff');
      setImp(panel, 'overflow', 'hidden');
      setImp(panel, 'min-height', '0');
      if (panel.classList.contains('active')) {
        setImp(panel, 'display', 'flex');
        setImp(panel, 'flex-direction', 'row');
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll('.ord-detail-left'), function(el) {
      setImp(el, 'padding', '18px 24px');
      setImp(el, 'background', '#fff');
      setImp(el, 'border-right', '1px solid #d8e0eb');
      setImp(el, 'overflow-y', 'auto');
      setImp(el, 'min-width', '0');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.ord-detail-right'), function(el) {
      setImp(el, 'width', '350px');
      setImp(el, 'min-width', '350px');
      setImp(el, 'padding', '18px 24px');
      setImp(el, 'background', '#fff');
      setImp(el, 'overflow-y', 'auto');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.ord-row'), function(row) {
      setImp(row, 'padding', '6px 0');
      setImp(row, 'border-bottom', '0');
      setImp(row, 'font-size', '13px');
      setImp(row, 'line-height', '18px');
      setImp(row, 'align-items', 'center');
      var spans = row.querySelectorAll('span');
      if (spans[0]) {
        setImp(spans[0], 'color', '#7f8b99');
        setImp(spans[0], 'font-weight', '600');
      }
      if (spans.length > 1) {
        setImp(spans[spans.length - 1], 'color', spans[spans.length - 1].style.color || '#1d2329');
        setImp(spans[spans.length - 1], 'font-weight', '600');
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll('.pdt-receipt-card'), function(card) {
      setImp(card, 'margin', '8px 28px 14px');
      setImp(card, 'border', '1px solid #e9eff5');
      setImp(card, 'border-radius', '8px');
      setImp(card, 'background', '#fff');
      setImp(card, 'box-shadow', '0 1px 2px rgba(29,35,41,.035)');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.pdt-row'), function(row) {
      setImp(row, 'padding', '6px 28px');
      setImp(row, 'font-size', '13px');
      setImp(row, 'line-height', '18px');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.pdt-section'), function(section) {
      setImp(section, 'font-size', '13px');
      setImp(section, 'padding', '12px 28px 6px');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.pdt-event-desc, .pdt-event-amt'), function(el) {
      setImp(el, 'font-size', '13px');
      setImp(el, 'line-height', '18px');
    });
  }
  function normalizeShell() {
    document.body.classList.add('real-crm-simulator');
    var chat = document.querySelector('.chat-wrapper');
    if (chat) {
      setImp(chat, 'width', '400px');
      setImp(chat, 'min-width', '400px');
      setImp(chat, 'max-width', '400px');
    }
    var header = document.querySelector('.chat-panel-header');
    if (header) {
      setImp(header, 'height', '64px');
      setImp(header, 'min-height', '64px');
      setImp(header, 'padding', '10px 24px');
    }
    Array.prototype.forEach.call(document.querySelectorAll('.chat-msgs'), function(el) {
      setImp(el, 'padding', '14px 24px 10px');
      setImp(el, 'background', '#fff');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.msg-customer-bubble, .assistant-bubble, .msg-agent-bubble'), function(el) {
      setImp(el, 'border-radius', '8px');
      setImp(el, 'font-size', '13px');
      setImp(el, 'line-height', '21px');
      setImp(el, 'max-width', '86%');
    });
    normalizeTabStrip();
    normalizeOrderDetails();
  }
  normalizeShell();
  if (!window.__realCrmPixelInterval) window.__realCrmPixelInterval = setInterval(normalizeShell, 700);
}, 2300);

// ═══════════════════════════════════════════════════════
// TRAINEE INBOX — popup receiver for manager messages
// ═══════════════════════════════════════════════════════

(function initTraineeInbox() {
  var _seenMessages = {};   // id → true, tracks what we've shown
  var _openPopups = {};     // id → DOM element
  var _minimized = false;
  var _announcementSeen = {};

  function escHtml(s) {
    var d = document.createElement('div');
    d.textContent = String(s == null ? '' : s);
    return d.innerHTML;
  }

  function apiInbox(action, payload) {
    return fetch('/api/?api=' + action, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload || {})
    }).then(function(r){ return r.json(); }).catch(function(){ return {ok:false}; });
  }

  // ── Send heartbeat + poll inbox every 15 seconds ───────────
  function pollInbox() {
    apiInbox('poll_inbox').then(function(d) {
      if (!d.ok || !d.messages) return;
      d.messages.forEach(function(msg) {
        if (_seenMessages[msg.id]) return; // already shown
        if (msg.is_read) { _seenMessages[msg.id] = true; return; } // already read server-side
        _seenMessages[msg.id] = true;
        if (msg.is_announcement) {
          showAnnouncementBanner(msg);
        } else {
          showMessagePopup(msg);
        }
      });
    });
  }

  // ── Announcement banner (non-disruptive, top of app) ───────
  function showAnnouncementBanner(msg) {
    if (_announcementSeen[msg.id]) return;
    _announcementSeen[msg.id] = true;
    var container = document.getElementById('announcementBannerArea');
    if (!container) {
      container = document.createElement('div');
      container.id = 'announcementBannerArea';
      container.style.cssText = 'position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:9990;display:flex;flex-direction:column;gap:6px;padding:10px;pointer-events:none;width:min(100%,640px)';
      document.body.appendChild(container);
    }
    var banner = document.createElement('div');
    banner.style.cssText = 'background:#0f172a;color:#fff;border-radius:8px;padding:10px 14px;font-size:13px;display:flex;align-items:flex-start;gap:10px;box-shadow:0 4px 16px rgba(0,0,0,.25);pointer-events:all;animation:slideDownIn .3s ease';
    banner.innerHTML =
      '<span style="font-size:16px;flex-shrink:0">📢</span>' +
      '<div style="flex:1"><div style="font-weight:700;font-size:11px;letter-spacing:.05em;color:#94a3b8;margin-bottom:3px">FROM YOUR TRAINER</div>' +
      '<div style="line-height:1.5">' + escHtml(msg.body) + '</div></div>' +
      '<button style="background:none;border:none;cursor:pointer;color:#94a3b8;font-size:16px;padding:0;margin-left:4px;flex-shrink:0;line-height:1" onclick="this.closest(\'div[style]\').remove()">✕</button>';
    container.appendChild(banner);
    // Auto-dismiss after 12 seconds
    setTimeout(function(){
      banner.style.opacity = '0'; banner.style.transition = 'opacity .4s';
      setTimeout(function(){ if(banner.parentNode) banner.remove(); }, 400);
    }, 12000);
    // Mark as read (fire-and-forget)
    apiInbox('mark_message_read', {message_id: msg.id});
  }

  // ── Message popup (bottom-right, with reply) ────────────────
  function showMessagePopup(msg) {
    ensurePopupContainer();
    var popup = document.createElement('div');
    popup.id = 'msgpop-' + msg.id;
    popup.className = 'tabby-msg-popup';
    popup.innerHTML =
      '<div class="tabby-msg-popup-hdr">' +
        '<div style="display:flex;align-items:center;gap:8px">' +
          '<span style="font-size:15px">💬</span>' +
          '<div><div style="font-weight:700;font-size:12px;color:#0f172a">Message from Trainer</div>' +
          '<div style="font-size:10px;color:#64748b">' + escHtml(msg.from_name||msg.from_email) + '</div></div>' +
        '</div>' +
        '<div style="display:flex;gap:4px">' +
          '<button class="tabby-msg-popup-btn" onclick="minimizeMsgPopup()" title="Minimize">−</button>' +
          '<button class="tabby-msg-popup-btn" onclick="closeMsgPopup(' + msg.id + ')" title="Close">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="tabby-msg-popup-body">' +
        '<div class="tabby-msg-popup-text">' + escHtml(msg.body) + '</div>' +
        '<div id="msgreplies-' + msg.id + '" class="tabby-msg-popup-replies"></div>' +
        '<div class="tabby-msg-popup-compose">' +
          '<textarea id="msgtxt-' + msg.id + '" placeholder="Type a reply…" rows="2" style="width:100%;border:1px solid #d1d5db;border-radius:6px;padding:7px 10px;font-size:12px;font-family:inherit;resize:none;outline:none;line-height:1.5"></textarea>' +
          '<button onclick="sendMsgPopupReply(' + msg.id + ')" style="margin-top:6px;width:100%;background:#179958;color:#fff;border:none;border-radius:6px;padding:8px;font-size:12px;font-weight:700;cursor:pointer">Send Reply</button>' +
        '</div>' +
      '</div>';
    _openPopups[msg.id] = popup;
    document.getElementById('tabbyMsgPopupContainer').appendChild(popup);
    // Mark as read
    apiInbox('mark_message_read', {message_id: msg.id});
  }

  window.sendMsgPopupReply = function(msgId) {
    var ta = document.getElementById('msgtxt-' + msgId);
    var body = ta ? ta.value.trim() : '';
    if (!body) return;
    apiInbox('reply_message', {message_id: msgId, body: body}).then(function(d){
      if (!d.ok) return;
      if (ta) ta.value = '';
      // Show reply in thread
      var repliesEl = document.getElementById('msgreplies-' + msgId);
      if (repliesEl) {
        var r = document.createElement('div');
        r.style.cssText = 'margin-top:6px;padding:6px 9px;background:#dcfce7;border-radius:6px;font-size:12px;color:#166534;text-align:right';
        r.textContent = body;
        repliesEl.appendChild(r);
      }
    });
  };

  window.closeMsgPopup = function(msgId) {
    var el = document.getElementById('msgpop-' + msgId);
    if (el) { el.style.animation='slideOutRight .2s ease forwards'; setTimeout(function(){ if(el.parentNode) el.remove(); delete _openPopups[msgId]; updateMiniBar(); }, 200); }
    updateMiniBar();
  };

  window.minimizeMsgPopup = function() {
    _minimized = true;
    var c = document.getElementById('tabbyMsgPopupContainer');
    if (c) c.style.display = 'none';
    updateMiniBar();
  };

  function updateMiniBar() {
    var count = Object.keys(_openPopups).length;
    var bar = document.getElementById('tabbyMsgMiniBar');
    if (!bar) return;
    if (count === 0 || (!_minimized)) { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    var badge = bar.querySelector('.tabby-msg-mini-badge');
    if (badge) badge.textContent = count;
  }

  function ensurePopupContainer() {
    if (!document.getElementById('tabbyMsgPopupContainer')) {
      var c = document.createElement('div');
      c.id = 'tabbyMsgPopupContainer';
      c.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:9990;display:flex;flex-direction:column-reverse;gap:12px;max-width:340px;max-height:80vh;overflow:hidden';
      document.body.appendChild(c);
    }
    if (!document.getElementById('tabbyMsgMiniBar')) {
      var bar = document.createElement('button');
      bar.id = 'tabbyMsgMiniBar';
      bar.style.cssText = 'display:none;position:fixed;bottom:24px;right:24px;z-index:9991;background:#179958;color:#fff;border:none;border-radius:24px;padding:8px 16px;font-size:13px;font-weight:700;cursor:pointer;align-items:center;gap:8px;box-shadow:0 4px 16px rgba(23,153,88,.35)';
      bar.innerHTML = '💬 Messages <span class="tabby-msg-mini-badge" style="background:#fff;color:#179958;border-radius:50%;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900">0</span>';
      bar.onclick = function(){
        _minimized = false;
        var c = document.getElementById('tabbyMsgPopupContainer');
        if (c) c.style.display = 'flex';
        bar.style.display = 'none';
      };
      document.body.appendChild(bar);
    }
  }

  // Add CSS
  var style = document.createElement('style');
  style.textContent = [
    '@keyframes slideInRight{from{opacity:0;transform:translateX(40px)}to{opacity:1;transform:none}}',
    '@keyframes slideOutRight{from{opacity:1;transform:none}to{opacity:0;transform:translateX(40px)}}',
    '@keyframes slideDownIn{from{opacity:0;transform:translateX(-50%) translateY(-20px)}to{opacity:1;transform:translateX(-50%) translateY(0)}}',
    '.tabby-msg-popup{background:#fff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.18);overflow:hidden;animation:slideInRight .25s ease;width:320px;max-width:calc(100vw - 48px)}',
    '.tabby-msg-popup-hdr{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0}',
    '.tabby-msg-popup-btn{background:none;border:1px solid #e2e8f0;border-radius:4px;cursor:pointer;color:#64748b;font-size:14px;padding:2px 6px;line-height:1}',
    '.tabby-msg-popup-btn:hover{background:#f1f5f9}',
    '.tabby-msg-popup-body{padding:12px 14px}',
    '.tabby-msg-popup-text{font-size:13px;line-height:1.55;color:#0f172a;padding:8px 10px;background:#f1f5f9;border-radius:8px;margin-bottom:10px}',
    '.tabby-msg-popup-replies{display:flex;flex-direction:column;gap:5px;margin-bottom:8px}',
    '.tabby-msg-popup-compose{}',
  ].join('');
  document.head.appendChild(style);

  // Start polling — wait 5 seconds after page load to avoid cold-start noise
  setTimeout(function(){
    pollInbox();
    setInterval(pollInbox, 15000);
  }, 5000);
})();