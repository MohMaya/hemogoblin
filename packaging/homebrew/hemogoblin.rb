cask "hemogoblin" do
  arch arm: "arm64"

  version "0.1.0"
  sha256 :no_check # Replace with SHA-256 from target/distribution/#{version}/Hemogoblin.dmg.sha256 on release

  url "https://github.com/MohMaya/hemogoblin/releases/download/v#{version}/Hemogoblin.dmg",
      verified: "github.com/MohMaya/hemogoblin/"
  name "Hemogoblin"
  desc "Local MCP gateway and control plane for AI apps"
  homepage "https://github.com/MohMaya/hemogoblin"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on macos: ">= :sequoia"
  depends_on arch: :arm64

  app "Hemogoblin.app"
  binary "#{appdir}/Hemogoblin.app/Contents/MacOS/hemogoblin"

  zap trash: [
    "~/.config/hemogoblin",
    "~/Library/Application Support/Hemogoblin",
    "~/Library/Caches/io.hemogoblin.app",
    "~/Library/Preferences/io.hemogoblin.app.plist",
    "~/Library/Saved Application State/io.hemogoblin.app.savedState",
  ]
end
