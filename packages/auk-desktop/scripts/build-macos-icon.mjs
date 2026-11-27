import { mkdirSync, existsSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import path from "node:path"

if (process.platform === "darwin") {
  const desktop = fileURLToPath(new URL("../", import.meta.url))
  const output = path.join(desktop, "src-tauri/icons/macos/generated")
  mkdirSync(output, { recursive: true })
  const result = spawnSync(
    "xcrun",
    [
      "actool",
      path.join(desktop, "src-tauri/icons/macos/AppIcon.icon"),
      "--compile",
      output,
      "--platform",
      "macosx",
      "--minimum-deployment-target",
      "10.13",
      "--app-icon",
      "AppIcon",
      "--include-all-app-icons",
      "--target-device",
      "mac",
      "--output-partial-info-plist",
      path.join(output, "partial.plist"),
    ],
    { stdio: "inherit" }
  )
  if (
    result.error ||
    result.status !== 0 ||
    !existsSync(path.join(output, "Assets.car"))
  ) {
    throw new Error(
      "macOS icon compilation failed. Select a full Xcode 26+ installation with Icon Composer support."
    )
  }
  console.log(
    "Compiled macOS AppIcon asset catalog; the original ICNS remains the legacy fallback."
  )
}
