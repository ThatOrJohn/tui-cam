class TuiCam < Formula
  desc "Turn a camera, screen or local media into terminal art"
  homepage "https://github.com/ThatOrJohn/tui-cam"
  url "https://github.com/ThatOrJohn/tui-cam/releases/download/v2.0.0/tui-cam-2.0.0.tar.gz"
  sha256 "b90ab6d487679c9fed7823414700af0aab717b3eb28087b25a09e16ffee0c62e"
  license "MIT"
  head "https://github.com/ThatOrJohn/tui-cam.git", branch: "main"

  depends_on "ffmpeg"
  depends_on :macos

  # OpenTUI ships a signed dylib without header space for a longer absolute ID.
  preserve_rpath

  # Keep the runtime in sync with package.json. No global Bun installation needed.
  resource "bun" do
    if Hardware::CPU.arm?
      url "https://registry.npmjs.org/@oven/bun-darwin-aarch64/-/bun-darwin-aarch64-1.4.5.tgz"
      sha256 "88c398ee13212e8b189119a2bddc7d240ae4f1252c1d0ae2ac1fd44c921fdcb1"
    else
      url "https://registry.npmjs.org/@oven/bun-darwin-x64/-/bun-darwin-x64-1.4.5.tgz"
      sha256 "406b8f14f1fd0d528167714df9fe821107ee684e0a2ce2aaac780f7f76e9a551"
    end
  end

  def install
    resource("bun").stage { libexec.install "bin/bun" }
    system libexec/"bun", "install", "--production", "--frozen-lockfile", "--ignore-scripts"
    libexec.install "src", "package.json", "node_modules", "tui-cam"
    (libexec/"node_modules/.bin").install_symlink libexec/"bun"
    bin.install_symlink libexec/"tui-cam"
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/tui-cam --version").strip unless version.head?
    assert_match "Usage:", shell_output("#{bin}/tui-cam --help")
    assert_match "libx264", shell_output("#{bin}/tui-cam --doctor")
    (testpath/"sample.ppm").write "P3\n2 1\n255\n0 0 0 255 255 255\n"
    system bin/"tui-cam", "sample.ppm", "--export", "art.png"
    assert_path_exists testpath/"art.png"
  end
end
