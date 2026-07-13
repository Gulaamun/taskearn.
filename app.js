let currentUser = null;
const DEFAULT_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><rect width='100%' height='100%' fill='#e2e8f0'/><text x='50%' y='55%' dominant-baseline='middle' text-anchor='middle' fill='#94a3b8' font-size='42'>?</text></svg>`);

// STRICT ADMIN ACCESSIBILITY SECURITY
const ADMIN_PIN = "1818"; // Set your unique access passcode here

// State variable to manage running task context and countdown updates
let activeTaskData = null;
let countdownInterval = null;

// Key helpers for local database
function keyForUser(username) { 
  return 'user_' + username.toLowerCase().trim(); 
}

function saveUser(userObj) {
  if (!userObj || !userObj.username) return;
  localStorage.setItem(keyForUser(userObj.username), JSON.stringify(userObj));
}

function loadUser(username) {
  if (!username) return null;
  const raw = localStorage.getItem(keyForUser(username));
  return raw ? JSON.parse(raw) : null;
}

function setCurrentUserSession(username, remember) {
  if (!username) {
    localStorage.removeItem('currentUser');
    sessionStorage.removeItem('currentUser');
    return;
  }
  if (remember) {
    localStorage.setItem('currentUser', username);
    sessionStorage.removeItem('currentUser');
  } else {
    sessionStorage.setItem('currentUser', username);
    localStorage.removeItem('currentUser');
  }
}

function getSavedCurrentUser() {
  return sessionStorage.getItem('currentUser') || localStorage.getItem('currentUser') || null;
}

function clearSavedCurrentUser() {
  sessionStorage.removeItem('currentUser'); 
  localStorage.removeItem('currentUser');
}

/* ==================================
    Verification & Withdrawal Queues
   ================================== */
function getVerificationQueue() {
  const queue = localStorage.getItem('verification_queue');
  return queue ? JSON.parse(queue) : [];
}

function saveVerificationQueue(queue) {
  localStorage.setItem('verification_queue', JSON.stringify(queue));
}

function getWithdrawalQueue() {
  const queue = localStorage.getItem('withdrawal_queue');
  return queue ? JSON.parse(queue) : [];
}

function saveWithdrawalQueue(queue) {
  localStorage.setItem('withdrawal_queue', JSON.stringify(queue));
}

// Launches external URL target and triggers modal window setup
function launchTask(targetUrl, taskTitle, amount, forcedHandle) {
  if (!currentUser) { 
    alert('Please login first'); 
    showPage('login'); 
    return; 
  }
  
  window.open(targetUrl, '_blank');
  
  activeTaskData = {
    title: taskTitle,
    amount: amount,
    forcedHandle: forcedHandle
  };

  document.getElementById('modalTaskTitle').innerText = `Proof: ${taskTitle}`;
  document.getElementById('proofHandle').value = forcedHandle ? forcedHandle : `@${currentUser.username}`;
  document.getElementById('proofScreenshot').value = ''; 
  document.getElementById('proofModal').classList.remove('hidden');
}

function closeProofModal() {
  document.getElementById('proofModal').classList.add('hidden');
  activeTaskData = null;
}

// Compiles image upload with user handle and files it into local queue
async function submitTaskProof() {
  const handleVal = document.getElementById('proofHandle').value.trim();
  const fileInput = document.getElementById('proofScreenshot');
  
  if (!handleVal) {
    alert('Please enter your account handle.');
    return;
  }
  if (!fileInput.files || fileInput.files.length === 0) {
    alert('Please upload a screenshot proof.');
    return;
  }

  try {
    const screenshotBase64 = await cropImageFileToBase64(fileInput.files[0], 500);
    const queue = getVerificationQueue();
    
    queue.push({
      id: 'req_' + Date.now(),
      username: currentUser.username,
      taskTitle: activeTaskData.title,
      amount: Number(activeTaskData.amount),
      submittedHandle: handleVal,
      screenshot: screenshotBase64,
      timestamp: new Date().toLocaleString()
    });
    
    saveVerificationQueue(queue);
    alert('Proof with screenshot successfully uploaded! Awaiting manual admin approval.');
    closeProofModal();
  } catch (e) {
    alert('Failed to process screenshot image. Please try another file.');
  }
}

/* ==================================
    WITHDRAWAL FLOW PROCESSOR
   ================================== */
function openWithdrawModal() {
  if (!currentUser) { 
    alert('Please login first'); 
    showPage('login'); 
    return; 
  }
  // Clear modal inputs
  document.getElementById('withdrawAmount').value = '';
  document.getElementById('withdrawBank').value = '';
  document.getElementById('withdrawAccountNum').value = '';
  document.getElementById('withdrawAccountName').value = '';
  
  document.getElementById('withdrawModal').classList.remove('hidden');
}

function closeWithdrawModal() {
  document.getElementById('withdrawModal').classList.add('hidden');
}

function submitWithdrawalRequest() {
  const amount = Number(document.getElementById('withdrawAmount').value);
  const bank = document.getElementById('withdrawBank').value;
  const accNum = document.getElementById('withdrawAccountNum').value.trim();
  const accName = document.getElementById('withdrawAccountName').value.trim();

  // 1. Validation checks
  if (!amount || !bank || !accNum || !accName) {
    alert('Please fill out all bank withdrawal details.');
    return;
  }

  if (amount < 10000) {
    alert('Minimum withdrawal amount is ₦10,000.');
    return;
  }

  if (amount > 1000000) {
    alert('Maximum withdrawal amount is ₦1,000,000.');
    return;
  }

  if (accNum.length !== 10 || isNaN(accNum)) {
    alert('Please enter a valid 10-digit account number.');
    return;
  }

  if (amount > currentUser.balance) {
    alert(`Insufficient balance. Your current balance is ₦${Number(currentUser.balance).toFixed(0)}.`);
    return;
  }

  // 2. Process debit immediately (prevent double spending)
  currentUser.balance = Number(currentUser.balance) - amount;
  pushHistory(`Withdrawal Request (Pending)`, -amount);
  saveUser(currentUser);

  // 3. File withdrawal in queue
  const wQueue = getWithdrawalQueue();
  wQueue.push({
    id: 'wdr_' + Date.now(),
    username: currentUser.username,
    amount: amount,
    bank: bank,
    accountNumber: accNum,
    accountName: accName,
    timestamp: new Date().toLocaleString()
  });
  saveWithdrawalQueue(wQueue);

  alert(`Withdrawal request of ₦${amount.toLocaleString()} submitted successfully! Deducted from balance and awaiting admin payout.`);
  closeWithdrawModal();
  updateBalanceView();
  renderHistory();
}

/* ==================================
    Interface Control Matrix
   ================================== */
function hideAllPages() {
  document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
}

function showPage(name) {
  hideAllPages();
  if (name === 'signup') document.getElementById('signupPage').classList.remove('hidden');
  if (name === 'login') document.getElementById('loginPage').classList.remove('hidden');
  if (name === 'main') document.getElementById('mainPage').classList.remove('hidden');
  if (name === 'tasks') document.getElementById('tasksPage').classList.remove('hidden');
  if (name === 'profile') document.getElementById('profilePage').classList.remove('hidden');
  if (name === 'admin') openAdminPanel(); 
  
  clearMessages();
  syncSidePanel();
  
  if (name === 'main') {
    startCountdownLoop();
  } else {
    clearInterval(countdownInterval);
  }
}

/* ==================================
    Image Processing Context
   ================================== */
function cropImageFileToBase64(file, size = 400) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => {
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Read failed'));
    reader.readAsDataURL(file);
  });
}

/* ==================================
    Validation & Notification Handlers
   ================================== */
function showMessage(id, text, isError = true) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!text) { el.classList.add('hidden'); el.innerText = ''; return; }
  el.classList.remove('hidden');
  el.classList.toggle('error', isError);
  el.classList.toggle('success', !isError);
  el.innerText = text;
}

function clearMessages() {
  showMessage('regMsg', '');
  showMessage('loginMsg', '');
  const profMsg = document.getElementById('profileMsg');
  if (profMsg) profMsg.innerText = '';
}

/* ==================================
    Authentication Execution Flows
   ================================== */
async function handleSignup() {
  showMessage('regMsg', '');
  const user = document.getElementById('regUsername').value.trim();
  const pass = document.getElementById('regPassword').value;
  const confirm = document.getElementById('regConfirm').value;
  const email = document.getElementById('regEmail').value.trim();
  const phone = document.getElementById('regPhone').value.trim();
  const file = document.getElementById('regPic').files[0];

  if (!user || !pass || !confirm || !email || !phone) {
    showMessage('regMsg', 'Please fill all fields.');
    return;
  }
  if (pass !== confirm) {
    showMessage('regMsg', 'Passwords do not match.');
    return;
  }
  if (loadUser(user)) {
    showMessage('regMsg', 'Username already exists.');
    return;
  }

  try {
    let picData = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><rect width='100%' height='100%' fill='#e2e8f0'/><text x='50%' y='55%' dominant-baseline='middle' text-anchor='middle' fill='#94a3b8' font-size='42'>${user.slice(0,1).toUpperCase()}</text></svg>`);
    if (file) {
      picData = await cropImageFileToBase64(file, 300);
    }
    const userObj = {
      username: user,
      password: pass,
      email,
      phone,
      picture: picData,
      balance: 0,
      history: [],
      lastClaimTimestamp: null
    };
    saveUser(userObj);
    showMessage('regMsg', 'Signup successful! Switching to login...', false);
    
    document.getElementById('regUsername').value = ''; 
    document.getElementById('regPassword').value = ''; 
    document.getElementById('regConfirm').value = '';
    document.getElementById('regEmail').value = ''; 
    document.getElementById('regPhone').value = ''; 
    document.getElementById('regPic').value = '';
    
    document.getElementById('regPassword').type = 'password';
    document.getElementById('regConfirm').type = 'password';
    document.getElementById('showRegPasswordChk').checked = false;

    setTimeout(() => { showPage('login'); }, 800);
  } catch (err) {
    showMessage('regMsg', 'Failed to process image file.');
  }
}

function handleLogin() {
  showMessage('loginMsg', '');
  const username = document.getElementById('loginUser').value.trim();
  const pass = document.getElementById('loginPass').value;
  const remember = document.getElementById('rememberChk').checked;

  if (!username || !pass) {
    showMessage('loginMsg', 'Fill username & password.');
    return;
  }
  const userObj = loadUser(username);
  if (!userObj || userObj.password !== pass) {
    showMessage('loginMsg', 'Invalid username or password.');
    return;
  }

  currentUser = userObj;
  setCurrentUserSession(currentUser.username, remember);
  
  document.getElementById('loginPass').type = 'password';
  document.getElementById('showLoginPasswordChk').checked = false;

  loadMainUI();
}

function performLogout() {
  if (!currentUser) return;
  saveUser(currentUser);
  currentUser = null;
  clearSavedCurrentUser();
  showPage('login');
}

/* ==================================
    Balance Ledger & Metric Engines
   ================================== */
function pushHistory(type, amount) {
  if (!currentUser) return;
  currentUser.history = currentUser.history || [];
  currentUser.history.unshift({
    type,
    amount: Number(amount),
    timestamp: new Date().toLocaleString()
  });
  if (currentUser.history.length > 100) currentUser.history.length = 100;
  saveUser(currentUser);
}

function renderHistory() {
  const box = document.getElementById('historyBox');
  if (!box) return;
  box.innerHTML = '';
  if (!currentUser || !currentUser.history || currentUser.history.length === 0) {
    box.innerHTML = '<div class="muted center">No transactions yet.</div>';
    return;
  }
  currentUser.history.forEach(entry => {
    const div = document.createElement('div'); div.className = 'entry';
    const isNegative = entry.amount < 0;
    const colorStyle = isNegative ? 'color:#ef4444;' : 'color:var(--success);';
    const amountSign = isNegative ? `-₦${Math.abs(entry.amount).toFixed(0)}` : `₦${Number(entry.amount).toFixed(0)}`;
    
    div.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; padding: 6px 0; border-bottom: 1px solid #f1f5f9;">
        <div>
          <div class="type" style="font-weight:600; font-size:13px;">${entry.type}</div>
          <div class="muted" style="font-size:11px">${entry.timestamp}</div>
        </div>
        <div style="font-weight:700; ${colorStyle}">${amountSign}</div>
      </div>
    `;
    box.appendChild(div);
  });
}

function updateBalanceView() {
  const displayVal = currentUser ? Number(currentUser.balance).toFixed(0) : '0';
  
  const balText = document.getElementById('balText');
  if (balText) balText.innerText = `₦${Number(displayVal).toLocaleString()}`;

  const sideBal = document.getElementById('sideBal');
  if (sideBal) sideBal.innerText = `₦${Number(displayVal).toLocaleString()}`;

  const statusMsg = document.getElementById('statusMsg');
  if (statusMsg) statusMsg.innerText = currentUser ? 'Logged in' : 'Not logged in';
}

/* ==================================
    PRECISE 24-HOUR DAILY REWARD SYSTEM
   ================================== */
function claimDailyReward() {
  if (!currentUser) return;

  const now = Date.now();
  const lastClaim = currentUser.lastClaimTimestamp || 0;
  const timeDiff = now - lastClaim;
  const cooldown = 24 * 60 * 60 * 1000;

  if (timeDiff < cooldown) {
    const timeRemaining = cooldown - timeDiff;
    alert(`Too early! You must wait another ${formatTime(timeRemaining)} before claiming.`);
    return;
  }

  currentUser.balance = Number(currentUser.balance) + 100;
  currentUser.lastClaimTimestamp = now;
  pushHistory('Daily Reward Claim', 100);
  saveUser(currentUser);
  
  alert('Claim Successful! ₦100 added to your balance.');
  
  updateBalanceView();
  renderHistory();
  updateDailyCountdownView();
}

function startCountdownLoop() {
  clearInterval(countdownInterval);
  updateDailyCountdownView();
  countdownInterval = setInterval(updateDailyCountdownView, 1000);
}

function updateDailyCountdownView() {
  const btn = document.getElementById('dailyClaimBtn');
  const infoText = document.getElementById('dailyCountdownText');
  if (!btn || !infoText || !currentUser) return;

  const now = Date.now();
  const lastClaim = currentUser.lastClaimTimestamp || 0;
  const timeDiff = now - lastClaim;
  const cooldown = 24 * 60 * 60 * 1000;

  if (timeDiff < cooldown) {
    const remaining = cooldown - timeDiff;
    btn.disabled = true;
    btn.innerText = `Locked: ${formatTime(remaining)}`;
    infoText.innerText = "You have already claimed today's reward. Please wait for the cooldown to expire.";
  } else {
    btn.disabled = false;
    btn.innerText = "Claim ₦100 Now";
    infoText.innerText = "Your daily reward is ready! Click below to claim ₦100.";
  }
}

function formatTime(ms) {
  const totalSecs = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  return `${hrs.toString().padStart(2, '0')}h ${mins.toString().padStart(2, '0')}m ${secs.toString().padStart(2, '0')}s`;
}

/* ==================================
    Action Interceptors (Demo Deposit)
   ================================== */
function doDeposit() {
  if (!currentUser) { alert('Please login first'); showPage('login'); return; }
  currentUser.balance = Number(currentUser.balance) + 10000; // Crediting ₦10k for easy testing
  pushHistory('Demo Deposit Added', 10000);
  saveUser(currentUser);
  renderHistory(); 
  updateBalanceView();
}

/* ==================================
    Administrative Security PIN check
   ================================== */
function requestAdminAccess() {
  const inputPin = prompt("Enter Admin Security PIN to access the Dashboard:");
  if (inputPin === ADMIN_PIN) {
    showPage('admin');
  } else {
    alert("Unauthorized. Access Denied.");
  }
}

/* ==================================
    Administrative Verification Engine
   ================================== */
function getAllRegisteredUsers() {
  const users = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key.startsWith('user_')) {
      try {
        const userData = JSON.parse(localStorage.getItem(key));
        if (userData && userData.username) {
          users.push(userData);
        }
      } catch (e) {
        console.error("Error parsing key: " + key);
      }
    }
  }
  return users;
}

function openAdminPanel() {
  document.getElementById('adminPage').classList.remove('hidden');
  renderAdminUserDirectory();
  renderPendingVerificationTasks();
  renderPendingWithdrawals();
}

// Admin approves task
function approvePendingTask(requestId) {
  let queue = getVerificationQueue();
  const taskRequestIndex = queue.findIndex(t => t.id === requestId);
  
  if (taskRequestIndex === -1) return;
  const request = queue[taskRequestIndex];
  
  const userToCredit = loadUser(request.username);
  if (userToCredit) {
    userToCredit.balance = Number(userToCredit.balance) + Number(request.amount);
    userToCredit.history = userToCredit.history || [];
    userToCredit.history.unshift({
      type: `Completed: ${request.taskTitle}`,
      amount: Number(request.amount),
      timestamp: new Date().toLocaleString()
    });
    
    localStorage.setItem(keyForUser(userToCredit.username), JSON.stringify(userToCredit));
    
    if (currentUser && currentUser.username.toLowerCase() === userToCredit.username.toLowerCase()) {
      currentUser = userToCredit;
      updateBalanceView();
      renderHistory();
    }
  }
  
  queue.splice(taskRequestIndex, 1);
  saveVerificationQueue(queue);
  
  renderPendingVerificationTasks();
  renderAdminUserDirectory();
  alert(`Approved successfully! ${request.username} has been credited ₦${request.amount}.`);
}

function rejectPendingTask(requestId) {
  let queue = getVerificationQueue();
  queue = queue.filter(t => t.id !== requestId);
  saveVerificationQueue(queue);
  
  renderPendingVerificationTasks();
  alert('Proof submission rejected.');
}

// --- ADMIN WITHDRAWAL LOGIC ---
function approveWithdrawal(withdrawalId) {
  let queue = getWithdrawalQueue();
  const itemIndex = queue.findIndex(w => w.id === withdrawalId);
  if (itemIndex === -1) return;

  const item = queue[itemIndex];
  const userObj = loadUser(item.username);

  if (userObj) {
    // Update the record of the pending ledger line to "Completed"
    userObj.history = userObj.history || [];
    const pendingItem = userObj.history.find(h => h.type === "Withdrawal Request (Pending)" && h.amount === -item.amount);
    if (pendingItem) {
      pendingItem.type = `Withdrawal Paid Out (${item.bank})`;
    }
    saveUser(userObj);

    if (currentUser && currentUser.username.toLowerCase() === userObj.username.toLowerCase()) {
      currentUser = userObj;
      renderHistory();
    }
  }

  // Remove from admin dashboard list
  queue.splice(itemIndex, 1);
  saveWithdrawalQueue(queue);

  renderPendingWithdrawals();
  renderAdminUserDirectory();
  alert(`Withdrawal of ₦${item.amount.toLocaleString()} approved and logged! Please manually transfer funds to: ${item.accountNumber} (${item.bank}).`);
}

function rejectWithdrawal(withdrawalId) {
  let queue = getWithdrawalQueue();
  const itemIndex = queue.findIndex(w => w.id === withdrawalId);
  if (itemIndex === -1) return;

  const item = queue[itemIndex];
  const userObj = loadUser(item.username);

  // Return funds back to user balance on reject
  if (userObj) {
    userObj.balance = Number(userObj.balance) + Number(item.amount);
    userObj.history = userObj.history || [];
    userObj.history.unshift({
      type: `Withdrawal Rejected (Refunded)`,
      amount: Number(item.amount),
      timestamp: new Date().toLocaleString()
    });
    saveUser(userObj);

    if (currentUser && currentUser.username.toLowerCase() === userObj.username.toLowerCase()) {
      currentUser = userObj;
      updateBalanceView();
      renderHistory();
    }
  }

  queue.splice(itemIndex, 1);
  saveWithdrawalQueue(queue);

  renderPendingWithdrawals();
  renderAdminUserDirectory();
  alert(`Withdrawal request rejected. ₦${item.amount.toLocaleString()} has been returned to ${item.username}'s account.`);
}

function renderPendingWithdrawals() {
  const wBox = document.getElementById('adminWithdrawalQueue');
  if (!wBox) return;

  wBox.innerHTML = `
    <h3 style="margin:20px 0 10px 0; font-size:16px; color:#ef4444;">📥 Pending Cashout Requests</h3>
  `;

  const queue = getWithdrawalQueue();
  if (queue.length === 0) {
    wBox.innerHTML += `
      <div class="muted center" style="padding: 20px; border: 1px dashed #cbd5e1; border-radius:10px; background:#f8fafc;">
        No pending withdrawals are currently waiting.
      </div>
    `;
    return;
  }

  queue.forEach(item => {
    const div = document.createElement('div');
    div.style = "border: 1px solid #fecaca; border-radius:10px; padding:15px; background:#fffcfc; margin-bottom:12px; box-shadow:0 2px 4px rgba(0,0,0,0.02);";

    div.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="font-weight:700; font-size:14px;">👤 User: ${item.username}</span>
        <span style="font-weight:800; color:#ef4444;">₦${item.amount.toLocaleString()}</span>
      </div>
      <div style="font-size:13px; color:#475569; margin-bottom:10px; line-height: 1.5;">
        <div><strong>Bank:</strong> ${item.bank}</div>
        <div><strong>Account Number:</strong> <span style="background:#f1f5f9; padding:2px 6px; border-radius:4px; font-family:monospace; font-weight:700;">${item.accountNumber}</span></div>
        <div><strong>Account Name:</strong> ${item.accountName}</div>
        <div class="muted" style="font-size:11px; margin-top:4px;">Requested: ${item.timestamp}</div>
      </div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-success" style="padding:6px 12px; font-size:12px; flex:1;" onclick="approveWithdrawal('${item.id}')">✓ Pay & Complete</button>
        <button class="btn" style="padding:6px 12px; font-size:12px; background:#ef4444; color:#fff; flex:1;" onclick="rejectWithdrawal('${item.id}')">✗ Reject & Refund</button>
      </div>
    `;
    wBox.appendChild(div);
  });
}

// Render normal verification tasks
function renderPendingVerificationTasks() {
  const queueBox = document.getElementById('adminVerificationQueue');
  if (!queueBox) return;
  
  queueBox.innerHTML = `
    <h3 style="margin:20px 0 10px 0; font-size:16px;">⏱️ Pending Tasks Awaiting Verification</h3>
  `;
  
  const queue = getVerificationQueue();
  if (queue.length === 0) {
    queueBox.innerHTML += `
      <div class="muted center" style="padding: 20px; border: 1px dashed #cbd5e1; border-radius:10px; background:#f8fafc;">
        No submissions are currently waiting for verification.
      </div>
    `;
    return;
  }
  
  queue.forEach(item => {
    const div = document.createElement('div');
    div.style = "border: 1px solid #e2e8f0; border-radius:10px; padding:15px; background:#fff; margin-bottom:12px; box-shadow:0 2px 4px rgba(0,0,0,0.02);";
    
    const screenshotHtml = item.screenshot 
      ? `<div style="margin:10px 0;"><strong style="display:block; margin-bottom:4px;">Screenshot Proof:</strong><img src="${item.screenshot}" style="max-width:100%; border-radius:8px; border:1px solid #cbd5e1; max-height:220px; object-fit:contain; cursor:pointer;" onclick="window.open('${item.screenshot}', '_blank')"></div>`
      : '';

    div.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="font-weight:700; font-size:14px; color:#1e293b;">👤 User: ${item.username}</span>
        <span style="font-weight:800; color:#10b981;">₦${item.amount}</span>
      </div>
      <div style="font-size:13px; color:#475569; margin-bottom:10px;">
        <div><strong>Task:</strong> ${item.taskTitle}</div>
        <div><strong>Submitted Handle:</strong> <span style="background:#f1f5f9; padding:2px 6px; border-radius:4px; font-family:monospace; color:#ef4444;">${item.submittedHandle}</span></div>
        ${screenshotHtml}
        <div class="muted" style="font-size:11px; margin-top:4px;">Time Submitted: ${item.timestamp}</div>
      </div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-success" style="padding:6px 12px; font-size:12px; flex:1;" onclick="approvePendingTask('${item.id}')">✓ Approve & Pay</button>
        <button class="btn" style="padding:6px 12px; font-size:12px; background:#ef4444; color:#fff; flex:1;" onclick="rejectPendingTask('${item.id}')">✗ Reject</button>
      </div>
    `;
    queueBox.appendChild(div);
  });
}

function renderAdminUserDirectory() {
  const container = document.getElementById('adminUserList');
  if (!container) return;
  
  container.innerHTML = `
    <h3 style="margin:0 0 10px 0; font-size:16px;">👤 Global User Account Directory</h3>
  `;

  const allUsers = getAllRegisteredUsers();
  if (allUsers.length === 0) {
    container.innerHTML += '<div class="muted center" style="padding:20px;">No registered accounts found in local database.</div>';
    return;
  }
  
  allUsers.forEach(user => {
    const row = document.createElement('div');
    row.className = 'admin-row';
    
    let historyMarkup = '<div class="muted">No transactions executed yet.</div>';
    if (user.history && user.history.length > 0) {
      historyMarkup = user.history.map(h => 
        `<div style="margin-bottom:4px;">• <strong>${h.type}</strong>: ₦${h.amount} <span class="muted">(${h.timestamp})</span></div>`
      ).join('');
    }
    
    row.innerHTML = `
      <div class="admin-header">
        <div style="display:flex; align-items:center; gap:10px;">
          <img src="${user.picture || DEFAULT_SVG}" class="profile-pic" style="width:36px; height:36px;" alt="" />
          <span style="font-weight:700; color:#1e293b;">${user.username}</span>
        </div>
        <div style="font-weight:800; color:var(--success);">₦${Number(user.balance).toFixed(0)}</div>
      </div>
      
      <div class="admin-details">
        <div><span class="muted">Email:</span> ${user.email || '—'}</div>
        <div><span class="muted">Phone:</span> ${user.phone || '—'}</div>
        <div><span class="muted">Last Claimed:</span> ${user.lastClaimTimestamp ? new Date(user.lastClaimTimestamp).toLocaleString() : 'Never Claimed'}</div>
        <div><span class="muted">Password (Demo):</span> <code>${user.password}</code></div>
      </div>
      
      <div style="margin-top:4px;">
        <div class="muted" style="font-size:11px; margin-bottom:4px; font-weight:700;">Activity Logs:</div>
        <div class="admin-history-preview">${historyMarkup}</div>
      </div>
    `;
    container.appendChild(row);
  });
}

/* ==================================
    UI Sync Dynamics with Safe Elements
   ================================== */
function fillProfileDisplays() {
  const pic = (currentUser && currentUser.picture) ? currentUser.picture : DEFAULT_SVG;
  
  const miniPic = document.getElementById('miniPic');
  if (miniPic) miniPic.src = pic;

  const profileDisplayPic = document.getElementById('profileDisplayPic');
  if (profileDisplayPic) profileDisplayPic.src = pic;

  const sidePic = document.getElementById('sidePic');
  if (sidePic) sidePic.src = pic;
  
  const profileName = document.getElementById('profileName');
  if (profileName) profileName.innerText = currentUser ? currentUser.username : '';

  const profileEmail = document.getElementById('profileEmail');
  if (profileEmail) profileEmail.innerText = currentUser ? currentUser.email : '';

  const profilePhone = document.getElementById('profilePhone');
  if (profilePhone) profilePhone.innerText = currentUser ? currentUser.phone : '';

  const welcomeText = document.getElementById('welcomeText');
  if (welcomeText) welcomeText.innerText = currentUser ? `Hello, ${currentUser.username}` : '';

  const emailText = document.getElementById('emailText');
  if (emailText) emailText.innerText = currentUser ? currentUser.email : '';

  const sideName = document.getElementById('sideName');
  if (sideName) sideName.innerText = currentUser ? currentUser.username : 'Guest';
}

function syncSidePanel() {
  const sideName = document.getElementById('sideName');
  const sidePic = document.getElementById('sidePic');
  const sideBal = document.getElementById('sideBal');
  const statusMsg = document.getElementById('statusMsg');

  if (currentUser) {
    if (sideName) sideName.innerText = currentUser.username;
    if (sidePic) sidePic.src = currentUser.picture || DEFAULT_SVG;
    if (sideBal) sideBal.innerText = `₦${Number(currentUser.balance).toLocaleString()}`;
    if (statusMsg) statusMsg.innerText = 'Logged in';
  } else {
    if (sideName) sideName.innerText = 'Guest';
    if (sidePic) sidePic.src = DEFAULT_SVG;
    if (sideBal) sideBal.innerText = '₦0';
    if (statusMsg) statusMsg.innerText = 'Not logged in';
  }
}

function loadMainUI() {
  fillProfileDisplays();
  updateBalanceView();
  renderHistory();
  showPage('main');
}

/* ==================================
    Password Visibility Toggle Utility
   ================================== */
function togglePasswordVisibility(checkboxElement, targetInputIds) {
  targetInputIds.forEach(id => {
    const input = document.getElementById(id);
    if (input) {
      input.type = checkboxElement.checked ? 'text' : 'password';
    }
  });
}

/* ==================================
    Initialization Entry Point
   ================================== */
window.addEventListener('DOMContentLoaded', () => {
  const saved = getSavedCurrentUser();
  if (saved) {
    const u = loadUser(saved);
    if (u) {
      currentUser = u;
      loadMainUI();
      return;
    } else {
      clearSavedCurrentUser();
    }
  }
  showPage('login');
});



function renderPendingWithdrawals() {
  const wBox = document.getElementById('adminWithdrawalQueue');
  if (!wBox) return;

  wBox.innerHTML = `
    <h3 style="margin:20px 0 10px 0; font-size:16px; color:#ef4444;">📥 Pending Cashout Requests</h3>
  `;

  const queue = getWithdrawalQueue();
  if (queue.length === 0) {
    wBox.innerHTML += `
      <div class="muted center" style="padding: 20px; border: 1px dashed #cbd5e1; border-radius:10px; background:#f8fafc;">
        No pending withdrawals are currently waiting.
      </div>
    `;
    return;
  }

  queue.forEach(item => {
    const div = document.createElement('div');
    div.style = "border: 1px solid #fecaca; border-radius:10px; padding:15px; background:#fffcfc; margin-bottom:12px; box-shadow:0 2px 4px rgba(0,0,0,0.02);";

    div.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="font-weight:700; font-size:14px;">👤 User: ${item.username}</span>
        <span style="font-weight:800; color:#ef4444;">₦${item.amount.toLocaleString()}</span>
      </div>
      <div style="font-size:13px; color:#475569; margin-bottom:10px; line-height: 1.5;">
        <div><strong>Bank:</strong> ${item.bank}</div>
        <div><strong>Account Number:</strong> <span style="background:#f1f5f9; padding:2px 6px; border-radius:4px; font-family:monospace; font-weight:700;">${item.accountNumber}</span></div>
        <div><strong>Account Name:</strong> ${item.accountName}</div>
        <div style="margin-top: 4px; padding: 6px; background: #fffbeb; border-left: 3px solid #f59e0b; border-radius: 4px;">
          <strong>Description:</strong> <em>"${item.description || 'None'}"</em>
        </div>
        <div class="muted" style="font-size:11px; margin-top:6px;">Requested: ${item.timestamp}</div>
      </div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-success" style="padding:6px 12px; font-size:12px; flex:1;" onclick="approveWithdrawal('${item.id}')">✓ Pay & Complete</button>
        <button class="btn" style="padding:6px 12px; font-size:12px; background:#ef4444; color:#fff; flex:1;" onclick="rejectWithdrawal('${item.id}')">✗ Reject & Refund</button>
      </div>
    `;
    wBox.appendChild(div);
  });
}