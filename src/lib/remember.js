// Small things this browser remembers, like which view someone prefers.
// Never throws: private windows can refuse storage, and then nothing is remembered.
export const remember = {
  get(key) { try { return JSON.parse(localStorage.getItem(`shiftsync.${key}`)) } catch { return null } },
  set(key, value) { try { localStorage.setItem(`shiftsync.${key}`, JSON.stringify(value)) } catch { /* not remembered */ } },
}
