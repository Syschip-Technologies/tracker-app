export const thirdPartyNoticePath = '/third-party-notices.txt'
export const applicationLicensePath = '/LICENSE'

export function thirdPartyLicensePaths(notice: string): string[] {
  return [...new Set(notice.split(/\r?\n/).flatMap(line => {
    const match = /(?:^|: )(\/third-party-licenses\/[A-Za-z0-9][A-Za-z0-9.-]*\.txt)$/.exec(line)
    return match ? [match[1]!] : []
  }))]
}
