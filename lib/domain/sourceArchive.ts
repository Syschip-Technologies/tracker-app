/** Use only a published GitHub repository and the build's full commit ID. */
export function sourceArchiveUrl(repository: string, revision: string): string | undefined {
  if (repository !== repository.trim() || revision.length !== 40
    || !/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(repository)
    || repository.endsWith('/.') || repository.endsWith('/..')
    || !/^[a-f0-9]{40}$/.test(revision) || revision === '0'.repeat(40)) return undefined

  return `https://github.com/${repository}/archive/${revision}.tar.gz`
}

export function configuredSourceArchiveUrl(repository: string, revision: string, required = false): string | undefined {
  if (!repository && !required) return undefined

  const url = sourceArchiveUrl(repository, revision)
  if (!url) {
    throw new Error('The source offer requires a GitHub owner/repository and a full release commit ID.')
  }
  return url
}

export function sourceArchiveLinkHeader(url: string): string {
  return `<${url}>; rel="https://www.gnu.org/licenses/agpl-3.0.html#section13"; title="Corresponding source code"`
}
