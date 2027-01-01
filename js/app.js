
import {
  loginWithGoogle,
  logoutUser,
  onUserChange,
  createOnlineGroup,
  joinOnlineGroup,
  addOnlineExpense,
  listenToGroup,
  listenToUserGroups,
  updateGroupExpenses,
  updateGroupUpis,
  leaveOrDeleteGroup,
  getUserGroupsOnce,
  reverifyGoogleUser,
  deleteUserAccount,
  updateGroupName
} from "./firebase.js";
import { calculateBalances, simplifyDebts } from "./splitLogic.js";
import { exportToCsv } from "./export.js";

let currentUser = null;
let currentGroupId = null;
let currentGroupData = null;
let unsubscribeGroup = null;

let unsubscribeMyGroups = null;
const myGroupsList = document.getElementById("myGroupsList");

// UI Elements
const authCard = document.getElementById("authCard");
const lobbyCard = document.getElementById("lobbyCard");
const groupWorkspace = document.getElementById("groupWorkspace");
const userBadge = document.getElementById("userBadge");
const btnLogin = document.getElementById("btnLogin");
const btnLoginMain = document.getElementById("btnLoginMain");
const btnLogout = document.getElementById("btnLogout");
const btnDeleteAccount = document.getElementById("btnDeleteAccount");
const btnNotify = document.getElementById("btnNotify");
const btnToggleMute = document.getElementById("btnToggleMute");
let lastNotifiedAt = Date.now();

const activeGroupTitle = document.getElementById("activeGroupTitle");
const memberList = document.getElementById("memberList");
const expPayer = document.getElementById("expPayer");
const expSplitType = document.getElementById("expSplitType");
const customSplitInputs = document.getElementById("customSplitInputs");
const settlementList = document.getElementById("settlementList");
const expenseList = document.getElementById("expenseList");
const myUpiInput = document.getElementById("myUpiInput");

// Auth Buttons
btnLogin.addEventListener("click", loginWithGoogle);
btnLoginMain.addEventListener("click", loginWithGoogle);
btnLogout.addEventListener("click", logoutUser);

// Handle Login / Logout State
onUserChange(async (user) => {
  currentUser = user;
  if (user) {
    userBadge.textContent = user.displayName;
    btnLogin.style.display = "none";
    btnLogout.style.display = "inline-block";
    btnNotify.style.display = "none";
    btnDeleteAccount.style.display = "inline-block";
    authCard.style.display = "none";

    // Check if user opened an invite link (?join=CODE) or has a last-used group
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get("join") || localStorage.getItem("lastGroupId");

    const urlParams = new URLSearchParams(window.location.search);
    const inviteGroupId = urlParams.get("group");

    if (inviteGroupId) {
      await joinOnlineGroup(inviteGroupId, user);
      window.history.replaceState({}, document.title, window.location.pathname);
      openGroup(inviteGroupId);
    } else {
      localStorage.removeItem("lastGroupId");
      showLobby();
    }
    showLobby();
  } else {
    userBadge.textContent = "";
    btnLogin.style.display = "inline-block";
    btnLogout.style.display = "none";
    btnDeleteAccount.style.display = "none";
    authCard.style.display = "block";
    lobbyCard.style.display = "none";
    groupWorkspace.style.display = "none";
    if (unsubscribeGroup) unsubscribeGroup();
    if (unsubscribeMyGroups) unsubscribeMyGroups();
  }
});


function getUserPayableAmount(groupData, user) {
  const balances = calculateBalances(groupData.members || [], groupData.expenses || []);
  const myBalance = balances[user.displayName] || 0;
  return myBalance < -0.01 ? Math.abs(myBalance) : 0;
}


// --- Notification & Unread Helpers ---
function getMutedGroups() {
  return JSON.parse(localStorage.getItem("mutedGroups") || "[]");
}

function isGroupMuted(groupId) {
  return getMutedGroups().includes(groupId);
}

function markGroupSeen(groupId) {
  localStorage.setItem(`lastSeen_${groupId}`, Date.now().toString());
}

function getUnreadCount(group) {
  if (!currentUser) return 0;
  const lastSeen = parseInt(localStorage.getItem(`lastSeen_${group.id}`) || "0", 10);
  return (group.expenses || []).filter(
    (e) => (e.createdAt || 0) > lastSeen && e.payer !== currentUser.displayName
  ).length;
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime); // Crisp chime tone
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch (err) {
    console.warn("Chime blocked until user interacts with page:", err);
  }
}

async function sendLiveNotification(title, body) {
  playNotificationChime();

  if (!("Notification" in window) || Notification.permission !== "granted") return;

  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      reg.showNotification(title, {
        body,
        silent: false,
        vibrate: [200, 100, 200],
        icon: "https://cdn-icons-png.flaticon.com/512/2331/2331941.png",
        badge: "https://cdn-icons-png.flaticon.com/512/2331/2331941.png"
      });
    } else {
      new Notification(title, { body, silent: false });
    }
  } catch (err) {
    console.warn("Notification skipped:", err);
  }
}

function updateNotifyButton() {
  if (!("Notification" in window) || !currentUser) {
    btnNotify.style.display = "none";
    return;
  }
  btnNotify.style.display = Notification.permission === "granted" ? "none" : "inline-block";
}

function renderMyGroupsList(groups) {
  if (!groups.length) {
    myGroupsList.innerHTML = "<li>No groups yet. Create one above!</li>";
    return;
  }

  myGroupsList.innerHTML = groups
    .map((g) => {
      const unread = getUnreadCount(g);
      const badge = unread > 0 ? `<span class="unread-badge">${unread} new</span>` : "";
      const muted = isGroupMuted(g.id) ? `<span class="muted-tag">Muted</span>` : "";

      return `
        <li style="align-items:center;">
          <div>
            <strong>${g.name}</strong>${badge}${muted}
            <div style="font-size:0.8rem;color:#64748b;">
              Code: ${g.id} • ${g.members.length} member(s)
            </div>
          </div>
          <div class="list-actions">
            <button class="btn-primary open-group-btn" data-id="${g.id}">Open</button>
            <button class="btn-danger delete-group-btn" data-id="${g.id}">Delete</button>
          </div>
        </li>`;
    })
    .join("");

  document.querySelectorAll(".open-group-btn").forEach((btn) => {
    btn.addEventListener("click", () => openGroup(btn.dataset.id));
  });

  document.querySelectorAll(".edit-group-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const group = groups.find((g) => g.id === id);
      if (!group) return;

      const newName = prompt("Enter new group name:", group.name);
      if (!newName || !newName.trim() || newName.trim() === group.name) return;

      await updateGroupName(id, newName.trim());
    });
  });

  document.querySelectorAll(".delete-group-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const group = groups.find((g) => g.id === id);
      if (!group) return;

      const owed = getUserPayableAmount(group, currentUser);
      if (owed > 0) {
        alert(`You cannot leave "${group.name}" yet.\nYou still have ₹${owed.toFixed(2)} in payable bills. Please clear them first.`);
        return;
      }

      if (!confirm(`Delete "${group.name}" from your groups?\nOther members will still keep it until they delete it too.`)) {
        return;
      }
      await leaveOrDeleteGroup(id, currentUser);
      if (localStorage.getItem("lastGroupId") === id) {
        localStorage.removeItem("lastGroupId");
      }
    });
  });
}

function showLobby() {
  if (unsubscribeGroup) unsubscribeGroup();
  currentGroupId = null;
  lobbyCard.style.display = "block";
  groupWorkspace.style.display = "none";

  if (!unsubscribeMyGroups && currentUser) {
    unsubscribeMyGroups = listenToUserGroups(currentUser.uid, (groups) => {
      // Check for brand-new expenses from other members and notify
      let newestSeen = lastNotifiedAt;
      groups.forEach((g) => {
        if (isGroupMuted(g.id)) return;
        (g.expenses || []).forEach((e) => {
          if ((e.createdAt || 0) > lastNotifiedAt && e.payer !== currentUser.displayName) {
            sendLiveNotification(
              `${g.name} — New Activity`,
              `${e.payer}: ${e.desc} (₹${Number(e.amount).toFixed(2)})`
            );
            if (e.createdAt > newestSeen) newestSeen = e.createdAt;
          }
        });
      });
      lastNotifiedAt = newestSeen;

      renderMyGroupsList(groups);
    });
  }
}

function openGroup(groupId) {
  currentGroupId = groupId;
  markGroupSeen(groupId);
  btnToggleMute.textContent = isGroupMuted(groupId)
    ? "Unmute Notifications"
    : "Mute Notifications";
  localStorage.setItem("lastGroupId", groupId);
  lobbyCard.style.display = "none";
  groupWorkspace.style.display = "flex";

  if (unsubscribeGroup) unsubscribeGroup();
  unsubscribeGroup = listenToGroup(groupId, (data) => {
    currentGroupData = data;
    renderGroup();
  });
}

function renderGroup() {
  if (!currentGroupData) return;
  markGroupSeen(currentGroupId);
  const { name, id, members, expenses } = currentGroupData;

  activeGroupTitle.textContent = `${name} (${id})`;
  memberList.innerHTML = members.map((m) => `<li>${m}</li>`).join("");
  if (document.activeElement !== myUpiInput && currentUser) {
    myUpiInput.value =
      (currentGroupData.memberUpis && currentGroupData.memberUpis[currentUser.displayName]) ||
      localStorage.getItem("myUpiId") ||
      "";
  }
  expPayer.innerHTML = members
    .map((m) => `<option value="${m}">Paid by ${m}</option>`)
    .join("");

  renderCustomInputs();

  // Render Settlements with "Pay By" dropdown (UPI, Cash, Mark Paid)
  const balances = calculateBalances(members, expenses);
  const settlements = simplifyDebts(balances);
  settlementList.innerHTML = settlements.length
    ? settlements
        .map((s) => {
          const upiId = currentGroupData.memberUpis && currentGroupData.memberUpis[s.to];
          const upiLink = upiId
            ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(s.to)}&am=${s.amount}&cu=INR&tn=${encodeURIComponent(`SplitEase - ${name}`)}`
            : "";

          const upiItem = upiId
            ? `<a href="${upiLink}" class="pay-option pay-option-upi">Pay UPI</a>`
            : `<button type="button" class="pay-option pay-option-upi no-upi-btn" data-to="${s.to}">Pay UPI</button>`;

          return `
          <li style="align-items:center;">
            <span><strong>${s.from}</strong> pays <strong>${s.to}</strong></span>
            <div class="list-actions">
              <strong>₹${s.amount}</strong>
              <div class="pay-by-wrap">
                <button type="button" class="btn-pay-by pay-by-toggle">Pay By ▾</button>
                <div class="pay-by-dropdown">
                  ${upiItem}
                  <button type="button" class="pay-option pay-option-cash pay-cash-btn"
                    data-from="${s.from}"
                    data-to="${s.to}"
                    data-amount="${s.amount}">
                    Cash
                  </button>
                  <button type="button" class="pay-option pay-option-paid mark-paid-btn"
                    data-from="${s.from}"
                    data-to="${s.to}"
                    data-amount="${s.amount}">
                    Mark Paid
                  </button>
                </div>
              </div>
            </div>
          </li>`;
        })
        .join("")
    : "<li>All settled up!</li>";

  // Toggle "Pay By" dropdown
  document.querySelectorAll(".pay-by-toggle").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const dropdown = btn.nextElementSibling;
      const isOpen = dropdown.classList.contains("open");
      document.querySelectorAll(".pay-by-dropdown.open").forEach((d) => d.classList.remove("open"));
      if (!isOpen) dropdown.classList.add("open");
    });
  });

  // Alert if receiver hasn't saved a UPI ID yet
  document.querySelectorAll(".no-upi-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".pay-by-dropdown.open").forEach((d) => d.classList.remove("open"));
      alert(`${btn.dataset.to} hasn't saved a UPI ID in this group yet.`);
    });
  });

  // Cash payment (supports partial or full payment)
  document.querySelectorAll(".pay-cash-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      document.querySelectorAll(".pay-by-dropdown.open").forEach((d) => d.classList.remove("open"));

      const from = btn.dataset.from;
      const to = btn.dataset.to;
      const totalOwed = parseFloat(btn.dataset.amount);

      const input = prompt(
        `Enter cash amount paid by ${from} to ${to}\n(Total owed: ₹${totalOwed.toFixed(2)}):`,
        totalOwed.toFixed(2)
      );
      if (input === null) return;

      const cashPaid = parseFloat(input);
      if (isNaN(cashPaid) || cashPaid <= 0) {
        alert("Please enter a valid cash amount greater than ₹0.");
        return;
      }
      if (cashPaid > totalOwed + 0.01) {
        alert(`Cash amount cannot exceed the owed amount (₹${totalOwed.toFixed(2)}).`);
        return;
      }

      const remaining = Math.max(0, totalOwed - cashPaid);
      const desc =
        remaining > 0.01
          ? `Cash Payment (Partial): ${from} → ${to} • ₹${remaining.toFixed(2)} remaining`
          : `Cash Payment (Full): ${from} → ${to}`;

      await addOnlineExpense(currentGroupId, {
        desc,
        amount: cashPaid,
        payer: from,
        splitType: "cash-settlement",
        splits: { [to]: cashPaid },
        createdAt: Date.now()
      });
    });
  });

  // Mark Paid (full settlement)
  document.querySelectorAll(".mark-paid-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      document.querySelectorAll(".pay-by-dropdown.open").forEach((d) => d.classList.remove("open"));

      const from = btn.dataset.from;
      const to = btn.dataset.to;
      const amount = parseFloat(btn.dataset.amount);

      if (!confirm(`Mark full payment of ₹${amount.toFixed(2)} from ${from} to ${to} as paid?`)) return;

      await addOnlineExpense(currentGroupId, {
        desc: `Settlement (Marked Paid): ${from} → ${to}`,
        amount,
        payer: from,
        splitType: "settlement",
        splits: { [to]: amount },
        createdAt: Date.now()
      });
    });
  });

  // Render Expense History with Date, Time & "Delete" button (newest first)
  expenseList.innerHTML = expenses.length
    ? expenses
        .map((e, originalIndex) => ({ ...e, originalIndex }))
        .reverse()
        .map((e) => {
          const dateStr = e.createdAt
            ? new Date(e.createdAt).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit"
              })
            : "Earlier";

          return `
          <li style="align-items:center;">
            <div>
              <span>${e.desc} <small style="color:#64748b;">(by ${e.payer})</small></span>
              <div style="font-size:0.78rem;color:#94a3b8;margin-top:2px;">${dateStr}</div>
            </div>
            <div class="list-actions">
              <strong>₹${e.amount.toFixed(2)}</strong>
              <button class="btn-danger delete-exp-btn" data-index="${e.originalIndex}">✕</button>
            </div>
          </li>`;
        })
        .join("")
    : "<li>No expenses added yet.</li>";


  // Attach "Delete" click events
  document.querySelectorAll(".delete-exp-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = parseInt(btn.dataset.index, 10);
      if (!confirm("Delete this entry?")) return;

      const updated = currentGroupData.expenses.filter((_, i) => i !== idx);
      await updateGroupExpenses(currentGroupId, updated);
    });
  });
}

function renderCustomInputs() {
  if (!currentGroupData) return;
  const type = expSplitType.value;

  if (type === "equal") {
    customSplitInputs.innerHTML = `
      <div style="font-size:0.85rem;color:#64748b;margin-bottom:0.25rem;">
        Uncheck anyone who didn't share this expense:
      </div>
      <div class="checkbox-grid">
        ${currentGroupData.members
          .map(
            (m) => `
          <label class="member-check">
            <input type="checkbox" class="split-check" data-member="${m}" checked />
            <span>${m}</span>
          </label>`
          )
          .join("")}
      </div>
    `;
    return;
  }

  const placeholder =
    type === "shares" ? "Shares (e.g. 1, 2, or 0)" :
    type === "percent" ? "%" : "Exact amount (₹)";
  const defaultVal = type === "shares" ? "1" : "";

  customSplitInputs.innerHTML = currentGroupData.members
    .map(
      (m) => `
      <div class="row">
        <label style="min-width:100px;align-self:center;">${m}</label>
        <input type="number" step="0.01" min="0" value="${defaultVal}" class="split-val" data-member="${m}" placeholder="${placeholder}" required />
      </div>
    `
    )
    .join("");
}

// Create Group
document.getElementById("createGroupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("newGroupName").value.trim();
  if (!name || !currentUser) return;
  const groupId = await createOnlineGroup(name, currentUser);
  e.target.reset();
  openGroup(groupId);
});

// Join Group by Code
document.getElementById("joinGroupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = document.getElementById("joinGroupCode").value.trim();
  if (!code || !currentUser) return;
  const joinedId = await joinOnlineGroup(code, currentUser);
  if (joinedId) {
    e.target.reset();
    openGroup(joinedId);
  } else {
    alert("Group not found! Check the code and try again.");
  }
});

// Share Invite Link
document.getElementById("btnShareLink").addEventListener("click", async () => {
  const link = `${window.location.origin}/?join=${currentGroupId}`;
  await navigator.clipboard.writeText(link);
  alert(`Invite link copied!\nSend this to friends:\n${link}`);
});

// Switch Group
document.getElementById("btnLeaveView").addEventListener("click", () => {
  localStorage.removeItem("lastGroupId");
  showLobby();
});

// Delete / Leave Active Group
document.getElementById("btnDeleteGroup").addEventListener("click", async () => {
  if (!currentGroupId || !currentUser || !currentGroupData) return;

  const owed = getUserPayableAmount(currentGroupData, currentUser);
  if (owed > 0) {
    alert(`You cannot leave "${currentGroupData.name}" yet.\nYou still have ₹${owed.toFixed(2)} in payable bills. Please clear them first.`);
    return;
  }

  const ok = confirm(
    `Delete "${currentGroupData.name}" from your account?\nOther members will stay in the group until they delete it too.`
  );
  if (!ok) return;

  const idToLeave = currentGroupId;
  if (unsubscribeGroup) unsubscribeGroup();
  localStorage.removeItem("lastGroupId");

  await leaveOrDeleteGroup(idToLeave, currentUser);
  showLobby();
});
// Change Split Type
expSplitType.addEventListener("change", renderCustomInputs);

// Add Expense
document.getElementById("expenseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentGroupData) return;

  const desc = document.getElementById("expDesc").value.trim();
  const amount = parseFloat(document.getElementById("expAmount").value);
  const payer = expPayer.value;
  const splitType = expSplitType.value;
  const splits = {};

  if (splitType === "equal") {
    const selected = [...document.querySelectorAll(".split-check:checked")].map(
      (cb) => cb.dataset.member
    );
    if (!selected.length) {
      alert("Select at least one member to split the expense.");
      return;
    }
    const share = amount / selected.length;
    selected.forEach((m) => (splits[m] = share));
  } else if (splitType === "shares") {
    let totalShares = 0;
    const rawShares = {};
    document.querySelectorAll(".split-val").forEach((inp) => {
      const val = parseFloat(inp.value) || 0;
      rawShares[inp.dataset.member] = val;
      totalShares += val;
    });
    if (totalShares <= 0) {
      alert("Total shares must be greater than 0.");
      return;
    }
    Object.entries(rawShares).forEach(([m, val]) => {
      if (val > 0) splits[m] = (amount * val) / totalShares;
    });
  } else if (splitType === "percent") {
    let totalPct = 0;
    document.querySelectorAll(".split-val").forEach((inp) => {
      const val = parseFloat(inp.value) || 0;
      totalPct += val;
      if (val > 0) splits[inp.dataset.member] = (amount * val) / 100;
    });
    if (Math.abs(totalPct - 100) > 0.1) {
      alert(`Percentages must add up to 100% (currently ${totalPct}%).`);
      return;
    }
  } else if (splitType === "exact") {
    let totalExact = 0;
    document.querySelectorAll(".split-val").forEach((inp) => {
      const val = parseFloat(inp.value) || 0;
      totalExact += val;
      if (val > 0) splits[inp.dataset.member] = val;
    });
    if (Math.abs(totalExact - amount) > 0.05) {
      alert(`Exact amounts must add up to ₹${amount.toFixed(2)} (currently ₹${totalExact.toFixed(2)}).`);
      return;
    }
  }

  await addOnlineExpense(currentGroupId, {
    desc,
    amount,
    payer,
    splitType,
    splits,
    createdAt: Date.now()
  });

  e.target.reset();
  renderCustomInputs();
});
// Exports
document.getElementById("btnExportCsv").addEventListener("click", () => {
  if (currentGroupData) exportToCsv(currentGroupData.expenses);
});
document.getElementById("btnPrintPdf").addEventListener("click", () => window.print());


// Save UPI ID for this group
document.getElementById("upiForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentGroupData || !currentUser) return;

  const upiId = myUpiInput.value.trim();
  if (upiId && !upiId.includes("@")) {
    alert("Please enter a valid UPI ID (e.g. name@oksbi)");
    return;
  }

  localStorage.setItem("myUpiId", upiId);
  const updatedUpis = {
    ...(currentGroupData.memberUpis || {}),
    [currentUser.displayName]: upiId
  };

  await updateGroupUpis(currentGroupId, updatedUpis);
  alert(upiId ? "UPI ID saved for this group!" : "UPI ID removed.");
});

// Delete Account (checks unpaid bills, re-verifies with Google, then deletes)
btnDeleteAccount.addEventListener("click", async () => {
  if (!currentUser) return;

  try {
    const groups = await getUserGroupsOnce(currentUser.uid);

    // Block deletion if the user owes money in any group
    const unpaidGroups = groups
      .map((g) => ({ name: g.name, owed: getUserPayableAmount(g, currentUser) }))
      .filter((g) => g.owed > 0);

    if (unpaidGroups.length > 0) {
      const details = unpaidGroups
        .map((g) => `• ${g.name}: ₹${g.owed.toFixed(2)}`)
        .join("\n");
      alert(`You cannot delete your account yet.\nPlease clear your payable bills in:\n${details}`);
      return;
    }

    const ok = confirm(
      "Are you sure you want to permanently delete your account?\nYou will be asked to confirm with Google, then removed from all groups."
    );
    if (!ok) return;

    // 1. Re-verify with Google FIRST so Firebase doesn't throw 400 Bad Request
    await reverifyGoogleUser();

    // 2. Stop live listeners before removing groups
    if (unsubscribeGroup) unsubscribeGroup();
    if (unsubscribeMyGroups) unsubscribeMyGroups();

    // 3. Leave all groups (or delete if last member)
    for (const g of groups) {
      await leaveOrDeleteGroup(g.id, currentUser);
    }

    localStorage.removeItem("lastGroupId");
    localStorage.removeItem("myUpiId");

    // 4. Delete the Firebase Auth account cleanly
    await deleteUserAccount();
    alert("Your account has been permanently deleted.");
  } catch (error) {
    console.error("Delete account error:", error);
    if (error.code === "auth/popup-closed-by-user") {
      alert("Account deletion cancelled.");
    } else {
      alert(`Could not delete account: ${error.message}`);
    }
  }
});


// Three-dot group options menu toggle
const btnGroupMenu = document.getElementById("btnGroupMenu");
const groupMenuDropdown = document.getElementById("groupMenuDropdown");

btnGroupMenu.addEventListener("click", (e) => {
  e.stopPropagation();
  groupMenuDropdown.classList.toggle("open");
});

// Close menu when an option is clicked
groupMenuDropdown.addEventListener("click", () => {
  groupMenuDropdown.classList.remove("open");
});

// Close menus when clicking anywhere outside
document.addEventListener("click", (e) => {
  if (!groupMenuDropdown.contains(e.target) && e.target !== btnGroupMenu) {
    groupMenuDropdown.classList.remove("open");
  }
  if (!e.target.closest(".pay-by-wrap")) {
    document.querySelectorAll(".pay-by-dropdown.open").forEach((d) => d.classList.remove("open"));
  }
});

// Request browser/phone notification permission
btnNotify.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    alert("Notifications are not supported on this browser.");
    return;
  }
  const permission = await Notification.requestPermission();
  updateNotifyButton();
  if (permission === "granted") {
    sendLiveNotification("SplitEase Alerts Enabled", "You'll be notified when friends add expenses or payments.");
  } else {
    alert("Notifications were blocked. You can enable them anytime in your browser site settings.");
  }
});

// Toggle Mute / Unmute for the active group
btnToggleMute.addEventListener("click", () => {
  if (!currentGroupId) return;
  let muted = getMutedGroups();
  if (muted.includes(currentGroupId)) {
    muted = muted.filter((id) => id !== currentGroupId);
    btnToggleMute.textContent = "Mute Notifications";
    alert("Notifications unmuted for this group.");
  } else {
    muted.push(currentGroupId);
    btnToggleMute.textContent = "Unmute Notifications";
    alert("Notifications muted for this group.");
  }
  localStorage.setItem("mutedGroups", JSON.stringify(muted));
});