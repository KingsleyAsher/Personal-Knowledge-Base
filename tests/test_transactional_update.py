import base64, hashlib, importlib.util, io, json, os, subprocess, sys, tarfile, tempfile, unittest
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / 'tools/kb-transactional-update.py'
spec = importlib.util.spec_from_file_location('transaction', SOURCE)
transaction = importlib.util.module_from_spec(spec); spec.loader.exec_module(transaction)

class TransactionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='kb-upgrade-synthetic-'); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name); self.profile = self.root / 'profile'; self.profile.mkdir()
        self.plugin = self.profile / 'node_modules/@kingsleyasher/dsh-knowledge-base'; self.plugin.mkdir(parents=True)
        package = {'name': transaction.PACKAGE, 'version': '2.4.3', 'dsh': {'bundle': {'patch': ['./cordis.patch.yml']}}}
        (self.plugin / 'package.json').write_text(json.dumps(package), encoding='utf-8')
        (self.plugin / 'original.txt').write_bytes(b'OLD_PACKAGE_MUST_SURVIVE')
        (self.profile / 'package.json').write_text(json.dumps({'private': True, 'dependencies': {transaction.PACKAGE: 'file:old.tgz'}, 'dsh': {'profile': {'bundles': [transaction.PACKAGE]}}}), encoding='utf-8')
        # Synthetic user state is outside the package and must never be touched.
        (self.profile / 'kb-state').mkdir(); (self.profile / 'kb-state/binding.json').write_bytes(b'SYNTHETIC_STATE')
        self.before = transaction.tree(self.plugin); self.metadata = (self.profile / 'package.json').read_bytes()
        package['version'] = '2.4.4'
        files = {'package.json': json.dumps(package).encode(), 'src/host/index.js': b"const list = ['package.json']\n", 'cordis.patch.yml': b'# synthetic\n', 'new.txt': b'NEW_PACKAGE'}
        self.archive = self.root / 'candidate.tgz'
        with tarfile.open(self.archive, 'w:gz') as stream:
            for name, data in files.items():
                entry = tarfile.TarInfo('package/' + name); entry.size = len(data); stream.addfile(entry, io.BytesIO(data))
        raw = self.archive.read_bytes()
        build = hashlib.sha256(('package.json\0' + hashlib.sha256(files['package.json']).hexdigest() + '\n').encode()).hexdigest()[:16]
        self.expected = {'latestVersion': '2.4.4', 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'buildId': build}

    def stage(self): return transaction.prepare(self.profile, self.archive, self.expected)['transactionId']
    def test_background_install_cannot_convert_registry_or_link_to_file(self):
        for spec in ('3.4.2', '^3.4.2', 'link:../repo', 'file:local-dir', 'git+https://example.org/repo.git'):
            config = json.loads(self.metadata)
            config['dependencies'][transaction.PACKAGE] = spec
            self.metadata = json.dumps(config).encode()
            (self.profile / 'package.json').write_bytes(self.metadata)
            with self.assertRaisesRegex(RuntimeError, 'DSH plugin manager'):
                transaction.prepare(self.profile, self.archive, self.expected, local_archive_only=True)
            self.assert_old()
            self.assertFalse((self.profile / '.kb-safe-updates/transaction.json').exists())

    def test_prepared_receipt_is_archived_and_stale_confirmation_cannot_commit(self):
        first = self.stage()
        journal = self.profile / '.kb-safe-updates/transaction.json'
        original = journal.read_bytes()
        (self.plugin / 'original.txt').write_bytes(b'NEWER_HOST_INSTALL')
        before = transaction.tree(self.plugin)
        second = self.stage()
        self.assertNotEqual(first, second)
        self.assertEqual(transaction.tree(self.plugin), before)
        history = list(journal.parent.glob('superseded-*.json'))
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0].read_bytes(), original)
        self.assertTrue((journal.parent / first / 'candidate').is_dir())
        with self.assertRaisesRegex(RuntimeError, 'Stale update transaction'):
            transaction.commit(self.profile, first)
        transaction.commit(self.profile, second)
        self.assertEqual(json.loads((self.plugin / 'package.json').read_text())['version'], '2.4.4')
        self.assertEqual((self.profile / 'kb-state/binding.json').read_bytes(), b'SYNTHETIC_STATE')

    def test_publishing_or_live_writer_is_never_superseded(self):
        self.stage()
        journal = self.profile / '.kb-safe-updates/transaction.json'
        before = journal.read_bytes()
        lock = self.profile / 'package.json.lock'
        lock.write_text(str(os.getpid()) + '\n')
        try:
            with self.assertRaisesRegex(RuntimeError, 'writer is busy'): self.stage()
        finally: lock.unlink()
        self.assertEqual(journal.read_bytes(), before)
        plan = json.loads(before); plan['phase'] = 'publishing'; transaction.save(journal, plan)
        before = journal.read_bytes()
        with self.assertRaisesRegex(RuntimeError, 'requires recovery'): self.stage()
        self.assertEqual(journal.read_bytes(), before)
        self.assert_old()

    def test_one_time_cancel_only_handles_preparation_and_retains_live_install(self):
        ident = self.stage()
        journal = self.profile / '.kb-safe-updates/transaction.json'
        original = journal.read_bytes()
        self.assertEqual(transaction.cancel_prepared(self.profile)['phase'], 'aborted')
        self.assert_old()
        self.assertEqual(next(journal.parent.glob('superseded-*.json')).read_bytes(), original)
        self.assertEqual(transaction.cancel_prepared(self.profile)['phase'], 'aborted')
        plan = json.loads(original); plan['phase'] = 'publishing'; transaction.save(journal, plan)
        with self.assertRaisesRegex(RuntimeError, 'requires recovery'):
            transaction.cancel_prepared(self.profile)
        self.assertEqual(json.loads(journal.read_text())['phase'], 'publishing')
        plan['phase'] = 'prepared'; transaction.save(journal, plan)
        (journal.parent / ident / 'previous').mkdir()
        with self.assertRaisesRegex(RuntimeError, 'requires recovery'):
            transaction.cancel_prepared(self.profile)
        self.assert_old()

    def assert_old(self):
        self.assertEqual(transaction.tree(self.plugin), self.before)
        self.assertEqual((self.profile / 'package.json').read_bytes(), self.metadata)
        self.assertEqual((self.profile / 'kb-state/binding.json').read_bytes(), b'SYNTHETIC_STATE')

    def test_real_pnpm_stages_without_touching_live_install_and_commits(self):
        ident = self.stage(); self.assert_old()
        result = transaction.commit(self.profile, ident)
        self.assertEqual(result['application'], 'restart-required')
        self.assertEqual(json.loads((self.plugin / 'package.json').read_text())['version'], '2.4.4')
        self.assertTrue((self.profile / 'pnpm-lock.yaml').is_file())
        self.assertEqual((self.profile / 'kb-state/binding.json').read_bytes(), b'SYNTHETIC_STATE')

    def test_failure_after_each_publish_step_restores_exact_old_package_and_metadata(self):
        for point in ['old-renamed', 'candidate-published', 'package.json', 'pnpm-lock.yaml']:
            with self.subTest(point=point):
                ident = self.stage()
                def fail(phase):
                    if phase == point: raise PermissionError('synthetic EPERM')
                with self.assertRaises(PermissionError): transaction.commit(self.profile, ident, fault=fail)
                self.assert_old(); self.assertFalse((self.profile / 'pnpm-lock.yaml').exists())

    def test_changed_profile_and_competing_host_lock_do_not_publish(self):
        ident = self.stage()
        lock = self.profile / 'package.json.lock'; lock.write_text(str(os.getpid()) + '\n')
        with self.assertRaises(RuntimeError): transaction.commit(self.profile, ident)
        lock.unlink(); self.assert_old()
        (self.profile / 'package.json').write_bytes(self.metadata + b'\n')
        with self.assertRaises(RuntimeError): transaction.commit(self.profile, ident)
        self.assertEqual(transaction.tree(self.plugin), self.before)

    def test_process_crash_after_switch_is_recovered_from_durable_journal(self):
        ident = self.stage()
        code = "import runpy,os,pathlib; m=runpy.run_path(__import__('sys').argv[1]); m['commit'](pathlib.Path(__import__('sys').argv[2]),__import__('sys').argv[3],fault=lambda phase:os._exit(73) if phase=='package.json' else None)"
        result = subprocess.run([sys.executable, '-X', 'utf8', '-c', code, str(SOURCE), str(self.profile), ident])
        self.assertEqual(result.returncode, 73)
        self.assertEqual(transaction.recover(self.profile)['phase'], 'rolled-back'); self.assert_old()

    def test_digest_rejection_preserves_old_install(self):
        self.expected['sha256'] = '0' * 64
        with self.assertRaises(RuntimeError): self.stage()
        self.assert_old()

    def locked_other(self, name, specifier, version):
        lock = f"""lockfileVersion: '9.0'

settings:
  autoInstallPeers: false

importers:
  .:
    dependencies:
      '@kingsleyasher/dsh-knowledge-base':
        specifier: file:old.tgz
        version: file:old.tgz
      '{name}':
        specifier: {specifier}
        version: {version}

packages:
  '@kingsleyasher/dsh-knowledge-base@file:old.tgz':
    resolution: {{tarball: file:old.tgz}}
  '{name}@{version}':
    resolution: {{integrity: sha512-synthetic}}

snapshots:
  '@kingsleyasher/dsh-knowledge-base@file:old.tgz': {{}}
  '{name}@{version}': {{}}
"""
        (self.profile / 'pnpm-lock.yaml').write_text(lock, encoding='utf-8')
        return lock

    def test_relative_host_plugin_is_not_resolved_or_modified(self):
        local = self.profile / 'local-plugins/pure-agent'; local.mkdir(parents=True)
        (local / 'package.json').write_text(json.dumps({'name': '@local/pure-agent', 'version': '1.0.0'}), encoding='utf-8')
        (local / 'index.js').write_bytes(b'// synthetic local Host plugin')
        config = json.loads(self.metadata); config['dependencies']['@local/pure-agent'] = 'file:local-plugins/pure-agent'
        (self.profile / 'package.json').write_text(json.dumps(config), encoding='utf-8'); self.metadata = (self.profile / 'package.json').read_bytes()
        original_lock = self.locked_other('@local/pure-agent', 'file:local-plugins/pure-agent', 'file:local-plugins/pure-agent')
        original = transaction.tree(local)
        ident = self.stage(); self.assert_old(); self.assertEqual(transaction.tree(local), original)
        self.assertFalse((self.profile / '.kb-safe-updates' / ident / 'profile/local-plugins').exists())
        transaction.commit(self.profile, ident)
        self.assertEqual(json.loads((self.profile / 'package.json').read_text())['dependencies']['@local/pure-agent'], 'file:local-plugins/pure-agent')
        self.assertEqual(transaction.tree(local), original)
        merged = (self.profile / 'pnpm-lock.yaml').read_text(encoding='utf-8')
        def other(text):
            lines, blocks = transaction.managed_lock_blocks(text)
            for start, end in reversed(blocks): del lines[start:end]
            return ''.join(lines)
        self.assertEqual(other(merged), other(original_lock))

    def test_unpublished_host_sdk_pin_does_not_need_registry_resolution(self):
        config = json.loads(self.metadata); config['dependencies']['@example/private-host-sdk'] = '99.0.0-unpublished'
        (self.profile / 'package.json').write_text(json.dumps(config), encoding='utf-8'); self.metadata = (self.profile / 'package.json').read_bytes()
        self.locked_other('@example/private-host-sdk', '99.0.0-unpublished', '99.0.0-unpublished')
        ident = self.stage(); self.assert_old()
        resolver = json.loads((self.profile / '.kb-safe-updates' / ident / 'resolver/package.json').read_text())
        self.assertEqual(set(resolver['dependencies']), {transaction.PACKAGE})

    def test_unsupported_lock_schema_fails_without_modifying_the_live_profile(self):
        original = b"lockfileVersion: '8.0'\n"
        (self.profile / 'pnpm-lock.yaml').write_bytes(original)
        with self.assertRaises(RuntimeError): self.stage()
        self.assert_old(); self.assertEqual((self.profile / 'pnpm-lock.yaml').read_bytes(), original)

if __name__ == '__main__': unittest.main()
