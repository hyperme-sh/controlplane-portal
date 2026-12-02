"""Offline scanner contracts using synthetic bytes; no image build or network."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch
import zipfile

spec=importlib.util.spec_from_file_location('audit_public',Path(__file__).with_name('audit-public.py'))
audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)


def tar_bytes(files):
    stream=io.BytesIO()
    with tarfile.open(fileobj=stream,mode='w') as archive:
        for name,data in files.items():
            item=tarfile.TarInfo(name);item.size=len(data);archive.addfile(item,io.BytesIO(data))
    return stream.getvalue()


class PublicAudit(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        directory=self.root/'public/third-party/shadcn';directory.mkdir(parents=True)
        for name in ('LICENSE','NOTICE','public/third-party/sdk-auth/LICENSE.txt',
                     'public/third-party/sdk-auth/provenance.json'):
            target=self.root/name;target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(b'fixture legal text')
        self.notice=b'Original MIT notice'
        (directory/'provenance.json').write_text(json.dumps({'license_sha256':hashlib.sha256(self.notice).hexdigest()}))

    def image(self,layers,env=None):
        files={'config.json':json.dumps({'config':{'Env':env or ['NODE_ENV=production']}}).encode(),
               'manifest.json':json.dumps([{'Config':'config.json','Layers':[str(i)+'/layer.tar' for i in range(len(layers))]}]).encode()}
        files.update({str(i)+'/layer.tar':tar_bytes(layer) for i,layer in enumerate(layers)})
        path=self.root/'image.tar';path.write_bytes(tar_bytes(files));return path

    def payload(self):
        dependency_notice = b'Fixture dependency notice'
        inventory = {'schema_version':1, 'publication_allowed':False, 'packages':[
            {'notices':[{'retained':'packages/fixture/LICENSE',
                         'sha256':hashlib.sha256(dependency_notice).hexdigest()}], 'records':[{'retained':'packages/fixture/source.json',
                         'sha256':hashlib.sha256(b'upstream metadata').hexdigest()}], 'unresolved':[]}]}
        return {'app/THIRD_PARTY_NOTICES/packages/fixture/source.json':b'upstream metadata',
                'app/THIRD_PARTY_NOTICES/packages/fixture/LICENSE':dependency_notice,
                'app/THIRD_PARTY_NOTICES/inventory.json':json.dumps(inventory).encode(),
                **{'app/'+name:(self.root/name).read_bytes() for name in
                   ('LICENSE','NOTICE','public/third-party/sdk-auth/LICENSE.txt',
                    'public/third-party/sdk-auth/provenance.json')}, 'app/server.js' :b'console.log("fixture")',
                'app/.next/static/css/site.css':b'body { color: black; }',
                'app/public/third-party/shadcn/LICENSE.txt':self.notice}

    def test_dangling_source_link_requires_review(self):
        (self.root/'dangling').symlink_to('missing-private-file')
        with patch.object(audit.subprocess,'check_output',return_value=b'dangling\0'),self.assertRaises(ValueError):
            audit.source(self.root)

    def test_history_finds_a_deleted_credential_without_returning_bytes(self):
        def git(*args):
            return subprocess.check_output(
                ['git', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', *args],
                cwd=self.root,
            ).strip()

        git('init', '-q')
        target = self.root / '.env'
        target.write_bytes(b'gh' + b'p_' + b'z' * 36)
        git('add', '-f', '.env')
        git('commit', '-qm', 'fixture')
        oid = git('rev-parse', 'HEAD:.env').decode()
        git('rm', '-q', '.env')
        git('commit', '-qm', 'remove')
        report = audit.history(self.root)
        self.assertEqual(report['blocked_objects'], [oid])
        self.assertEqual(report['blocked_paths'], 1)

    def test_retained_image_checks_historical_layers_without_current_notices(self):
        self.assertEqual(
            audit.image(self.image([{'app/server.js': b'fixture'}]), self.root, retained=True)
            ['application_files'],
            1,
        )
        with self.assertRaises(ValueError):
            audit.image(self.image([{'app/server.js': b'fixture', 'app/.env': b'private'},
                                    {'app/.wh..env': b''}]), self.root, retained=True)

    def test_valid_application_and_notice(self):
        report=audit.image(self.image([self.payload()]),self.root)
        self.assertFalse(report['publication_allowed'])
        self.assertEqual(report['layers'],1)

    def test_owner_and_sdk_notices_cannot_be_removed_or_changed(self):
        for name in ('LICENSE','NOTICE','public/third-party/sdk-auth/LICENSE.txt',
                     'public/third-party/sdk-auth/provenance.json'):
            data=self.payload();data['app/'+name]=b'changed'
            with self.subTest(name=name),self.assertRaises(ValueError):
                audit.image(self.image([data]),self.root)
            data=self.payload();del data['app/'+name]
            with self.subTest(missing=name),self.assertRaises(ValueError):
                audit.image(self.image([data]),self.root)

    def test_dependency_notices_survive_final_layers(self):
        for name in ('inventory.json','packages/fixture/LICENSE','packages/fixture/source.json'):
            data=self.payload();del data['app/THIRD_PARTY_NOTICES/'+name]
            with self.subTest(missing=name),self.assertRaises(ValueError):
                audit.image(self.image([data]),self.root)
            data=self.payload()
            with self.subTest(whiteout=name),self.assertRaises(ValueError):
                parent, _, leaf=name.rpartition('/')
                whiteout='app/THIRD_PARTY_NOTICES/'+(parent+'/' if parent else '')+'.wh.'+leaf
                audit.image(self.image([data,{whiteout:b''}]),self.root)

    def test_deleted_secret_still_fails(self):
        first={**self.payload(),'app/.env.production':b'private'}
        with self.assertRaises(ValueError):audit.image(self.image([first,{'app/.wh..env.production':b''}]),self.root)

    def test_removed_notice_or_payload_fails_final_state(self):
        for second in [{'app/public/third-party/shadcn/.wh.LICENSE.txt':b''},
                       {'.wh.app':b''},{'app/.next/static/.wh..wh..opq':b''}]:
            with self.subTest(second=second),self.assertRaises(ValueError):
                audit.image(self.image([self.payload(),second]),self.root)

    def test_wrong_notice_fails(self):
        data=self.payload();data['app/public/third-party/shadcn/LICENSE.txt']=b'changed'
        with self.assertRaises(ValueError):audit.image(self.image([data]),self.root)

    def test_nested_token_is_not_hidden_by_zip(self):
        stream=io.BytesIO()
        with zipfile.ZipFile(stream,'w') as archive:
            archive.writestr('server.js',b'gh' + b'p_' + b'a'*36)
        data=self.payload();data['app/nested.zip']=stream.getvalue()
        with self.assertRaisesRegex(ValueError,'credential'):audit.image(self.image([data]),self.root)

    def test_embedded_distribution_refused_even_when_removed_later(self):
        with self.assertRaisesRegex(ValueError, 'Build archives'):
            audit.image(self.image([self.payload(), {'qualified/tested-dist.zip': b'archive'},
                                    {'qualified/.wh.tested-dist.zip': b''}]), self.root)

    def test_config_secret_refused(self):
        with self.assertRaises(ValueError):audit.image(self.image([self.payload()],['AUTH_SECRET=private']),self.root)

    def test_private_modules_and_server_sdk_refused(self):
        for name in ('app/payment_service/main.py','app/node_modules/stripe/package.json','app/.npmrc','app/.git/config'):
            with self.subTest(name=name),self.assertRaises(ValueError):
                audit.image(self.image([{**self.payload(),name:b'private'}]),self.root)

    def test_repeated_dot_components_cannot_bypass_application_scan(self):
        with self.assertRaises(ValueError):
            audit.image(self.image([{**self.payload(),'././app/.env.local':b'private'}]),self.root)

    def test_path_traversal_refused(self):
        for name in ('../outside','/app/absolute','app/../../escape','app\\escape'):
            with self.assertRaises(ValueError):audit.canonical(name)

    def test_link_cannot_escape_application(self):
        stream=io.BytesIO()
        with tarfile.open(fileobj=stream,mode='w') as archive:
            item=tarfile.TarInfo('app/escape');item.type=tarfile.SYMTYPE;item.linkname='../../outside';archive.addfile(item)
        with tarfile.open(fileobj=io.BytesIO(stream.getvalue())) as archive,self.assertRaises(ValueError):
            audit.Payload().tar(archive,layer=True)

    def test_member_bounds(self):
        with self.assertRaises(ValueError):audit.bounded(io.BytesIO(b'x'),audit.LIMIT+1)
        with self.assertRaises(ValueError):audit.bounded(io.BytesIO(b'x'),2)

    def test_dependency_origin_and_integrity(self):
        row={'version':'1.0.0','resolved':'https://registry.npmjs.org/example/-/example-1.0.0.tgz','integrity':'sha512-YWJj','license':'MIT'}
        def lock(item):return {'lockfileVersion':3,'packages':{'':{},'node_modules/example':item}}
        self.assertEqual(audit.dependency_inventory(lock(row))[0]['license'],'MIT')
        for url in ('https://private.invalid/package','file:../private','https://token@registry.npmjs.org/a','https://registry.npmjs.org/a?token=private','http://registry.npmjs.org/a'):
            with self.assertRaises(ValueError):audit.dependency_inventory(lock({**row,'resolved':url}))
        with self.assertRaises(ValueError):audit.dependency_inventory(lock({**row,'integrity':''}))

    def test_owner_package_allowlist_requires_exact_bytes_and_origin(self):
        row={'version':'0.0.0','resolved':'file:vendor/pairing/example.tgz','integrity':'sha512-YWJj'}
        lock=lambda item:{'lockfileVersion':3,'packages':{'':{},'node_modules/example':item}}
        allowed={'example':{'resolved':row['resolved'],'integrity':row['integrity']}}
        self.assertTrue(audit.dependency_inventory(lock(row),allowed)[0]['owner_package'])
        for changed in ({**row,'integrity':'sha512-other'},{**row,'resolved':'file:../private'}):
            with self.assertRaises(ValueError):audit.dependency_inventory(lock(changed),allowed)

    def test_crypto_parser_header_is_not_key_material(self):
        audit.scan_bytes(b'key.startsWith("-----BEGIN '+b'PRIVATE KEY-----")')
        with self.assertRaises(ValueError):
            audit.scan_bytes(b'-----BEGIN '+b'PRIVATE KEY-----'+b'\\n'+b'A'*48)

    def test_secret_signatures_do_not_print_bytes(self):
        data=b'-----BEGIN '+b'PRIVATE KEY-----'+b'\n'+b'A'*48
        with self.assertRaises(ValueError) as error:audit.scan_bytes(data)
        self.assertNotIn(data.decode(),str(error.exception))


if __name__=='__main__':unittest.main()
