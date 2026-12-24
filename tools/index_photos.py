#!/usr/bin/env python3
"""Build a Merry Memories catalog from a local folder of photos on macOS."""
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
COPY = {'.jpeg', '.jpg', '.png', '.webp', '.avif', '.gif'}
CONVERT = {'.heic', '.heif', '.tiff', '.tif', '.bmp'}


def country_shapes():
    shapes = []
    for path in ElementTree.parse(ROOT / 'assets/world-map.svg').findall('.//{*}path'):
        name = path.find('{*}title')
        if name is None:
            continue
        rings = []
        for coords in re.findall(r'M([^Z]+)Z', path.attrib['d']):
            points = [tuple(map(float, pair.split(','))) for pair in coords.split()]
            xs, ys = zip(*points)
            rings.append(((min(xs), min(ys), max(xs), max(ys)), points))
        shapes.append((name.text, rings))
    return shapes


def country_at(shapes, lat, lng):
    x, y = (lng + 180) * 1400 / 360, (90 - lat) * 700 / 180
    for name, rings in shapes:
        inside = False
        for (left, top, right, bottom), points in rings:
            if not (left <= x <= right and top <= y <= bottom):
                continue
            ax, ay = points[-1]
            for bx, by in points:
                if (ay > y) != (by > y) and x < (bx-ax) * (y-ay) / (by-ay) + ax:
                    inside = not inside
                ax, ay = bx, by
        if inside:
            return name
    return ''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='local photo folder, scanned recursively')
    parser.add_argument('output', type=Path, help='new local folder for catalog.json and its photos')
    args = parser.parse_args()
    source, output = args.source.resolve(), args.output.absolute()
    if sys.platform != 'darwin' or not shutil.which('xcrun'):
        parser.error('macOS with Apple Command Line Tools is required.')
    if not source.is_dir() or output.exists() or output.is_symlink() or not output.parent.is_dir():
        parser.error('Choose an existing source and a new output folder with an existing parent.')
    if source in output.resolve().parents:
        parser.error('Choose an output folder outside the source folder.')
    paths = []
    for base, dirs, names in os.walk(source):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.') and not Path(base,d).is_symlink()
                         and not d.lower().endswith(('.photoslibrary','.app')))
        for name in sorted(names):
            p = Path(base,name)
            if not name.startswith('.') and p.suffix.lower() in COPY | CONVERT and not p.is_symlink() and p.is_file():
                paths.append(p)
    if not paths or len(paths) > 5000:
        parser.error('Choose a folder with between 1 and 5000 supported photos.')
    shapes = country_shapes()
    with tempfile.TemporaryDirectory() as working, tempfile.TemporaryDirectory(dir=output.parent) as temp:
        helper = Path(working,'photo-metadata')
        subprocess.run(['xcrun','clang','-O2','-fobjc-arc','-framework','Foundation','-framework','Vision',
                        '-framework','ImageIO','-framework','CoreGraphics',str(ROOT/'tools/photo_metadata.m'),
                        '-o',str(helper)],check=True)
        stage = Path(temp,'library')
        images = stage / 'photos'
        images.mkdir(parents=True)
        photos, report = [], []
        for number, path in enumerate(paths,1):
            relative = path.relative_to(source).as_posix()
            record = {'source':relative}
            report.append(record)
            photo_id = uuid.uuid5(uuid.NAMESPACE_URL,relative).hex
            convert = path.suffix.lower() in CONVERT
            target = images / (photo_id + ('.jpg' if convert else path.suffix.lower()))
            command = [str(helper), str(path)] + ([str(target)] if convert else [])
            try:
                result = subprocess.run(command, capture_output=True, check=True)
                meta = json.loads(result.stdout)
                if not convert:
                    shutil.copyfile(path,target)
                try:
                    date = datetime.strptime(meta['taken'],'%Y:%m:%d %H:%M:%S')
                    record['dateSource'] = 'EXIF'
                except (ValueError,TypeError):
                    date = datetime.fromtimestamp(path.stat().st_mtime)
                    record['dateSource'] = 'file modification time'
                lat, lng = meta['lat'], meta['lng']
                place = meta['place']
                if not place and lat is not None:
                    place = country_at(shapes,lat,lng) or f'{lat:.4f}, {lng:.4f}'
                tags = meta['tags']
                photos.append(dict(id=photo_id,image=target.relative_to(stage).as_posix(),title=path.stem,
                                   date=date.isoformat(timespec='seconds'),lat=lat,lng=lng,place=place or 'Unknown location',
                                   tags=tags,caption='',clue='Find a photo tagged “'+tags[0]+'”.' if tags else 'Find this memory by date.'))
                record.update(id=photo_id, gps=lat is not None, vision=meta['vision'])
                if not meta['vision']:
                    record['visionError'] = meta['visionError']
            except (subprocess.CalledProcessError, ValueError, OSError) as exc:
                target.unlink(missing_ok=True)
                record['error'] = str(exc)
            print(f'[{number}/{len(paths)}] {relative}',file=sys.stderr)
        if not photos:
            raise SystemExit('No images could be indexed. First error: '+report[0].get('error','unknown'))
        for filename, data in [('catalog.json',{'photos':photos}),('index-report.json',report)]:
            (stage/filename).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
        if output.exists():
            raise SystemExit('Output appeared during indexing. Choose a new output directory.')
        stage.rename(output)
    print(f'Indexed {len(photos)} photos into {output}. GPS: {sum(p["lat"] is not None for p in photos)}. '
          f'Vision completed: {sum(r.get("vision",False) for r in report)}. Skipped: {len(paths)-len(photos)}.')
    if any(r.get('vision') is False for r in report):
        print('Vision unavailable for some photos. Their tags use metadata and image appearance. See index-report.json.')
    print('Select this output folder in the local library builder to encrypt it.')


if __name__ == '__main__':
    os.umask(0o077)
    main()
