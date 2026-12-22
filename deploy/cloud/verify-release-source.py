"""Verify exact control/runtime sources, latest checks and compatible DDL."""
import json
import os
import re
import subprocess
import sys
import time

REQUIRED = ('quality-gate', 'build', 'test-coverage', 'audit', 'gitleaks',
            'independent-cloud-image', 'browser-delivery', 'SonarCloud Code Analysis')


class ChecksPending(ValueError):
    def __init__(self):
        super().__init__('RELEASE_SOURCE_CHECKS_NOT_SUCCESSFUL')


def verify_checks(pages):
    latest = {}
    for page in pages:
        for check in page['check_runs']:
            name = check['name']
            if name not in latest or check['id'] > latest[name]['id']:
                latest[name] = check
    if any(name in latest and latest[name]['status'] == 'completed'
           and latest[name]['conclusion'] != 'success' for name in REQUIRED):
        raise ValueError('RELEASE_SOURCE_CHECKS_NOT_SUCCESSFUL')
    if any(name not in latest or latest[name]['status'] != 'completed' for name in REQUIRED):
        raise ChecksPending()


def verify(env, command):
    budget = env.get('RELEASE_CHECK_WAIT_SECONDS', '0')
    if not re.fullmatch(r'\d{1,3}', budget, re.ASCII) or int(budget) > 120:
        raise ValueError('RELEASE_SOURCE_WAIT_INVALID')
    deadline = time.monotonic() + int(budget)
    control, target = env['GITHUB_SHA'], env['CANDIDATE_REVISION']
    if not all(re.fullmatch(r'[a-f0-9]{40}', value) for value in (control, target)):
        raise ValueError('RELEASE_SOURCE_EXACT_REVISION_REQUIRED')
    if env['GITHUB_REPOSITORY'] != 'vxture/vx-agent-jadera' or command(['git', 'rev-parse', 'HEAD']) != control:
        raise ValueError('RELEASE_SOURCE_CONTROL_CHANGED')
    command(['git', 'merge-base', '--is-ancestor', target, control])
    if command(['git', 'rev-parse', target + ':deploy/database']) != command(['git', 'rev-parse', control + ':deploy/database']):
        raise ValueError('RELEASE_SOURCE_DATABASE_CHANGED')
    for revision in dict.fromkeys((control, target)):
        announced = False
        while True:
            pages = json.loads(command(['gh', 'api', '--paginate', '--slurp',
                                        'repos/vxture/vx-agent-jadera/commits/' + revision + '/check-runs?per_page=100']))
            try:
                verify_checks(pages)
                break
            except ChecksPending:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise
                if not announced:
                    print('Waiting for current source checks: ' + revision, flush=True)
                    announced = True
                time.sleep(min(5, remaining))


if __name__ == '__main__':
    try:
        verify(os.environ, lambda args: subprocess.check_output(args, text=True, timeout=30).strip())
        print('Exact Jadera release source and current checks verified')
    except Exception as error:
        print(json.dumps({'code': str(error) if isinstance(error, ValueError) else 'RELEASE_SOURCE_UNCONFIRMED'}))
        sys.exit(1)
