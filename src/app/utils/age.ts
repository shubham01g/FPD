/* Final Pass Down is for people aged 18 or older (client 12-27). The database
   refuses an under-age sign-up too (migration 20261227120001). */
export const MIN_AGE = 18;

/** The latest date of birth someone aged 18 today can have, as YYYY-MM-DD. */
export function latestAdultBirthdate(now = new Date()): string {
  const mm = String(now.getMonth() + 1).padStart(2, "0"), dd = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear() - MIN_AGE}-${mm}-${dd}`;
}

/** What's wrong with this date of birth, or null when it's fine. */
export function birthdateProblem(birthdate: string, now = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate) || birthdate < "1900-01-01") return "Please enter your date of birth.";
  if (birthdate > latestAdultBirthdate(now)) return "You must be 18 or older to use Final Pass Down.";
  return null;
}
