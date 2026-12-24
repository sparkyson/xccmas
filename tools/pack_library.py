"""Encrypt a local photo catalog and its referenced image files."""
import argparse
import getpass
import subprocess
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('catalog', type=Path)
parser.add_argument('destination', type=Path)
args = parser.parse_args()
password = getpass.getpass('New library password: ')
if password != getpass.getpass('Repeat password: '):
    parser.exit(1, 'Passwords did not match.\n')
subprocess.run(['node', str(Path(__file__).with_name('pack-library.mjs')),
                str(args.catalog.resolve()), str(args.destination.resolve())],
               input=password, text=True, check=True)
