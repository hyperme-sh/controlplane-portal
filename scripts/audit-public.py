#!/usr/bin/env python3
"""Static Portal source and saved-container preparation checks; never publishes."""
import base64
import argparse
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess
import tarfile
from urllib.parse import urlsplit
import zipfile

ROOT = Path(__file__).resolve().parents[1]
LIMIT = 256 * 1024 * 1024
PATTERNS = {
    'private-key': re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----[ \t]*(?:\r?\n|\\n)[A-Za-z0-9+/=]{32,}'),
    'service-token': re.compile(rb'(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk_live_[A-Za-z0-9]{20,}|whsec_[A-Za-z0-9]{24,})'),
    'azure-account-key': re.compile(rb'AccountKey=[A-Za-z0-9+/]{60,}={0,2}'),
}
PRIVATE_PARTS = {'payment_service', 'billing_service', 'panopticon_private', 'hosted_billing'}


class AuditFinding(ValueError):
    """A diagnostic containing only scanner-owned text."""


def canonical(name):
    if not isinstance(name, str) or '\\' in name or name.startswith('/') or '..' in PurePosixPath(name).parts:
        raise AuditFinding('Unsafe archive path')
    return str(PurePosixPath(name)).rstrip('/')


def scan_bytes(data):
    for label, pattern in PATTERNS.items():
        if pattern.search(data):
            raise AuditFinding('Forbidden credential category: '+label)


def scan_name(name):
    parts = PurePosixPath(name).parts
    if any(part in PRIVATE_PARTS for part in parts):
        raise AuditFinding('Private owner module in public payload')
    for part in parts:
        if (part == '.git' or part == '.npmrc' or part in ('.env', '.env.local', '.env.production', '.env.development')
                or part.endswith(('.pem', '.key', '.pfx', '.p12'))):
            raise AuditFinding('Private file in public payload')
    if 'node_modules/stripe/' in name or name.endswith('node_modules/stripe/package.json'):
        raise AuditFinding('Server billing SDK in Portal payload')


def bounded(stream, size):
    if size < 0 or size > LIMIT:
        raise AuditFinding('Oversized audit member')
    data = stream.read(size+1)
    if len(data) != size:
        raise AuditFinding('Archive member size differs')
    return data


def pairing_dependencies(root):
    manifest=json.loads((root/'vendor/pairing/sources.json').read_text())
    expected={'sea-device-link':'hyperme-sh/controlplane-sdk','auth-sea-relay':'hyperme-sh/auth-service','acl-sea-device-authority':'hyperme-sh/acl-service','sociacl-ids':'FyberLabs/SociACL','sea-device-link-ui':'hyperme-sh/controlplane-portal'}
    if manifest.get('version')!=1 or len(manifest.get('packages',[]))!=len(expected): raise AuditFinding('Invalid pairing manifest')
    allowed={}
    for row in manifest['packages']:
        if row.get('name') not in expected or row.get('repository')!=expected.pop(row['name']) or not re.fullmatch('[a-f0-9]{40}',row.get('revision','')) or not re.fullmatch(r'[a-z0-9.-]+\.tgz',row.get('file','')): raise AuditFinding('Invalid owner package')
        path='vendor/pairing/'+row['file'];data=(root/path).read_bytes()
        if hashlib.sha256(data).hexdigest()!=row.get('sha256'): raise AuditFinding('Owner package digest mismatch')
        allowed[row['name']]={'resolved':'file:'+path,'integrity':'sha512-'+base64.b64encode(hashlib.sha512(data).digest()).decode()}
    return allowed


def dependency_inventory(lock, pairing=None):
    if lock.get('lockfileVersion') != 3 or not lock.get('packages'):
        raise AuditFinding('Complete npm lock required')
    result = []
    for path, item in sorted(lock['packages'].items()):
        if not path:
            continue
        name = path.rsplit('node_modules/', 1)[-1]
        approved=(pairing or {}).get(name)
        if approved and item.get('resolved')==approved['resolved'] and item.get('integrity')==approved['integrity'] and item.get('version'):
            result.append({'name':name,'version':item['version'],'resolved':item['resolved'],'integrity':item['integrity'],'owner_package':True})
            continue
        url = urlsplit(item.get('resolved', ''))
        if (url.scheme != 'https' or url.netloc != 'registry.npmjs.org' or url.username or url.password
                or url.query or url.fragment or not item.get('version')
                or not re.fullmatch(r'sha512-[A-Za-z0-9+/]+=*', item.get('integrity', ''))):
            raise AuditFinding('Dependency needs public origin and integrity review')
        if name == 'stripe' or name in PRIVATE_PARTS:
            raise AuditFinding('Private/server billing implementation dependency')
        result.append({'name':name,'version':item['version'],'license':item.get('license','UNDECLARED'),
                       'resolved':item['resolved'],'integrity':item['integrity'],'development':bool(item.get('dev'))})
    return result


def source(root):
    paths = subprocess.check_output(['git','ls-files','-z','--cached','--others','--exclude-standard'],cwd=root).decode().split('\0')
    count = 0
    for name in sorted(set(paths)-{''}):
        path = root/name
        if path.is_symlink():
            raise AuditFinding('Source links require an explicit boundary review')
        if not path.exists():
            continue  # A staged/tracked deletion is absent from the proposed tree.
        scan_name(name)
        with path.open('rb') as stream:
            scan_bytes(bounded(stream,path.stat().st_size))
        count += 1
    owner = json.loads((root/'contracts/owner-inputs.json').read_text())
    if 'deployed_source' in owner or 'live_export_sha256' in owner:
        raise AuditFinding('Private deployment metadata in owner contract')
    dependencies = dependency_inventory(json.loads((root/'package-lock.json').read_text()), pairing_dependencies(root))
    provenance = json.loads((root/'public/third-party/shadcn/provenance.json').read_text())
    for path, field in [('public/third-party/shadcn/LICENSE.txt','license_sha256'),
                        ('src/styles/vendor/shadcn.css','stylesheet_sha256')]:
        if hashlib.sha256((root/path).read_bytes()).hexdigest() != provenance[field]:
            raise AuditFinding('Vendored style attribution or bytes changed')
    sdk = json.loads((root/'public/third-party/sdk-auth/provenance.json').read_text())
    for path, field in [('vendor/sdk-auth/keycloakAuth.ts','source_sha256'),
                        ('public/third-party/sdk-auth/LICENSE.txt','license_sha256')]:
        if hashlib.sha256((root/path).read_bytes()).hexdigest() != sdk[field]:
            raise AuditFinding('Vendored SDK attribution or bytes changed')
    for name in ('LICENSE', 'NOTICE'):
        if not (root/name).read_text().strip():
            raise AuditFinding('Missing owner legal text')
    return {'source_files':count,'dependencies':dependencies,'publication_allowed':False,
            'publication_blockers':['Dependency/history/image clearance','Infra #993 publication authority']}


def history(root):
    paths = subprocess.check_output(
        ['git', 'log', '--all', '--root', '--no-renames', '--format=', '--name-only', '-z'], cwd=root
    ).split(b'\0')
    blocked_paths = 0
    for path in set(paths) - {b''}:
        try:
            scan_name(path.decode(errors='surrogateescape'))
        except ValueError:
            blocked_paths += 1

    objects = subprocess.check_output(
        ['git', 'rev-list', '--all', '--objects', '--no-object-names'], cwd=root
    )
    listing = subprocess.check_output(
        ['git', 'cat-file', '--batch-check'], input=objects, cwd=root
    ).splitlines()
    blocked_objects = []
    count = 0
    with subprocess.Popen(['git', 'cat-file', '--batch'], cwd=root,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as git:
        for row in listing:
            oid, kind, size = row.split()
            if kind != b'blob':
                continue
            count += 1
            if int(size) > LIMIT:
                blocked_objects.append(oid.decode())
                continue
            git.stdin.write(oid + b'\n')
            git.stdin.flush()
            if git.stdout.readline().strip() != row:
                raise AuditFinding('Historical blob lookup changed')
            data = git.stdout.read(int(size))
            if len(data) != int(size) or git.stdout.read(1) != b'\n':
                raise AuditFinding('Historical blob framing changed')
            try:
                Payload().data('history/' + oid.decode(), data)
                if data.startswith(b'PK\x03\x04'):
                    Payload().data('history/blob.zip', data)
                elif data.startswith(b'\x1f\x8b'):
                    Payload().data('history/blob.tgz', data)
            except (ValueError, tarfile.TarError, zipfile.BadZipFile):
                blocked_objects.append(oid.decode())
        git.stdin.close()
        if git.wait():
            raise AuditFinding('Historical blob scan did not finish')
    return {'history_blobs': count, 'blocked_paths': blocked_paths,
            'blocked_objects': blocked_objects, 'publication_allowed': False}


class Payload:
    def __init__(self):
        self.files = set()
        self.final_files = {}
        self.license_hashes = set()
        self.stylesheet = False
        self.total = 0
        self.notice_inventory = None

    def data(self, name, data, depth=0):
        self.total += len(data)
        if self.total > 2 * 1024 * 1024 * 1024 or depth > 4:
            raise AuditFinding('Payload scan budget exceeded')
        scan_name(name)
        scan_bytes(data)
        self.files.add(name)
        if name == 'app/THIRD_PARTY_NOTICES/inventory.json':
            self.notice_inventory = (hashlib.sha256(data).hexdigest(), json.loads(data))
        if name.endswith('public/third-party/shadcn/LICENSE.txt'):
            self.license_hashes.add(hashlib.sha256(data).hexdigest())
        # Next compiles the vendored stylesheet into runtime CSS.
        if name.endswith('.css') and '/static/' in '/'+name:
            self.stylesheet = True
        if name.endswith('.zip'):
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                for member in archive.infolist():
                    child=canonical(member.filename)
                    if member.is_dir():continue
                    if (member.external_attr >> 16) & 0o170000 == 0o120000:
                        raise AuditFinding('Nested archive links require review')
                    with archive.open(member) as stream:
                        self.data(child,bounded(stream,member.file_size),depth+1)
        elif name.endswith(('.tar.gz','.tgz')):
            with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:
                self.tar(archive,depth=depth+1)

    def tar(self, archive, *, layer=False, depth=0):
        for member in archive:
            name=canonical(member.name)
            if layer and PurePosixPath(name).name.startswith('.wh.'):
                parent=posixpath.dirname(name)
                target=parent if name.endswith('/.wh..wh..opq') or name=='.wh..wh..opq' else posixpath.join(parent,PurePosixPath(name).name[4:])
                self.final_files={path:digest for path,digest in self.final_files.items()
                                  if target and path!=target and not path.startswith(target+'/')}
                continue
            if layer and (name == 'qualified' or name.startswith('qualified/')):
                raise AuditFinding('Build archives belong outside the runtime image')
            if layer and not (name == 'app' or name.startswith('app/')):
                continue
            scan_name(name)
            if member.issym() or member.islnk():
                if layer:self.final_files.pop(name,None)
                if member.linkname.startswith('/') or '\\' in member.linkname:
                    raise AuditFinding('Absolute application archive link')
                target=posixpath.normpath(posixpath.join(posixpath.dirname(name),member.linkname)) if member.issym() else posixpath.normpath(member.linkname)
                if target=='..' or target.startswith('../') or (layer and not target.startswith('app/')):
                    raise AuditFinding('Application archive link escapes payload')
            elif member.isfile():
                with archive.extractfile(member) as stream:
                    data=bounded(stream,member.size)
                    self.data(name,data,depth)
                    if layer:self.final_files[name]=hashlib.sha256(data).hexdigest()
            elif not member.isdir():
                raise AuditFinding('Special application archive member')


def image(path, root, *, retained=False):
    payload=Payload()
    with tarfile.open(path,'r:*') as outer:
        members={}
        for member in outer:
            name=canonical(member.name)
            if name in members:raise AuditFinding('Duplicate saved image member')
            members[name]=member
        def read(name):
            member=members[canonical(name)]
            if not member.isfile():raise AuditFinding('Regular image metadata required')
            with outer.extractfile(member) as stream:return bounded(stream,member.size)
        manifest=json.loads(read('manifest.json'))
        if not isinstance(manifest,list) or len(manifest)!=1 or not manifest[0].get('Layers'):
            raise AuditFinding('Exactly one saved image required')
        config=read(manifest[0]['Config']);scan_bytes(config)
        metadata=json.loads(config)
        # Only fixed build/runtime defaults belong in a qualified image.
        for value in metadata.get('config',{}).get('Env',[]):
            key=value.split('=',1)[0]
            if re.search(r'(?:SECRET|TOKEN|PASSWORD|CREDENTIAL|PRIVATE_KEY)',key,re.I):
                raise AuditFinding('Credential environment in image configuration')
        for name in manifest[0]['Layers']:
            member=members[canonical(name)]
            if not member.isfile():raise AuditFinding('Regular image layer required')
            with outer.extractfile(member) as stream,tarfile.open(fileobj=stream,mode='r|*') as layer:
                payload.tar(layer,layer=True)
    if retained:
        if 'app/server.js' not in payload.final_files:
            raise AuditFinding('Retained runtime payload requires review')
        return {'application_files': len(payload.files), 'publication_allowed': False}
    expected=json.loads((root/'public/third-party/shadcn/provenance.json').read_text())['license_sha256']
    if (payload.license_hashes != {expected}
            or payload.final_files.get('app/public/third-party/shadcn/LICENSE.txt') != expected
            or not any(name.startswith('app/.next/static/') and name.endswith('.css') for name in payload.final_files)
            or 'app/server.js' not in payload.final_files):
        raise AuditFinding('Incomplete qualified Portal payload or vendor notice')
    for name in ('LICENSE', 'NOTICE', 'public/third-party/sdk-auth/LICENSE.txt',
                 'public/third-party/sdk-auth/provenance.json'):
        expected_legal = hashlib.sha256((root/name).read_bytes()).hexdigest()
        if payload.final_files.get('app/' + name) != expected_legal:
            raise AuditFinding('Missing or changed Portal owner/SDK notice')
    inventory_path = 'app/THIRD_PARTY_NOTICES/inventory.json'
    if not payload.notice_inventory or payload.final_files.get(inventory_path) != payload.notice_inventory[0]:
        raise AuditFinding('Missing dependency notice inventory')
    inventory = payload.notice_inventory[1]
    if (inventory.get('schema_version') != 1 or inventory.get('publication_allowed') is not False
            or not isinstance(inventory.get('packages'), list) or not inventory['packages']):
        raise AuditFinding('Invalid dependency notice inventory')
    retained = set()
    for package in inventory['packages']:
        if not isinstance(package.get('notices'), list) or not isinstance(package.get('unresolved'), list):
            raise AuditFinding('Incomplete dependency notice inventory')
        if not package['notices'] and 'notice-text-missing' not in package['unresolved']:
            raise AuditFinding('Missing dependency notice not reported')
        for notice in package['notices'] + package.get('records', []):
            name = canonical(notice['retained'])
            if not name.startswith('packages/') or name in retained:
                raise AuditFinding('Invalid retained dependency notice path')
            retained.add(name)
            if payload.final_files.get('app/THIRD_PARTY_NOTICES/' + name) != notice['sha256']:
                raise AuditFinding('Missing or changed dependency notice')
    return {'application_files':len(payload.files),'layers':len(manifest[0]['Layers']),
            'publication_allowed':False,'scope':'Application paths in every layer, nested distribution and image config'}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode',choices=('source', 'image', 'history', 'retained-image', 'registry-metadata'))
    parser.add_argument('--image',type=Path)
    parser.add_argument('--report',type=Path)
    args=parser.parse_args()
    if args.mode == 'source':
        report = source(ROOT)
    elif args.mode == 'history':
        report = history(ROOT)
    elif args.mode == 'registry-metadata':
        files = list(args.image.iterdir()) if args.image.is_dir() else [args.image]
        for path in files:
            with path.open('rb') as stream:
                scan_bytes(bounded(stream, path.stat().st_size))
        report = {'metadata_files': len(files), 'publication_allowed': False}
    else:
        report = image(args.image, ROOT, retained=args.mode == 'retained-image')
    if args.report:args.report.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='dependencies'}))
    if 'dependencies' in report:print('Locked dependency declarations inventoried:',len(report['dependencies']))
    if args.mode == 'history' and (report['blocked_paths'] or report['blocked_objects']):
        raise SystemExit(1)


if __name__=='__main__':
    try:main()
    except AuditFinding as error:
        print('Public preparation audit failed: ' + str(error))
        raise SystemExit(1)
    except Exception as error:
        # Paths and matched source bytes may themselves be private.
        print('Public preparation audit failed: '+type(error).__name__)
        raise SystemExit(1)
