"""Verify exact control/runtime sources, latest checks and compatible DDL."""
import json
import os
import re
import subprocess
import sys

REQUIRED = ('quality-gate', 'build', 'test-coverage', 'audit', 'gitleaks',
            'independent-cloud-image', 'browser-delivery', 'SonarCloud Code Analysis')


def verify_checks(pages):
    latest = {}
    for page in pages:
        for check in page['check_runs']:
            name = check['name']
            if name not in latest or check['id'] > latest[name]['id']:
                latest[name] = check
    if any(name not in latest or latest[name]['status'] != 'completed'
           or latest[name]['conclusion'] != 'success' for name in REQUIRED):
        raise ValueError('RELEASE_SOURCE_CHECKS_NOT_SUCCESSFUL')


def verify(env, command):
    control, target = env['GITHUB_SHA'], env['CANDIDATE_REVISION']
    if not all(re.fullmatch(r'[a-f0-9]{40}', value) for value in (control, target)):
        raise ValueError('RELEASE_SOURCE_EXACT_REVISION_REQUIRED')
    if env['GITHUB_REPOSITORY'] != 'vxture/vx-agent-jadera' or command(['git', 'rev-parse', 'HEAD']) != control:
        raise ValueError('RELEASE_SOURCE_CONTROL_CHANGED')
    command(['git', 'merge-base', '--is-ancestor', target, control])
    if command(['git', 'rev-parse', target + ':deploy/database']) != command(['git', 'rev-parse', control + ':deploy/database']):
        raise ValueError('RELEASE_SOURCE_DATABASE_CHANGED')
    for revision in dict.fromkeys((control, target)):
        pages = json.loads(command(['gh', 'api', '--paginate', '--slurp',
                                    'repos/vxture/vx-agent-jadera/commits/' + revision + '/check-runs?per_page=100']))
        verify_checks(pages)


if __name__ == '__main__':
    try:
        verify(os.environ, lambda args: subprocess.check_output(args, text=True).strip())
        print('Exact Jadera release source and current checks verified')
    except Exception as error:
        print(json.dumps({'code': str(error) if isinstance(error, ValueError) else 'RELEASE_SOURCE_UNCONFIRMED'}))
        sys.exit(1)
