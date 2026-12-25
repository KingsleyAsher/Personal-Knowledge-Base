"""Build the legacy @local bridge package that migrates old installs to the new npm name."""
from pathlib import Path
import base64
import gzip
import hashlib
import io
import json
import re
import tarfile

ROOT = Path(__file__).resolve().parents[1]
BRIDGE_PACKAGE = '@local/dsh-knowledge-base'
NEW_PACKAGE = '@kingsleyasher/dsh-knowledge-base'
BRIDGE_VERSION = '3.1.10'
BRIDGE_NOTE = """      {version:'3.1.10',force:true,items:[
        '旧包名桥接版本：插件将从 @local/dsh-knowledge-base 自动迁移到 @kingsleyasher/dsh-knowledge-base {new_version}。',
        '3.1.8 在 DSH 0.4 上仍会被兼容检查拒绝加载，需要手动安装 {new_version}；3.1.9 与 DSH 0.3 上的旧版本可自动完成桥接。',
        '升级会保留资料库、配置、凭据与解析状态；更新检查已调整为每 2 小时一次。',
      ]},
"""


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def extract(archive):
    files = {}
    with tarfile.open(archive, 'r:gz') as stream:
        for row in stream:
            if not row.isfile():
                continue
            if not row.name.startswith('package/'):
                raise RuntimeError('Unexpected package entry: ' + row.name)
            relative = row.name.removeprefix('package/')
            if '..' in Path(relative).parts or '\\' in relative or ':' in relative:
                raise RuntimeError('Unsafe package path: ' + relative)
            files[relative] = stream.extractfile(row).read()
    return files


def transform(files, new_version):
    package = json.loads(files['package.json'].decode('utf-8'))
    if package.get('name') != NEW_PACKAGE or package.get('version') != new_version:
        raise RuntimeError('Source package does not match the current release')
    package['name'] = BRIDGE_PACKAGE
    package['version'] = BRIDGE_VERSION
    files['package.json'] = (json.dumps(package, ensure_ascii=False, indent=2) + '\n').encode('utf-8')

    cordis = files['cordis.patch.yml'].decode('utf-8')
    if NEW_PACKAGE not in cordis:
        raise RuntimeError('cordis.patch.yml does not reference the current package name')
    files['cordis.patch.yml'] = cordis.replace(NEW_PACKAGE, BRIDGE_PACKAGE).encode('utf-8')

    client = files['src/client/index.js'].decode('utf-8')
    replacements = [
        (f"id: '{NEW_PACKAGE}'", f"id: '{BRIDGE_PACKAGE}'", 1),
        (f"const RELEASE_VERSION = '{new_version}'", f"const RELEASE_VERSION = '{BRIDGE_VERSION}'", 1),
        ("const RELEASE_NOTICES = [\n", "const RELEASE_NOTICES = [\n" + BRIDGE_NOTE.replace('{new_version}', new_version), 1),
        ("notice.releases.some(release => release.version === '3.2.1')",
         "notice.releases.some(release => release.version === '3.1.10' || release.version === '3.2.1')", 1),
    ]
    for old, new, count in replacements:
        if client.count(old) < count:
            raise RuntimeError('Bridge client transform missing: ' + old[:60])
        client = client.replace(old, new, count)
    files['src/client/index.js'] = client.encode('utf-8')

    updater = files['src/host/updates.js'].decode('utf-8')
    old_names = f"export const UPDATE_PACKAGE_NAMES = Object.freeze(['{NEW_PACKAGE}'])"
    new_names = f"export const UPDATE_PACKAGE_NAMES = Object.freeze(['{BRIDGE_PACKAGE}', '{NEW_PACKAGE}'])"
    if old_names not in updater:
        raise RuntimeError('Updater package-name declaration missing')
    updater = updater.replace(old_names, new_names, 1)
    for old, new in [
        ("main/release-manifest-v2.json'", "main/bridge-target-manifest.json'"),
        ("preview ? 'preview-manifest.json' : 'release-manifest-v2.json'",
         "preview ? 'preview-manifest.json' : 'bridge-target-manifest.json'"),
    ]:
        if updater.count(old) != 1:
            raise RuntimeError('Bridge target manifest path transform missing: ' + old)
        updater = updater.replace(old, new, 1)
    files['src/host/updates.js'] = updater.encode('utf-8')

    core = files['packages/kb-core/src/kbcore.js'].decode('utf-8')
    old_core = f"export const VERSION = '{new_version}'"
    if old_core not in core:
        raise RuntimeError('Runtime version declaration missing')
    files['packages/kb-core/src/kbcore.js'] = core.replace(old_core, f"export const VERSION = '{BRIDGE_VERSION}'", 1).encode('utf-8')
    return files


def build_id(files):
    index = files['src/host/index.js'].decode('utf-8')
    match = re.search(r'const list = (\[.*?\])', index)
    if not match:
        raise RuntimeError('Build inventory missing')
    build = re.findall(r"'([^']+)'", match.group(1))
    digest = hashlib.sha256()
    for relative in build:
        if relative not in files:
            raise RuntimeError('Bridge build file missing: ' + relative)
        digest.update((relative + '\0' + sha(files[relative]) + '\n').encode())
    return build, digest.hexdigest()[:16]


def write_archive(files, destination):
    raw = io.BytesIO()
    with gzip.GzipFile(fileobj=raw, mode='wb', mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode='w') as stream:
            for relative, data in sorted(files.items()):
                info = tarfile.TarInfo('package/' + relative)
                info.size = len(data)
                info.mode = 0o644
                info.mtime = 0
                stream.addfile(info, io.BytesIO(data))
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(raw.getvalue())
    return raw.getvalue()


def main():
    package = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))
    if package.get('name') != NEW_PACKAGE:
        raise RuntimeError('Current package name is not ' + NEW_PACKAGE)
    new_version = package['version']
    source = ROOT / 'dist' / ('local-dsh-knowledge-base-' + new_version + '.tgz')
    if not source.is_file():
        raise RuntimeError('Package the current release before building the bridge: ' + source.name)
    files = transform(extract(source), new_version)
    build, build_id_value = build_id(files)
    destination = ROOT / 'dist' / ('local-dsh-knowledge-base-' + BRIDGE_VERSION + '.tgz')
    raw = write_archive(files, destination)
    manifest = {
        'package': BRIDGE_PACKAGE,
        'version': BRIDGE_VERSION,
        'buildId': build_id_value,
        'tgz': destination.name,
        'bytes': len(raw),
        'sha256': sha(raw),
        'integrity': 'sha512-' + base64.b64encode(hashlib.sha512(raw).digest()).decode(),
        'packageFileCount': len(files),
        'buildFileCount': len(build),
        'files': [{'path': rel, 'bytes': len(data), 'sha256': sha(data)} for rel, data in sorted(files.items())],
        'validation': {'productionInstalled': False, 'formalRuntimeVerified': False, 'realModelAnswerVerified': False, 'realCloudApiTested': False},
    }
    parts = ROOT / 'dist' / 'update-parts' / manifest['sha256']
    parts.mkdir(parents=True, exist_ok=True)
    part_bytes = 384 * 1024
    for index, offset in enumerate(range(0, len(raw), part_bytes)):
        (parts / (str(index).zfill(4) + '.b64')).write_bytes(base64.b64encode(raw[offset:offset + part_bytes]))
    assert b''.join(base64.b64decode(p.read_bytes(), validate=True) for p in sorted(parts.glob('*.b64'))) == raw
    (ROOT / 'legacy-release-manifest-v2.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (ROOT / 'legacy-preview-manifest.json').write_text(json.dumps({'package': BRIDGE_PACKAGE, 'channel': 'preview', 'active': False}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    target_manifest = ROOT / 'release-manifest-v2.json'
    if json.loads(target_manifest.read_text(encoding='utf-8')).get('version') != new_version:
        raise RuntimeError('Current release manifest does not match the source package')
    (ROOT / 'bridge-target-manifest.json').write_text(target_manifest.read_text(encoding='utf-8'), encoding='utf-8')
    print(json.dumps({k: manifest[k] for k in ['package', 'version', 'buildId', 'bytes', 'sha256', 'packageFileCount']}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
