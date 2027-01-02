cask "linetap" do
  arch arm: "arm64"

  version "0.2.0"
  sha256 :no_check # Replace with SHA-256 from Linetap.dmg.sha256 published with the v0.2.0 GitHub Release

  url "https://github.com/MohMaya/linetap/releases/download/v#{version}/Linetap.dmg",
      verified: "github.com/MohMaya/linetap/"
  name "Linetap"
  desc "Local MCP gateway — native macOS app and CLI for AI tools"
  homepage "https://github.com/MohMaya/linetap"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on macos: ">= :sequoia"
  depends_on arch: :arm64

  app "Linetap.app"
  binary "#{appdir}/Linetap.app/Contents/MacOS/linetap"

  zap trash: [
    "~/.config/linetap",
    "~/Library/Application Support/Linetap",
    "~/Library/Caches/io.linetap.app",
    "~/Library/Preferences/io.linetap.app.plist",
    "~/Library/Saved Application State/io.linetap.app.savedState",
  ]
end
