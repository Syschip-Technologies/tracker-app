import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const androidDir = path.resolve(process.argv[2] ?? 'android')
const generatedBuildFile = path.join(
  androidDir,
  'capacitor-cordova-android-plugins',
  'build.gradle',
)
const localLibraryDirs = [
  path.join(androidDir, 'app', 'libs'),
  path.join(androidDir, 'capacitor-cordova-android-plugins', 'src', 'main', 'libs'),
  path.join(androidDir, 'capacitor-cordova-android-plugins', 'libs'),
]

async function listLocalAndroidLibraries(directory) {
  try {
    const entries = await readdir(directory, { withFileTypes: true })
    const libraries = []

    for (const entry of entries) {
      const entryPath = path.join(directory, entry.name)

      if (entry.isDirectory()) {
        libraries.push(...await listLocalAndroidLibraries(entryPath))
      } else if (/\.(?:aar|jar)$/i.test(entry.name)) {
        libraries.push(entryPath)
      }
    }

    return libraries
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

const localLibraries = (await Promise.all(
  localLibraryDirs.map(listLocalAndroidLibraries),
)).flat()

if (localLibraries.length > 0) {
  console.log('Keeping Capacitor flatDir repositories for local Android libraries:')
  for (const library of localLibraries) console.log(`  ${path.relative(androidDir, library)}`)
  process.exit(0)
}

let buildFile
try {
  buildFile = await readFile(generatedBuildFile, 'utf8')
} catch (error) {
  if (error?.code === 'ENOENT') process.exit(0)
  throw error
}

const generatedFlatDir = /\n\s*flatDir\s*\{\s*\n\s*dirs\s+['"]src\/main\/libs['"]\s*,\s*['"]libs['"]\s*\n\s*\}/
const normalizedBuildFile = buildFile.replace(generatedFlatDir, '')

if (normalizedBuildFile.includes('flatDir')) {
  throw new Error(
    `Unrecognized flatDir declaration in ${generatedBuildFile}; refusing to modify generated Gradle configuration.`,
  )
}

if (normalizedBuildFile !== buildFile) {
  await writeFile(generatedBuildFile, normalizedBuildFile)
  console.log('Removed unused flatDir repository from generated Capacitor Android configuration.')
}
