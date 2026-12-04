/**
 * Picking contacts straight from the phone's address book.
 *
 * Websites can only do this through the Contact Picker API, which exists in
 * Google Chrome (and Edge) on Android. iPhone/iPad browsers, Samsung
 * Internet, Firefox and desktop browsers don't have it, so there the import
 * window must say what to do instead of only "not supported" (client,
 * 2026-12-04: tapping "Upload a Contacts File" opened Camera/Files rather
 * than the phone's contacts, and nothing explained why).
 */

export function deviceContactsSupported(): boolean {
  return typeof navigator !== "undefined" && "contacts" in navigator && typeof window !== "undefined" && "ContactsManager" in window;
}

type Platform = "ios" | "android-other" | "android-chrome" | "desktop";

function platform(): Platform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  const iOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (iOS) return "ios";
  if (/Android/i.test(ua)) {
    const otherBrowser = /SamsungBrowser|Firefox|FxiOS|OPR|Opera|UCBrowser|MiuiBrowser|HuaweiBrowser|; wv\)|FBAN|FBAV|Instagram/i.test(ua);
    return otherBrowser ? "android-other" : "android-chrome";
  }
  return "desktop";
}

/** One line under "Import From Device Contacts" when the picker isn't available. */
export function devicePickerUnavailableText(): string {
  switch (platform()) {
    case "ios":
      return "iPhone and iPad don't let websites open your contacts. Use \"Upload a Contacts File\" below — the steps are underneath.";
    case "android-other":
      return "This browser can't open your phone's contacts. Open finalpassdown.com in Google Chrome (or install the app from Chrome) and this button will work.";
    case "android-chrome":
      return "Your version of Chrome can't open contacts. Update Chrome, or use \"Upload a Contacts File\" below.";
    default:
      return "Picking from your phone's contacts works in Google Chrome on Android. On this device, upload a contacts file below.";
  }
}

/** How to get a .vcf out of this kind of phone, shown under the upload option. */
export function contactsExportSteps(): string {
  switch (platform()) {
    case "ios":
      return "To get a contacts file on iPhone: open the Contacts app → tap \"Lists\" (top left) → press and hold \"All Contacts\" → Export → Save to Files. Then tap \"Upload a Contacts File\" above and choose that file from Browse.";
    case "android-other":
    case "android-chrome":
      return "To get a contacts file on Android: open the Contacts app → menu (☰ or ⋮) → Settings or Manage contacts → Export → save the .vcf file. Then tap \"Upload a Contacts File\" above and choose Files (not Camera).";
    default:
      return "Export your contacts as a .vcf (vCard) or .csv file — from Google Contacts (Export), Outlook (Export contacts) or iCloud.com (Contacts → ⚙ → Export vCard) — then upload it above.";
  }
}

/** File types for the contacts upload, so the phone offers its file browser. */
export const CONTACTS_FILE_ACCEPT = ".vcf,.vcard,.csv,text/vcard,text/x-vcard,text/csv,text/comma-separated-values";
