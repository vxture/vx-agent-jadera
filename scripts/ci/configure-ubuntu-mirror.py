"""Use the official HTTPS archive on disposable Ubuntu CI runners.

Only regional EC2 Ubuntu archive URLs change, including the mirror+file list.
Suites, components, signing keys and third-party repositories stay configured.
"""
from pathlib import Path
import json
import re


def configure(root: Path = Path('/etc/apt')) -> int:
    candidates = [root / 'sources.list', root / 'apt-mirrors.txt']
    for pattern in ('*.sources', '*.list'):
        candidates.extend(sorted((root / 'sources.list.d').glob(pattern)))
    changed = 0
    for path in candidates:
        if not path.is_file():
            continue
        original = path.read_text(encoding='utf-8')
        updated = re.sub(
            r'https?://[a-z0-9-]+\.ec2\.archive\.ubuntu\.com/ubuntu/?',
            'https://archive.ubuntu.com/ubuntu/',
            original,
        )
        if updated != original:
            path.write_text(updated, encoding='utf-8')
            changed += 1
    return changed


if __name__ == '__main__':
    print(json.dumps({'ubuntuArchiveFilesUpdated': configure()}))
