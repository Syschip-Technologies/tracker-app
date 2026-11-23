/** Phone entry for web checkout: people type their number the way they normally do (UK "07700 900123",
 * India "98765 43210") and it becomes the international form Razorpay needs, using the visitor's
 * country for the code. Loaded with the paywall only (libphonenumber metadata is not small). */
import type { CountryCode } from 'libphonenumber-js/min';

export interface PhoneTools {
  /** The E.164 form ("+447700900123") of a valid number, read in `country` unless it starts with +. */
  normalize: (input: string, country: string | null) => string | null;
  /** How the number is shown back: international, spaced ("+44 7700 900123"). */
  display: (e164: string) => string;
  /** A local-format example mobile number for the placeholder, e.g. "07400 123456". */
  example: (country: string | null) => string | null;
  /** "+44" for the help text. */
  callingCode: (country: string | null) => string | null;
}

let loading: Promise<PhoneTools> | null = null;

export function loadPhoneTools(): Promise<PhoneTools> {
  loading ??= Promise.all([import('libphonenumber-js/min'), import('libphonenumber-js/mobile/examples')]).then(([lib, examples]) => {
    const supported = (country: string | null): CountryCode | undefined =>
      country && lib.isSupportedCountry(country) ? country as CountryCode : undefined;
    return {
      normalize: (input, country) => {
        const text = input.trim();
        if (!text) return null;
        const parsed = lib.parsePhoneNumberFromString(text, supported(country));
        return parsed?.isValid() ? parsed.number : null;
      },
      display: e164 => lib.parsePhoneNumberFromString(e164)?.formatInternational() ?? e164,
      example: (country) => {
        const code = supported(country);
        return code ? lib.getExampleNumber(code, examples.default)?.formatNational() ?? null : null;
      },
      callingCode: (country) => {
        const code = supported(country);
        return code ? `+${lib.getCountryCallingCode(code)}` : null;
      }
    };
  }).catch((error) => { loading = null; throw error; });
  return loading;
}
