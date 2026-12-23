# Third-party notices

Release draft for maintainers and recipients. Retain these notices with the corresponding materials. Review the exact distribution before publishing, because web assets, native binaries and developer tools have different contents.

## Fonts and artwork

- **Outfit.** Copyright 2021 The Outfit Project Authors. SIL Open Font License 1.1. The [Outfit license](design/video/public/fonts/Outfit-OFL.txt) covers the retained Outfit font files.
- **Source Sans 3.** Copyright 2010–2020 Adobe. SIL Open Font License 1.1. The [Source Sans 3 license](design/video/public/fonts/SourceSans3-OFL.txt) reserves the font name Source.
- **Varela Round.** Copyright 2023 The Varela Round Project Authors. SIL Open Font License 1.1. The [Varela Round license](design/brand/fonts/VarelaRound-OFL.txt) reserves Varela and Varela Round.
- **Figtree in source history.** Copyright 2022 The Figtree Project Authors. SIL Open Font License 1.1. The historical font and its license are in `design/brand/fonts/` in the commits that include them.
- **Sample illustrations.** The offline release uses generated illustrations in `public/example-fixtures`. Stock photos, recordings, captured screens and the launch film are outside this build.

## Icon collections

These versions identify the pinned Iconify data. The first eight collections appeared in the offline web or mobile render inventory. Circle Flags and Remix Icon were also configured. The web server can supply icons on demand. The [verbatim publisher notices](public/third-party-licenses/) supplement the pinned collection metadata.

| Collection | Version | Credit and terms |
| --- | --- | --- |
| Bootstrap Icons | 1.2.7 | The Bootstrap Authors, [MIT](public/third-party-licenses/Bootstrap-Icons-1.13.1.txt) |
| Hugeicons | 1.2.35 | Hugeicons, [MIT for the free collection](public/third-party-licenses/Hugeicons-Free.txt) |
| Ionicons | 1.2.7 | Ben Sperry, [MIT](public/third-party-licenses/Ionicons-8.0.13.txt) |
| Lucide | 1.2.70 | Lucide and Feather contributors, [ISC and MIT notices](public/third-party-licenses/Lucide.txt) |
| Noto Emoji SVG | 1.2.7 | Google Inc, [SVG notice](public/third-party-licenses/Noto-Emoji-SVG.txt) and [Apache-2.0 license](public/third-party-licenses/Apache-2.0.txt) |
| Phosphor | 1.2.2 | Phosphor Icons, [MIT](public/third-party-licenses/Phosphor-2.1.1.txt) |
| Simple Icons | 1.2.56 | Simple Icons Collaborators, [CC0-1.0 and brand terms](public/third-party-licenses/Simple-Icons-15.18.0.txt) |
| Solar | 1.2.5 | [480 Design](https://www.figma.com/community/file/1166831539721848736), [CC BY 4.0](public/third-party-licenses/Solar-CC-BY-4.0.txt). The app applies UI colors and sizing. |
| Circle Flags | 1.2.14 | HatScripts, [MIT](public/third-party-licenses/Circle-Flags-1.0.0.txt) |
| Remix Icon | 1.2.10 | Remix Design, [Apache-2.0 for upstream 4.8.0](public/third-party-licenses/Remix-Icon-4.8.0.txt) |

Company and platform marks may have separate trademark terms. Check the Day One, Journey and Diarium images in `public/app-icons/` and the Apple, Google and Android glyphs used for account and store links. The Apple Journal comparison uses the project's generic journal drawing.

Hugeicons, Lucide, Noto and Solar report their license and author without an upstream artwork version. The linked texts identify the free Hugeicons package, Lucide assets, Noto SVG terms and the Solar source artwork. Verify the asset lineage and any icon-specific notices before release.

The included Lucide and Feather notices match the [publisher's pinned license text](https://github.com/lucide-icons/lucide/blob/e715245d62667c800e7f54c94b1b023692e900a3/LICENSE) byte for byte.

## Gradle wrapper

The Android source contains the Gradle Wrapper scripts and JAR under Apache License 2.0. Preserve the original headers and the [license from the JAR](third-party/licenses/Gradle-Wrapper-Apache-2.0.txt). The wrapper is pinned to Gradle 8.14.3. [Gradle project](https://github.com/gradle/gradle).

## Web and static mobile software

The [bundled notices](public/third-party-notices.txt) list the pinned packages observed during the web and mobile builds and preserve their available notices. The mobile bundle here is the web shell. A final signed mobile package also needs notices for the resolved native dependencies.

- **Drizzle ORM 0.45.4 and RevenueCat internal ESM 18.33.1.** Preserve the [Drizzle Apache-2.0 text](public/third-party-licenses/Drizzle-ORM-0.45.4.txt) and [RevenueCat MIT text](public/third-party-licenses/RevenueCat-internal-ESM-18.33.1.txt) from their release-linked source revisions.
- **NuxtHub Core 0.10.10.** Its package metadata says [Apache-2.0](public/third-party-licenses/Apache-2.0.txt). The package and upstream release tag contain the same [MIT license text](public/third-party-licenses/NuxtHub-Core-0.10.10.txt). Both texts accompany the notices. Confirm the intended terms before redistribution.
- **Capgo Audio Recorder 8.2.7.** Preserve the [MPL-2.0 license](public/third-party-licenses/Capgo-Audio-Recorder-8.2.7.txt) and make the covered files, including any locally modified covered files, available with each distribution. [Source at the published package commit](https://github.com/Cap-go/capacitor-audio-recorder/tree/380da3176b797f3493722c3edcfc18bf9f02bb02).
- **PostHog JS 1.364.0.** Preserve the [Apache-2.0 license and credits](public/third-party-licenses/PostHog-JS-1.364.0.txt) from the package.

## Developer tools and external services

- **Remotion 4.0.537.** The separate film tool uses Remotion under its vendor terms. Review the applicable entity and use before running, distributing or bundling those tools. Both application builds exclude the film tool and compositor. [Remotion terms](https://www.remotion.pro/license).
- **Native image tooling.** Installed Sharp libvips prebuilds are LGPL-3.0-or-later. Keep these binaries out of shipped artifacts unless the distributor verifies the required notices, corresponding library source and replacement or relinking path.
- **External services.** Platform SDKs, remote font delivery, payment, hosting, identity and analytics have separate terms. Review what the chosen distribution actually uses.
