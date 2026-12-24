"""Sync stable refs without forcing writes into a read-only GitCode mirror."""
from pathlib import Path
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit
from mirror_release import MirrorAPI, PROJECT, redact


def validate_source(source):
    parsed=urlsplit(source or '')
    if parsed.scheme!='https' or parsed.hostname!='github.com' or parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path.rstrip('/').removesuffix('.git').lower()!=('/'+PROJECT).lower():
        raise RuntimeError('GitCode pull source differs from this GitHub repository; settings unchanged')


def git_out(repo,*args,env=None):
    result=subprocess.run(['git',*args],cwd=repo,env=env,capture_output=True,timeout=120)
    if result.returncode:
        raise RuntimeError('git '+args[0]+' failed: '+redact(result.stderr.decode(errors='replace')))
    return result.stdout.decode().strip()


def is_ancestor(repo,ancestor,descendant):
    result=subprocess.run(['git','merge-base','--is-ancestor',ancestor,descendant],cwd=repo,capture_output=True,timeout=120)
    if result.returncode not in (0,1):
        raise RuntimeError('git merge-base failed: '+redact(result.stderr.decode(errors='replace')))
    return result.returncode==0


def legacy_overlay(repo,head):
    legacy_manifest=repo/'legacy-release-manifest-v2.json'
    legacy_preview=repo/'legacy-preview-manifest.json'
    if not legacy_manifest.is_file() or not legacy_preview.is_file():
        return None,{}
    with tempfile.TemporaryDirectory() as directory:
        env={**os.environ,'GIT_INDEX_FILE':str(Path(directory)/'legacy-index')}
        git_out(repo,'read-tree',head,env=env)
        blobs={}
        for target,source in [('release-manifest-v2.json',legacy_manifest),('preview-manifest.json',legacy_preview)]:
            blob=git_out(repo,'hash-object','-w',str(source)).splitlines()[-1]
            git_out(repo,'update-index','--add','--cacheinfo','100644',blob,target,env=env)
            blobs[target]=blob
        tree=git_out(repo,'write-tree',env=env).splitlines()[-1]
        author={**os.environ,'GIT_AUTHOR_NAME':'KB Release Bot','GIT_AUTHOR_EMAIL':'release@users.noreply.github.com',
                'GIT_COMMITTER_NAME':'KB Release Bot','GIT_COMMITTER_EMAIL':'release@users.noreply.github.com',
                'GIT_AUTHOR_DATE':'2026-01-01T00:00:00 +0000','GIT_COMMITTER_DATE':'2026-01-01T00:00:00 +0000'}
        commit=git_out(repo,'commit-tree',tree,'-p',head,'-m','Serve legacy @local bridge manifest on Gitee mirror',env=author).splitlines()[-1]
    return commit,blobs


def wait_for_pull(api, mirror, synced, *, wait_seconds=2100, sleep=time.sleep, clock=time.monotonic):
    validate_source(mirror.get('url'))
    print('gitcode: waiting for the configured Pull mirror to sync GitHub refs')
    started=clock()
    while clock()-started<wait_seconds:
        if synced():
            return
        current=api.repo('/repo_remote_mirror')
        changed=current.get('last_update_at')!=mirror.get('last_update_at') or current.get('number_of_failures',0)>mirror.get('number_of_failures',0)
        if current.get('update_status')=='failed' and (changed or clock()-started>=30):
            raise RuntimeError('GitCode Pull mirror failed: '+redact(current.get('last_error') or current.get('error_message') or 'platform did not report a reason'))
        sleep(10)
    raise RuntimeError('GitCode Pull mirror did not sync main/tag before timeout; inspect mirror status and last_error')


def publish(platform):
    api=MirrorAPI(platform)
    repo=Path(__file__).resolve().parents[1]
    if os.environ.get('SANITIZE_HISTORY','').lower()=='true':
        raise RuntimeError('History pruning is not part of release synchronization; no refs were deleted')
    manifest=json.loads((repo/'release-manifest-v2.json').read_text(encoding='utf-8'))
    tag=os.environ.get('RELEASE_TAG') or 'v'+manifest['version']
    if not re.fullmatch(r'(?:client-v|v)(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)',tag):raise RuntimeError('Unsupported product release tag')
    if manifest['tgz']!='local-dsh-knowledge-base-'+manifest['version']+'.tgz' or '-beta' in tag:
        raise RuntimeError('Stable release required')
    raw=(repo/'dist'/manifest['tgz']).read_bytes()
    if len(raw)!=manifest['bytes'] or hashlib.sha256(raw).hexdigest()!=manifest['sha256']:
        raise RuntimeError('Stable archive does not match release manifest')

    def git(*args, env=None):
        result=subprocess.run(['git',*args],cwd=repo,env=env,capture_output=True,timeout=120)
        if result.returncode:
            raise RuntimeError(platform+' git '+args[0]+' failed: '+redact(result.stderr.decode(errors='replace')))
        return result.stdout.decode().strip()

    # Always sync GitHub's main, never a workflow_dispatch feature branch.
    head=git('rev-parse','refs/remotes/origin/main')
    tag_sha=git('rev-parse','refs/tags/'+tag)
    if not is_ancestor(repo,tag+'^{commit}',head):
        raise RuntimeError('Stable tag is not on the current main commit')
    remote='https://'+platform+'.com/'+PROJECT+'.git'
    overlay,legacy_blobs=legacy_overlay(repo,head) if platform=='gitee' else (None,{})
    expected_main=overlay or head

    def synced(env=None):
        refs=dict(line.split()[::-1] for line in git('ls-remote',remote,'refs/heads/main','refs/tags/'+tag,env=env).splitlines())
        return refs.get('refs/heads/main')==expected_main and refs.get('refs/tags/'+tag)==tag_sha

    mirror=None
    if platform=='gitcode':
        mirror=api.repo('/repo_remote_mirror',missing=True)
        if not mirror or not mirror.get('mirroring_enabled'):
            raise RuntimeError('GitCode Pull mirror is not enabled; direct Git writes are disabled for this image repository')
        validate_source(mirror.get('url'))

    if synced():
        print(platform+': main and '+tag+' already synced at '+head)
        return
    if platform=='gitcode':
        wait_for_pull(api,mirror,synced,wait_seconds=int(os.environ.get('MIRROR_WAIT_SECONDS','2100')))
        print('gitcode: Pull mirror main and '+tag+' verified at '+head)
        return

    login=api.request('/user').get('login')
    if not login:
        raise RuntimeError('Token user has no Git login')
    with tempfile.TemporaryDirectory() as directory:
        helper=Path(directory)/'askpass.py'
        helper.write_text('#!/usr/bin/env python3\nimport os,sys\nprint(os.environ["MIRROR_LOGIN"] if "username" in sys.argv[1].lower() else os.environ["MIRROR_TOKEN"])\n',encoding='utf-8')
        helper.chmod(0o700)
        env={**os.environ,'GIT_ASKPASS':str(helper),'GIT_TERMINAL_PROMPT':'0','MIRROR_TOKEN':api.token,'MIRROR_LOGIN':login}
        git('-c','credential.helper=','fetch',remote,'refs/heads/main',env=env)
        old=git('rev-parse','FETCH_HEAD')
        if overlay is None:
            if not is_ancestor(repo,old,head):
                raise RuntimeError('Remote main is not an ancestor of GitHub main')
            refspecs=[head+':refs/heads/main','refs/tags/'+tag+':refs/tags/'+tag]
        else:
            valid=is_ancestor(repo,old,head)
            if not valid:
                parent=subprocess.run(['git','rev-parse',old+'^'],cwd=repo,capture_output=True,timeout=120)
                if parent.returncode==0 and is_ancestor(repo,parent.stdout.decode().strip(),head):
                    try:
                        current_manifest=git('rev-parse',old+':release-manifest-v2.json')
                        current_preview=git('rev-parse',old+':preview-manifest.json')
                        valid=current_manifest==legacy_blobs['release-manifest-v2.json'] and current_preview==legacy_blobs['preview-manifest.json']
                    except RuntimeError:
                        valid=False
            if not valid:
                raise RuntimeError('Gitee mirror main diverged from GitHub main and the legacy bridge overlay')
            refspecs=['+'+overlay+':refs/heads/main','refs/tags/'+tag+':refs/tags/'+tag]
        try:
            git('-c','credential.helper=','push',remote,*refspecs,env=env)
        except RuntimeError:
            if not synced(env):
                raise
        if not synced(env):
            raise RuntimeError(platform+': pushed refs did not match expected main/tag')
    print(platform+': main and '+tag+' synced at '+expected_main+(' (legacy bridge overlay)' if overlay else ''))


if __name__=='__main__':
    try:
        publish(sys.argv[1])
    except Exception as error:
        print('ERROR: '+redact(error),file=sys.stderr)
        sys.exit(1)
