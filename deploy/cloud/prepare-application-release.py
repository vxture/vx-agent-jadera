"""Build a bounded request from trusted CI identity and actual Git history."""
import json
import os
import re
import subprocess
import sys


def prepare(env, git):
    operation, control, target = env['RELEASE_OPERATION'], env['GITHUB_SHA'], env['RUNTIME_SHA']
    if operation not in ('upgrade', 'rollback') or not all(re.fullmatch(r'[a-f0-9]{40}', value) for value in (control, target)):
        raise ValueError('APP_RELEASE_SOURCE_INVALID')
    if not re.fullmatch(r'ghcr\.io/vxture/jadera-app@sha256:[a-f0-9]{64}', env['IMAGE']) or not re.fullmatch(r'[a-f0-9]{64}', env['RELEASE_INPUT_SHA256']):
        raise ValueError('APP_RELEASE_IMAGE_OR_INPUT_INVALID')
    if not re.fullmatch(r'[1-9][0-9]{0,19}', env['GITHUB_RUN_ID']):
        raise ValueError('APP_RELEASE_OPERATION_INVALID')
    if git(['rev-parse', 'HEAD']) != control:
        raise ValueError('APP_RELEASE_CONTROL_CHANGED')
    revisions = git(['rev-list', target] if operation == 'upgrade' else
                    ['rev-list', '--ancestry-path', target + '..' + control]).splitlines()
    revisions = list(dict.fromkeys([target, *revisions]))
    if not 0 < len(revisions) <= 50000 or not all(re.fullmatch(r'[a-f0-9]{40}', item) for item in revisions):
        raise ValueError('APP_RELEASE_HISTORY_INVALID')
    return {'schema': 'jadera-application-release/1', 'operation': operation, 'controlRevision': control,
            'runtimeRevision': target, 'image': env['IMAGE'], 'inputSha256': env['RELEASE_INPUT_SHA256'],
            'operationId': env['GITHUB_RUN_ID'], 'allowedSourceRevisions': revisions}


if __name__ == '__main__':
    try:
        if len(sys.argv) != 2:
            raise ValueError('APP_RELEASE_OUTPUT_REQUIRED')
        value = prepare(os.environ, lambda args: subprocess.check_output(['git', *args], text=True).strip())
        descriptor = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, 'w') as stream:
            json.dump(value, stream, sort_keys=True)
            stream.write('\n')
    except Exception as error:
        print(json.dumps({'code': str(error) if isinstance(error, ValueError) else 'APP_RELEASE_REQUEST_UNCONFIRMED'}))
        sys.exit(1)
