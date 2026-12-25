import { loadData, saveData } from "./storage.js";
import { calculateBalances, simplifyDebts } from "./splitLogic.js";
import { exportToCsv } from "./export.js";

const state = loadData();

const memberList = document.getElementById("memberList");
const expPayer = document.getElementById("expPayer");
const expSplitType = document.getElementById("expSplitType");
const customSplitInputs = document.getElementById("customSplitInputs");
const settlementList = document.getElementById("settlementList");
const expenseList = document.getElementById("expenseList");

function render() {
  // 1. Render Members & Payer Dropdown
  memberList.innerHTML = state.members.map((m) => `<li>${m}</li>`).join("");
  expPayer.innerHTML = state.members
    .map((m) => `<option value="${m}">Paid by ${m}</option>`)
    .join("");

  // 2. Render Custom Split Inputs if needed
  renderCustomInputs();

  // 3. Render Settlements
  const balances = calculateBalances(state.members, state.expenses);
  const settlements = simplifyDebts(balances);
  settlementList.innerHTML = settlements.length
    ? settlements.map((s) => `<li><span><strong>${s.from}</strong> pays <strong>${s.to}</strong></span><strong>₹${s.amount}</strong></li>`).join("")
    : "<li>All settled up!</li>";

  // 4. Render Expense History
  expenseList.innerHTML = state.expenses.length
    ? state.expenses.map((e) => `<li><span>${e.desc} (by ${e.payer})</span><strong>₹${e.amount.toFixed(2)}</strong></li>`).join("")
    : "<li>No expenses added yet.</li>";
}

function renderCustomInputs() {
  const type = expSplitType.value;
  if (type === "equal") {
    customSplitInputs.innerHTML = "";
    return;
  }
  const placeholder = type === "percent" ? "%" : "Exact amount";
  customSplitInputs.innerHTML = state.members
    .map((m) => `
      <div class="row">
        <label style="min-width:80px;align-self:center;">${m}</label>
        <input type="number" step="0.01" class="split-val" data-member="${m}" placeholder="${placeholder}" required />
      </div>
    `).join("");
}

// Event: Add Member
document.getElementById("memberForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("memberName");
  const name = input.value.trim();
  if (name && !state.members.includes(name)) {
    state.members.push(name);
    saveData(state);
    render();
  }
  input.value = "";
});

// Event: Change Split Type
expSplitType.addEventListener("change", renderCustomInputs);

// Event: Add Expense
document.getElementById("expenseForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const desc = document.getElementById("expDesc").value.trim();
  const amount = parseFloat(document.getElementById("expAmount").value);
  const payer = expPayer.value;
  const splitType = expSplitType.value;
  const splits = {};

  if (splitType === "equal") {
    const share = amount / state.members.length;
    state.members.forEach((m) => (splits[m] = share));
  } else {
    document.querySelectorAll(".split-val").forEach((inp) => {
      const val = parseFloat(inp.value) || 0;
      splits[inp.dataset.member] = splitType === "percent" ? (amount * val) / 100 : val;
    });
  }

  state.expenses.unshift({ desc, amount, payer, splitType, splits });
  saveData(state);
  e.target.reset();
  render();
});

// Event: Exports
document.getElementById("btnExportCsv").addEventListener("click", () => exportToCsv(state.expenses));
document.getElementById("btnPrintPdf").addEventListener("click", () => window.print());

render();