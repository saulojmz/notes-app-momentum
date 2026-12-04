/*
 * electron-builder normally stamps the Windows executable (icon, version strings) with rcedit,
 * which needs Wine on Linux and macOS. This hook does the same job in pure JavaScript, so a
 * Windows installer can be built from any machine. On Windows itself rcedit already ran, so it skips.
 */
const fs = require('fs');
const path = require('path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32' || process.platform === 'win32') return;
  const { NtExecutable, NtExecutableResource, Resource, Data } = require('resedit');
  const { appInfo } = context.packager;
  const exe = path.join(context.appOutDir, `${appInfo.productFilename}.exe`);
  const pe = NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
  const res = NtExecutableResource.from(pe);

  const ico = Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map((i) => i.data));

  const [major = 0, minor = 0, patch = 0] = appInfo.version.split('.').map((n) => parseInt(n, 10) || 0);
  const info = Resource.VersionInfo.fromEntries(res.entries)[0] ?? Resource.VersionInfo.createEmpty();
  info.setFileVersion(major, minor, patch, 0, 1033);
  info.setProductVersion(major, minor, patch, 0, 1033);
  info.setStringValues({ lang: 1033, codepage: 1200 }, {
    FileDescription: appInfo.productName,
    ProductName: appInfo.productName,
    CompanyName: appInfo.companyName || appInfo.productName,
    LegalCopyright: appInfo.copyright,
    OriginalFilename: `${appInfo.productFilename}.exe`,
    InternalName: appInfo.productFilename,
    FileVersion: appInfo.version,
    ProductVersion: appInfo.version,
  });
  info.outputToResourceEntries(res.entries);
  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
  console.log(`  • stamped icon and version info into ${path.basename(exe)} without rcedit`);
};
