// Operational metrics only: no itinerary content, email or voucher data.
export const ADMIN_EMAIL = 'wakinkao5@gmail.com';
export const FEATURES = Object.freeze(['home','explore','plan','guide','books','favorites','today','share','tools']);
export function taipeiDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const get = type => parts.find(p=>p.type===type).value;
  return [get('year'),get('month'),get('day')].join('-');
}
export function summarizeActivity(rows, today = taipeiDay()) {
  const end = Date.parse(today+'T00:00:00Z');
  if (!Number.isFinite(end)) throw Error('invalid-date');
  const start = new Date(end-29*86400000).toISOString().slice(0,10);
  const daily = new Set(), monthly = new Set();
  const featureUsers = new Map(FEATURES.map(f=>[f,new Set()]));
  for (const row of rows) {
    if (!row || typeof row.uid !== 'string' || !row.uid || typeof row.day !== 'string' || row.day<start || row.day>today) continue;
    monthly.add(row.uid);
    if (row.day===today) daily.add(row.uid);
    for (const feature of FEATURES) if (row.features?.[feature]===true) featureUsers.get(feature).add(row.uid);
  }
  return {dailyActive:daily.size,active30Days:monthly.size,featureUsers30Days:Object.fromEntries([...featureUsers].map(([f,users])=>[f,users.size]))};
}
