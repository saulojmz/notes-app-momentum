/*
 * Build the Windows installer on Linux or macOS without Wine.
 *
 * electron-builder reaches for Wine twice on a non-Windows host: to stamp the exe with rcedit
 * (replaced by after-pack.cjs) and to extract the uninstaller by running the installer. For the
 * second it already ships a pure-JavaScript extractor that it only enables on macOS Catalina,
 * where 32-bit Wine cannot run; this wrapper switches that path on everywhere.
 */
const path = require('path');
const builderDir = path.dirname(require.resolve('electron-builder/package.json'));
const macos = require(require.resolve('app-builder-lib/out/util/macosVersion', { paths: [builderDir] }));
macos.isMacOsCatalina = () => true;

const { build, Platform, Arch } = require('electron-builder');
build({
  targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
  publish: 'never',
  config: { win: { signAndEditExecutable: false } },
}).then((files) => {
  console.log(files.filter((f) => f.endsWith('.exe')).join('\n'));
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
