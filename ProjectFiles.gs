// TS8 project files extension for the existing web app. No new credentials.
// Register inside doGet after reading op:
//   if (op === 'projectFilesInfo') return json_({ok:true, projectFilesVersion:1});
// Register inside doPost after the secret check, before the legacy PDF handler:
//   if (data.op === 'projectFile') return projectFile_(data);
// Update the existing web app deployment to use the new version, retaining its URL.
// Only use this project's Drive container. Never take a destination path from a client.
const PROJECT_FILES_ROOT = '1wMBKxMWogRx9XsxlVkoXw48xa1M2JWPP';

function projectFolder_(data) {
  var key = String(data.projectId || '');
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(key)) throw Error('無效項目編號');
  var root = DriveApp.getFolderById(PROJECT_FILES_ROOT);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var props = PropertiesService.getScriptProperties();
    var saved = props.getProperty('ts8.folder.' + key);
    var candidate = saved || String(data.projectFolderId || '');
    var folder;
    if (candidate) {
      // Resolve among direct children only, including folders created before this feature.
      var folders = root.getFolders();
      while (folders.hasNext()) {
        var child = folders.next();
        if (child.getId() === candidate && !child.isTrashed()) { folder = child; break; }
      }
      if (!folder) throw Error('找不到原來的項目資料夾，請檢查 Drive');
    } else {
      var name = [data.projectName, data.jobNo].filter(Boolean).join(' - ')
        .replace(/[\/\\\x00-\x1f]/g, '_').trim().slice(0, 140) || 'TS8';
      folder = root.createFolder(name + ' [' + key + ']');
    }
    if (!saved) props.setProperty('ts8.folder.' + key, folder.getId());
    return folder;
  } finally { lock.releaseLock(); }
}

function projectFile_(data) {
  var encoded = String(data.base64 || '');
  if (!encoded || encoded.length > MAX_B64) throw Error('檔案無效或超過 9 MB');
  var bytes = Utilities.base64Decode(encoded);
  var header = bytes.slice(0, 12).map(function(b){ return b & 255; });
  var magic = String.fromCharCode.apply(null, header);
  var mime = String(data.mimeType || '');
  var ext;
  if (mime === 'application/pdf' && magic.indexOf('%PDF-') === 0) ext = 'pdf';
  if (mime === 'image/jpeg' && header[0] === 255 && header[1] === 216 && header[2] === 255) ext = 'jpg';
  if (mime === 'image/png' && magic.indexOf('\x89PNG\r\n\x1a\n') === 0) ext = 'png';
  if (mime === 'image/webp' && magic.slice(0,4) === 'RIFF' && magic.slice(8,12) === 'WEBP') ext = 'webp';
  if (!ext) throw Error('只接受 PDF、JPEG、PNG 或 WebP');
  var name = String(data.filename || '').replace(/[\/\\\x00-\x1f]/g, '_').trim().slice(0,180);
  if (!name.toLowerCase().endsWith('.'+ext) && !(ext==='jpg' && /\.jpeg$/i.test(name))) {
    name = (name || 'TS8') + '.' + ext;
  }
  var folder = projectFolder_(data);
  var file = folder.createFile(Utilities.newBlob(bytes, mime, name));
  // Inherit the folder ACL. Do not publish site photos or drawings.
  try { appendAudit_({ t:new Date().toISOString(), kind:'upload', path:'TS8 project', note:name, cid:String(data.cid || '').slice(0,64) }); } catch (_) {}
  return json_({ok:true,id:file.getId(),name:name,projectFolderId:folder.getId()});
}
