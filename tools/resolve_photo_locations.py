#!/usr/bin/env python3
"""Resolve existing GPS-tagged photo folders with Google and name their place folders.

Reads GPS from image metadata locally. Google receives only the coordinates needed
for reverse geocoding. The API key is requested with a hidden prompt and is never
written to disk. Run once without --apply to preview the proposed folder names.
"""
import argparse
import getpass
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.heic', '.heif', '.png', '.tif', '.tiff', '.webp', '.avif'}
FOLDER_PREFIX = re.compile(r'^Location[-_ ]?\d+$', re.IGNORECASE)
PREFERRED_TYPES = ('park', 'natural_feature', 'point_of_interest', 'establishment', 'premise')


def safe_component(value):
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '', value).strip().rstrip('.')
    value = re.sub(r'\s+', ' ', value)
    return value[:100] or 'Unknown location'


def pick_place(payload):
    if payload.get('status') != 'OK':
        if payload.get('status') == 'ZERO_RESULTS':
            return None
        raise RuntimeError(f"Google API status: {payload.get('status')} {payload.get('error_message', '')}".strip())
    results = payload.get('results', [])
    for wanted in PREFERRED_TYPES:
        for result in results:
            if wanted in result.get('types', []):
                return safe_component(result.get('name') or result.get('formatted_address', '').split(',')[0])
    if results:
        return safe_component(results[0].get('formatted_address', '').split(',')[0])
    return None


def reverse_geocode(lat, lng, key):
    query = urlencode({'latlng': f'{lat:.7f},{lng:.7f}', 'key': key, 'language': 'en'})
    url = 'https://maps.googleapis.com/maps/api/geocode/json?' + query
    try:
        with urlopen(url, timeout=25) as response:
            return pick_place(json.load(response))
    except HTTPError as exc:
        raise RuntimeError(f'Google HTTP error {exc.code}') from exc
    except URLError as exc:
        raise RuntimeError(f'Network error: {exc.reason}') from exc


def photo_files(folder):
    return sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--photos', type=Path, default=ROOT / 'local-photos', help='photo tree (default: local-photos)')
    parser.add_argument('--apply', action='store_true', help='move photos after showing the plan; default is preview only')
    args = parser.parse_args()
    photos_root = args.photos.expanduser().resolve()
    if sys.platform != 'darwin' or not shutil.which('xcrun'):
        parser.error('This script reads metadata with Apple ImageIO and requires macOS plus Xcode Command Line Tools.')
    if not photos_root.is_dir():
        parser.error(f'Photo folder not found: {photos_root}')

    folders = [p for p in photos_root.rglob('*') if p.is_dir() and FOLDER_PREFIX.fullmatch(p.name)]
    folders = [p for p in folders if photo_files(p)]
    if not folders:
        parser.error('No non-empty Location-### folders found under the photo folder.')
    print(f'Found {len(folders)} location folders. Reading photo GPS metadata locally...')

    key = getpass.getpass('Google Geocoding API key (hidden; not saved): ').strip()
    if not key:
        parser.error('An API key is required. Enable the Geocoding API for a billing-enabled Google Cloud project.')

    plans = []
    coordinate_places = {}
    with tempfile.TemporaryDirectory(prefix='photo-place-') as work:
        helper = Path(work) / 'photo-metadata'
        subprocess.run(['xcrun', 'clang', '-O2', '-fobjc-arc', '-framework', 'Foundation',
                        '-framework', 'Vision', '-framework', 'ImageIO', '-framework', 'CoreGraphics',
                        str(ROOT / 'tools' / 'photo_metadata.m'), '-o', str(helper)], check=True)
        for folder in folders:
            files = photo_files(folder)
            coordinates = []
            for path in files:
                try:
                    result = subprocess.run([str(helper), str(path)], capture_output=True, check=True, text=True)
                    metadata = json.loads(result.stdout)
                    if metadata.get('lat') is not None and metadata.get('lng') is not None:
                        coordinates.append((metadata['lat'], metadata['lng']))
                except (subprocess.CalledProcessError, ValueError, OSError) as exc:
                    print(f'  Cannot read {path.name}: {exc}', file=sys.stderr)
            if not coordinates:
                print(f'  Skipping {folder}: no GPS found')
                continue
            # Existing Location folders group nearby photos; use the median coordinate.
            lat = sorted(x[0] for x in coordinates)[len(coordinates) // 2]
            lng = sorted(x[1] for x in coordinates)[len(coordinates) // 2]
            key_coord = (round(lat, 6), round(lng, 6))
            if key_coord not in coordinate_places:
                try:
                    coordinate_places[key_coord] = reverse_geocode(lat, lng, key)
                except RuntimeError as exc:
                    print(f'  Google lookup failed for {folder.name}: {exc}', file=sys.stderr)
                    coordinate_places[key_coord] = None
                time.sleep(0.1)
            place = coordinate_places[key_coord]
            if not place:
                print(f'  No place result for {folder}')
                continue
            destination = folder.parent / place
            plans.append((folder, destination, len(files)))

    print('\nProposed folder moves:')
    for source, destination, count in plans:
        print(f'  {source.relative_to(photos_root)}  ->  {destination.relative_to(photos_root)} ({count} photos)')
    if not plans:
        raise SystemExit('No folders could be resolved.')
    if not args.apply:
        print('\nPreview only. If this looks right, run again with --apply to move the photos.')
        return

    for source, destination, _ in plans:
        destination.mkdir(parents=True, exist_ok=True)
        for photo in photo_files(source):
            target = destination / photo.name
            if target.exists():
                stem, suffix, index = photo.stem, photo.suffix, 2
                while (destination / f'{stem}_{index}{suffix}').exists():
                    index += 1
                target = destination / f'{stem}_{index}{suffix}'
            shutil.move(str(photo), str(target))
        try:
            source.rmdir()
        except OSError:
            pass
    print(f'Organized photos into {len(plans)} named folders. GPS metadata was left unchanged in the photos.')


if __name__ == '__main__':
    os.umask(0o077)
    main()
