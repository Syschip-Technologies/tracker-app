/** Phone entry for web checkout: a country picker (flag and dialling code) beside the number, typed
 * the way people normally do (UK "07400 123456", India "98765 43210"). A number typed or pasted
 * with its own +code wins over the picker. Loaded when the web paywall opens (libphonenumber
 * metadata is not small). */
import type { CountryCode } from 'libphonenumber-js/min';

export interface PhoneCountry {
  /** ISO 3166 code, e.g. "GB". */
  code: string;
  name: string;
  /** "+44". */
  dialCode: string;
}

export interface ParsedPhone {
  /** E.164, e.g. "+447400123456". */
  e164: string;
  /** The number's own country (from its code), e.g. "GB". */
  country: string | null;
  /** The number without its dialling code, spaced: "7400 123456". */
  national: string;
}

export interface PhoneTools {
  /** Every dialling country, sorted by its name in `locale`. */
  countries: PhoneCountry[];
  /** A valid number read in `country` unless it starts with + (or 00); null when invalid. */
  parse: (input: string, country: string | null) => ParsedPhone | null;
  /** A mobile example without its dialling code, for the placeholder ("7400 123456"). */
  example: (country: string | null) => string | null;
  /** "+44". */
  callingCode: (country: string | null) => string | null;
}

let loading: Promise<PhoneTools> | null = null;

export function loadPhoneTools(locale = 'en'): Promise<PhoneTools> {
  loading ??= Promise.all([import('libphonenumber-js/min'), import('libphonenumber-js/mobile/examples')]).then(([lib, examples]): PhoneTools => {
    const supported = (country: string | null): CountryCode | undefined =>
      country && lib.isSupportedCountry(country) ? country as CountryCode : undefined;
    const withoutCode = (international: string) => international.replace(/^\+\d+\s*/, '');
    let names: Intl.DisplayNames | null = null;
    try { names = new Intl.DisplayNames([locale], { type: 'region' }); } catch { /* codes only */ }
    const countries = lib.getCountries()
      .map(code => ({ code, name: names?.of(code) ?? code, dialCode: `+${lib.getCountryCallingCode(code)}` }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
    return {
      countries,
      parse: (input, country) => {
        const text = input.trim();
        if (!text) return null;
        const parsed = lib.parsePhoneNumberFromString(text, supported(country));
        if (!parsed?.isValid()) return null;
        return { e164: parsed.number, country: parsed.country ?? null, national: withoutCode(parsed.formatInternational()) };
      },
      example: (country) => {
        const code = supported(country);
        const example = code ? lib.getExampleNumber(code, examples.default) : undefined;
        return example ? withoutCode(example.formatInternational()) : null;
      },
      callingCode: (country) => {
        const code = supported(country);
        return code ? `+${lib.getCountryCallingCode(code)}` : null;
      }
    };
  }).catch((error) => { loading = null; throw error; });
  return loading;
}
