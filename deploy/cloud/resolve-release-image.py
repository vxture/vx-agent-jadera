"""Resolve public Jadera manifest/config bytes to an immutable image."""
import hashlib
import json
import os
import re
import sys
import urllib.request


def require(condition, code):
    if not condition:
        raise ValueError(code)


def fetch(url, headers):
    req = urllib.request.Request(url, headers={**headers, 'User-Agent': 'Jadera-release-verifier/1'})
    with urllib.request.urlopen(req, timeout=30) as response:
        require(response.geturl().startswith(('https://ghcr.io/', 'https://pkg-containers.githubusercontent.com/')),
                'RELEASE_IMAGE_ORIGIN_CHANGED')
        raw = response.read(4194305)
        require(len(raw) <= 4194304, 'RELEASE_IMAGE_METADATA_TOO_LARGE')
        return raw


def hashed(raw, expected=None):
    actual = 'sha256:' + hashlib.sha256(raw).hexdigest()
    require(expected is None or actual == expected, 'RELEASE_IMAGE_DIGEST_MISMATCH')
    return actual, json.loads(raw)


def resolve(tag, revision, transport=fetch, expected_version=None):
    require(isinstance(tag, str) and re.fullmatch(r'sha-[a-f0-9]{7}(?:-dev)?', tag)
            and isinstance(revision, str) and re.fullmatch(r'[a-f0-9]{40}', revision), 'RELEASE_IMAGE_INPUT_INVALID')
    auth = json.loads(transport('https://ghcr.io/token?service=ghcr.io&scope=repository:vxture/jadera-app:pull', {}))
    require(isinstance(auth.get('token'), str) and auth['token'], 'RELEASE_IMAGE_TOKEN_UNAVAILABLE')
    headers = {'Authorization': 'Bearer ' + auth['token'], 'Accept': ','.join((
        'application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.v2+json',
        'application/vnd.oci.image.index.v1+json'))}
    base = 'https://ghcr.io/v2/vxture/jadera-app/'
    digest, manifest = hashed(transport(base + 'manifests/' + tag, headers))
    if 'manifests' in manifest:
        targets = [item for item in manifest['manifests'] if item.get('platform', {}).get('os') == 'linux'
                   and item.get('platform', {}).get('architecture') == 'amd64']
        require(len(targets) == 1, 'RELEASE_IMAGE_PLATFORM_INVALID')
        child = targets[0]['digest']
        require(re.fullmatch(r'sha256:[a-f0-9]{64}', child), 'RELEASE_IMAGE_DIGEST_INVALID')
        _, manifest = hashed(transport(base + 'manifests/' + child, headers), child)
    config_digest = manifest['config']['digest']
    require(re.fullmatch(r'sha256:[a-f0-9]{64}', config_digest), 'RELEASE_IMAGE_DIGEST_INVALID')
    _, config = hashed(transport(base + 'blobs/' + config_digest, headers), config_digest)
    env = config['config']['Env']
    require(isinstance(env, list) and all(isinstance(item, str) for item in env)
            and sum(item.startswith('GIT_SHA=') for item in env) == 1 and 'GIT_SHA=' + revision in env
            and config['config']['User'] == 'nextjs' and config.get('os') == 'linux'
            and config.get('architecture') == 'amd64', 'RELEASE_IMAGE_PROVENANCE_MISMATCH')
    if expected_version is not None:
        require(isinstance(expected_version, str) and
                (expected_version == 'dev' or re.fullmatch(r'v\d+\.\d+\.\d+', expected_version, re.ASCII)),
                'RELEASE_IMAGE_VERSION_INVALID')
        require(sum(item.startswith('APP_VERSION=') for item in env) == 1
                and 'APP_VERSION=' + expected_version in env, 'RELEASE_IMAGE_VERSION_MISMATCH')
    return {'image': 'ghcr.io/vxture/jadera-app@' + digest, 'digest': digest,
            'configDigest': config_digest, 'revision': revision}


if __name__ == '__main__':
    try:
        result = resolve(os.environ['IMAGE_TAG'], os.environ['PASSED_SHA'], expected_version=os.environ['EXPECTED_APP_VERSION'])
        with open(os.environ['GITHUB_OUTPUT'], 'a') as stream:
            stream.write('image=' + result['image'] + '\n')
        print(json.dumps(result))
    except Exception as error:
        print(json.dumps({'code': str(error) if isinstance(error, ValueError) else 'RELEASE_IMAGE_UNCONFIRMED'}))
        sys.exit(1)
