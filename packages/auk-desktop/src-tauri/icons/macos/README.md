# macOS app icon

`AppIcon.icon` preserves Auk's approved green background and white seabird. The
bird path comes from `output/branding/auk-icon-pack-v1-smooth/light/master.svg`;
it is committed here so packaging does not depend on the ignored output folder.
The background is an opaque Icon Composer fill, rather than a padded rounded
rectangle inside another system-provided background.

`pnpm --filter auk-desktop build` compiles this source using the selected full
Xcode (26 or newer) and `actool`. Non-macOS builds skip this step. Generated
`Assets.car` and other compiler outputs are ignored by Git.

`Info.macos.plist` selects `AppIcon`. Tauri bundles the compiled catalog as
`Contents/Resources/Assets.car`, and copies the existing complete
`icons/icon.icns` to `Contents/Resources/AppIcon.icns` as the matching legacy
fallback. The Apple compiler's generated ICNS is intentionally not used: it
contains fewer bitmap sizes than our existing fallback. No Windows/Linux icon
resources or minimum system version are changed.

The installed app must be rebuilt, signed and notarized normally after changes.
Do not patch or re-sign the installed notarized application as an icon-cache fix.
