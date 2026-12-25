export function calculateBalances(members, expenses) {
  const balances = {};
  members.forEach((m) => (balances[m] = 0));

  expenses.forEach((exp) => {
    balances[exp.payer] = (balances[exp.payer] || 0) + exp.amount;
    Object.entries(exp.splits).forEach(([member, owed]) => {
      balances[member] = (balances[member] || 0) - owed;
    });
  });

  return balances;
}

export function simplifyDebts(balances) {
  const debtors = [];
  const creditors = [];

  Object.entries(balances).forEach(([person, amt]) => {
    const rounded = Math.round(amt * 100) / 100;
    if (rounded < -0.01) debtors.push({ person, amount: -rounded });
    if (rounded > 0.01) creditors.push({ person, amount: rounded });
  });

  const settlements = [];
  let i = 0, j = 0;

  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount);
    settlements.push({
      from: debtors[i].person,
      to: creditors[j].person,
      amount: pay.toFixed(2),
    });

    debtors[i].amount -= pay;
    creditors[j].amount -= pay;

    if (debtors[i].amount < 0.01) i++;
    if (creditors[j].amount < 0.01) j++;
  }

  return settlements;
}