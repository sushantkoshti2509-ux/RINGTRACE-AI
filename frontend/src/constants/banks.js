export const FIH26_BANKS = {
  BANK_A: {
    id: 'BANK_A',
    name: 'Sahyadri National Bank',
    shortName: 'Sahyadri Bank',
    code: 'SNB',
    type: 'Public Sector Bank',
    profile: 'Rural & semi-urban branch network, DBT/PMJDY & salaried',
    colorHex: 0x06b6d4,
    hex: '#06b6d4',
    pillClass: 'border-cyan-400 text-cyan-900 bg-cyan-50/90',
    dotClass: 'bg-cyan-500',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
  BANK_B: {
    id: 'BANK_B',
    name: 'Meridian Bank',
    shortName: 'Meridian Bank',
    code: 'MRD',
    type: 'Private Sector Bank',
    profile: 'Metro & urban salaried, MSMEs, NRIs & high digital use',
    colorHex: 0x10b981,
    hex: '#10b981',
    pillClass: 'border-emerald-400 text-emerald-900 bg-emerald-50/90',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  BANK_C: {
    id: 'BANK_C',
    name: 'Unnati SFB',
    shortName: 'Unnati SFB',
    code: 'UNN',
    type: 'Small Finance Bank',
    profile: 'Semi-urban microfinance borrowers, traders & gig workers',
    colorHex: 0x8b5cf6,
    hex: '#8b5cf6',
    pillClass: 'border-purple-400 text-purple-900 bg-purple-50/90',
    dotClass: 'bg-purple-500',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  BANK_D: {
    id: 'BANK_D',
    name: 'Deccan Urban Co-op',
    shortName: 'Deccan Co-op',
    code: 'DUC',
    type: 'Urban Co-operative Bank',
    profile: 'Regional traders, cash businesses, seniors & cheque users',
    colorHex: 0xf59e0b,
    hex: '#f59e0b',
    pillClass: 'border-amber-400 text-amber-900 bg-amber-50/90',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  BANK_E: {
    id: 'BANK_E',
    name: 'Swift Payments Bank',
    shortName: 'Swift Payments',
    code: 'SWP',
    type: 'Payments Bank',
    profile: 'Digital wallet, young migrants & high-velocity QR merchants',
    colorHex: 0x3b82f6,
    hex: '#3b82f6',
    pillClass: 'border-blue-400 text-blue-900 bg-blue-50/90',
    dotClass: 'bg-blue-500',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
};

export const BANK_IDS = ['BANK_A', 'BANK_B', 'BANK_C', 'BANK_D', 'BANK_E'];

export function normalizeBankKey(raw) {
  const s = String(raw || '').toUpperCase();
  if (s === 'BANK_B' || s.includes('_B') || s.includes('MERIDIAN') || s.includes('BANK B')) return 'BANK_B';
  if (s === 'BANK_C' || s.includes('_C') || s.includes('UNNATI') || s.includes('BANK C')) return 'BANK_C';
  if (s === 'BANK_D' || s.includes('_D') || s.includes('DECCAN') || s.includes('BANK D')) return 'BANK_D';
  if (s === 'BANK_E' || s.includes('_E') || s.includes('SWIFT') || s.includes('BANK E')) return 'BANK_E';
  return 'BANK_A';
}

export function getBankInfo(raw) {
  return FIH26_BANKS[normalizeBankKey(raw)] || FIH26_BANKS.BANK_A;
}

export function formatBankName(raw) {
  if (!raw) return 'Sahyadri National Bank';
  const s = String(raw);
  if (s.includes('Sahyadri') || s.includes('Meridian') || s.includes('Unnati') || s.includes('Deccan') || s.includes('Swift')) {
    return s;
  }
  return getBankInfo(s).name;
}

export function formatBankShort(raw) {
  if (!raw) return 'Sahyadri';
  return getBankInfo(raw).shortName;
}
