export type Registration = {
  type: 'required' | 'setup' | 'none' | 'verify';
  label: string;
  details: string;
  url?: string;
  /** The day the person said they registered; it holds until the registration window turns over. */
  doneOn?: string;
};

/** Registration repeats as its label says: 每月 each calendar month, 每季 each quarter, otherwise once. */
export function registrationWindowStart(label: string, today: string, campaignStart: string) {
  if (label.includes('每月')) return `${today.slice(0, 7)}-01`;
  if (label.includes('每季')) {
    const quarter = Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1;
    return `${today.slice(0, 4)}-${String(quarter).padStart(2, '0')}-01`;
  }
  return campaignStart;
}

export function registeredFor(r: Registration | undefined, today: string, campaignStart: string) {
  return !!r?.doneOn && r.doneOn >= registrationWindowStart(r.label, today, campaignStart);
}

/** The day of the month registration opens, read from labels such as 「20日開放」 or 「15日10:00」. */
export function opensOnDay(label: string) {
  const day = /(\d{1,2})日/.exec(label);
  return day ? Number(day[1]) : null;
}

/** Quotas announced as gone (「額滿」) leave nothing to register for this round. */
export const registrationClosed = (r: Registration | undefined) => !!r?.label.includes('額滿');

export const registrationLabels = { required: '需登錄', setup: '需先設定', none: '免登錄', verify: '待核對' };

export function safeRegistrationUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function registrationFromFields(
  type: string,
  label: string,
  details: string,
  url: string,
): Registration | undefined {
  if (!Object.hasOwn(registrationLabels, type)) return undefined;
  return {
    type: type as Registration['type'],
    label: label.trim() || registrationLabels[type as Registration['type']],
    details: details.trim(),
    ...(url.trim() ? { url: url.trim() } : {}),
  };
}
