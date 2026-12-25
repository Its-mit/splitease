const STORAGE_KEY = "splitease_data_v1";

export function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return { members: ["You", "Alex", "Sam"], expenses: [] };
  }
  return JSON.parse(raw);
}

export function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}