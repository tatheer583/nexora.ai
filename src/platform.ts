export type VisitorPlatform = 'windows-x64' | 'windows-arm64' | 'linux' | 'macos' | 'mobile' | 'other';

type Device = Pick<Navigator, 'platform' | 'userAgent' | 'maxTouchPoints'>;

// Recommendations are local hints. Keep all downloads accessible even when the
// browser masks its OS, CPU or form factor. Never infer Windows from a missing UA.
export function detectVisitorPlatform(device: Partial<Device> = globalThis.navigator ?? {}): VisitorPlatform {
  const { userAgent = '', platform = '', maxTouchPoints = 0 } = device;
  const ua = `${userAgent} ${platform}`.toLowerCase();
  if (/android|iphone|ipad|ipod|windows phone|\bmobile\b/.test(ua)
    || (maxTouchPoints > 1 && /macintel|macintosh/.test(ua))) return 'mobile';
  if (ua.includes('cros')) return 'other';
  if (/macintosh|mac os|macintel/.test(ua)) return 'macos';
  const windows = /windows|win32|win64/.test(ua);
  if (/aarch64|arm64/.test(ua)) return windows ? 'windows-arm64' : 'other';
  if (/arm|wow64/.test(ua) || !/x86_64|x64|amd64|win64/.test(ua)) return 'other';
  if (windows) return 'windows-x64';
  return ua.includes('linux') ? 'linux' : 'other';
}
