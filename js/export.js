export function exportToCsv(expenses) {
  const rows = [["Description", "Paid By", "Amount", "Split Type"]];
  expenses.forEach((e) => {
    rows.push([e.desc, e.payer, e.amount.toFixed(2), e.splitType]);
  });

  const csvContent = rows.map((r) => r.join(",")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = "splitease-summary.csv";
  link.click();
  URL.revokeObjectURL(url);
}